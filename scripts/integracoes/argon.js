/**
 * Integração com o Argon Combat HUD (enhancedcombathud + enhancedcombathud-dnd5e).
 *
 * - Retrato: linhas novas com os recursos soulslike (Estus, Seda, ALMA, Discernimento...) e os acúmulos
 *   de status em andamento, ao lado de PV, CA e CD que o Argon já mostra.
 * - Painel "Souls": botões para os frascos e recursos que têm atividade (beber Estus, gastar Seda...) e
 *   para os itens de enigma da Forja de Enigmas.
 * - Atualiza o HUD quando um acúmulo, um recurso ou uma fase de chefe muda.
 *
 * O Argon chama o gancho "argonInit" dentro do construtor do HUD (no "ready"). O adaptador do dnd5e
 * registra o gancho dele no "setup"; o nosso é registrado no "init", então roda antes e consegue
 * embrulhar definePortraitPanel/defineMainPanels para estender as classes do dnd5e.
 */
import { MODULE_ID, loc, setting } from "../constantes.js";
import {
  ARGON, ARGON_DND5E, abrirEnigmaDoItem, acumulosDoAtor, enigmaDoItem, itensEnigma, moduloAtivo, recursosDoAtor
} from "./comum.js";

export const argonAtivo = () => moduloAtivo(ARGON) && moduloAtivo(ARGON_DND5E);
const ligado = () => setting("argonIntegracao") !== false;

/** Linhas extras do retrato, no formato do Argon: [[{text, color}], ...]. Máximo de 3 recursos por linha. */
export function linhasRetrato(actor) {
  if (!actor || !ligado()) return [];
  const linhas = [];
  const recs = recursosDoAtor(actor);
  for (let i = 0; i < recs.length; i += 3) {
    const linha = [];
    for (const r of recs.slice(i, i + 3)) {
      if (linha.length) linha.push({ text: "·" });
      linha.push({ text: r.curto }, { text: `${r.valor}/${r.max}`, color: r.valor ? r.cor : "#777" });
    }
    linhas.push(linha);
  }
  const acs = acumulosDoAtor(actor);
  if (acs.length) {
    const lim = Number(setting("acumuloLimite")) || 3;
    const linha = [];
    for (const a of acs.slice(0, 3)) {
      if (linha.length) linha.push({ text: "·" });
      const nome = String(a.nome ?? a.tipo).replace(/\s*\d+\/\d+\s*$/, "");
      linha.push({ text: nome.slice(0, 12) }, { text: `${a.pontos}/${lim}`, color: "#ff6b5a" });
    }
    linhas.push(linha);
  }
  return linhas;
}

/** Itens que vão para o painel Souls: recursos com atividade e itens de enigma. */
export function itensPainelSouls(actor) {
  if (!actor) return [];
  const recursos = recursosDoAtor(actor).filter(r => (r.item.system.activities?.size ?? 0) > 0).map(r => r.item);
  return [...recursos, ...itensEnigma(actor)];
}

function definirClasses(CoreHUD) {
  const A = CoreHUD.ARGON;

  class BotaoSouls extends A.MAIN.BUTTONS.ItemButton {
    get colorScheme() {
      return 2;
    }

    get quantity() {
      if (enigmaDoItem(this.item)) return null;
      const r = recursosDoAtor(this.actor).find(x => x.item === this.item);
      return r ? r.valor : null;
    }

    async _renderInner() {
      await super._renderInner();
      if (this.element && this.item) this.element.dataset.tooltip = this.item.name;
    }

    async _onLeftClick() {
      const item = this.item;
      if (!item) return;
      if (enigmaDoItem(item)) return abrirEnigmaDoItem(item);
      const ativ = item.system.activities?.contents?.[0] ?? [...(item.system.activities?.values?.() ?? [])][0];
      if (ativ) return ativ.use({ event: null }, {}, {});
      return item.use?.({}, {}, {});
    }

    async _onRightClick() {
      this.item?.sheet?.render(true);
    }
  }

  class PainelSouls extends A.MAIN.ActionPanel {
    get label() {
      return "SHV.Argon.Painel";
    }

    get maxActions() {
      return null;
    }

    get currentActions() {
      return null;
    }

    async _getButtons() {
      return itensPainelSouls(this.actor).map(item => new BotaoSouls({ item }));
    }
  }

  return { BotaoSouls, PainelSouls };
}

/** Embrulha as definições do adaptador do dnd5e (roda no argonInit, antes do adaptador). */
function aoIniciarArgon(CoreHUD) {
  if (!ligado() || game.system?.id !== "dnd5e") return;
  let classes;
  try {
    classes = definirClasses(CoreHUD);
  } catch (err) {
    console.warn(`${MODULE_ID} | Argon: não deu para criar o painel Souls`, err);
  }

  const origRetrato = CoreHUD.definePortraitPanel;
  CoreHUD.definePortraitPanel = function (Painel) {
    class RetratoSouls extends Painel {
      async getStatBlocks() {
        const base = (await super.getStatBlocks()) ?? [];
        try {
          return base.concat(linhasRetrato(this.actor));
        } catch (err) {
          console.warn(`${MODULE_ID} | Argon: retrato`, err);
          return base;
        }
      }
    }
    // o Argon procura o template pelo nome da classe-mãe direta: mantém o que o painel original usaria
    const mae = Object.getPrototypeOf(Painel);
    const nome = mae === CoreHUD.ARGON?.CORE?.ArgonComponent ? Painel.name : (mae?.name || "PortraitPanel");
    Object.defineProperty(RetratoSouls.prototype, "template", {
      configurable: true,
      get() {
        return `modules/${ARGON}/templates/partials/${nome}.hbs`;
      }
    });
    return origRetrato.call(this, RetratoSouls);
  };

  const origPaineis = CoreHUD.defineMainPanels;
  CoreHUD.defineMainPanels = function (paineis) {
    const lista = [...(paineis ?? [])];
    if (classes?.PainelSouls && setting("argonPainelSouls") !== false) {
      // antes do "Passar o turno" (o último), para ficar junto das outras ações
      const passa = lista.findIndex(p => p?.name === "PassTurnPanel" || p === CoreHUD.ARGON?.PREFAB?.PassTurnPanel);
      lista.splice(passa >= 0 ? passa : lista.length, 0, classes.PainelSouls);
    }
    return origPaineis.call(this, lista);
  };
}

/** Atualiza retrato/painéis quando algo do módulo muda no ator que está no HUD. */
const atualizar = foundry.utils?.debounce?.((tudo) => {
  const hud = ui.ARGON;
  if (!hud?.rendered && !hud?._enabled) return;
  try {
    hud.components?.portrait?.refresh?.();
    if (tudo) hud.refresh?.();
  } catch (err) {
    console.warn(`${MODULE_ID} | Argon: atualizar`, err);
  }
}, 120) ?? (() => {});

function doHud(doc) {
  const a = ui.ARGON?._actor;
  return !!a && (doc === a || doc?.parent === a || doc?.actor === a);
}

export function registrarArgon() {
  if (!argonAtivo()) return false;
  Hooks.on("argonInit", aoIniciarArgon);
  const efeito = (ef) => {
    if (doHud(ef) && (ef.getFlag?.(MODULE_ID, "acumulo") || ef.getFlag?.(MODULE_ID, "disparo"))) atualizar(false);
  };
  Hooks.on("createActiveEffect", efeito);
  Hooks.on("updateActiveEffect", efeito);
  Hooks.on("deleteActiveEffect", efeito);
  const item = (it) => {
    if (!doHud(it)) return;
    if (enigmaDoItem(it)) return atualizar(true);
    if (recursosDoAtor(it.parent).some(r => r.item === it)) atualizar(false);
  };
  Hooks.on("createItem", item);
  Hooks.on("deleteItem", item);
  Hooks.on("shv.faseIniciada", actor => { if (doHud(actor)) atualizar(true); });
  return true;
}

export const apiArgon = { ativo: argonAtivo, linhasRetrato, itensPainelSouls };
