/**
 * Souls-Hollow-verse: compêndios soulslike para D&D 5.5e (dnd5e 6.x / Foundry v14).
 *
 * O script cuida do que os dados sozinhos não fazem: condições novas, acúmulos de status, Exposto,
 * ganho de Seda/ALMA, vínculos de consumo entre itens, efeitos "durante a Fúria", fases de chefe, o escudo das classes
 * novas (Mestre do Escudo), o motor de automação das características, o modo celular, o gerador de NPC e as
 * integrações com Argon Combat HUD, Story Flow (Dungeons Lab), Spell Book e Forja de Enigmas.
 */
import { ACUMULOS, CONDICOES, MODULE_ID, loc } from "./constantes.js";
import { acumular, alternarStatus, efeitosAcumulo, registrarQueries, removerAcumulo } from "./acumulos.js";
import { registrarCombate } from "./combate.js";
import { emFuria, registrarVinculos, resolverVinculos, sincronizarDurante } from "./vinculos.js";
import { GeradorNPC, abrirGerador, gerar } from "./gerador.js";
import { apiFases, registrarFases } from "./fases.js";
import { apiEscudo, prepararEscudos, registrarEscudo } from "./escudo.js";
import { apiAutomacao, registrarAutomacao } from "./automacao.js";
import { apiCelular, registrarCelular, registrarConfigCelular } from "./celular.js";
import { apiArgon, registrarArgon } from "./integracoes/argon.js";
import { apiStoryFlow, registrarStoryFlow } from "./integracoes/storyflow.js";
import { apiSpellbook, registrarSpellbook } from "./integracoes/spellbook.js";
import { abrirEnigmaDoItem, acumulosDoAtor, recursosDoAtor, rotulosAtividade } from "./integracoes/comum.js";

function registrarConfiguracoes() {
  const s = (key, type, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `SHV.Config.${key}.Nome`, hint: `SHV.Config.${key}.Dica`, scope: "world", config: true,
    type, default: def, ...extra
  });
  s("acumuloAutomatico", Boolean, true);
  s("acumuloLimite", Number, 3, { range: { min: 1, max: 10, step: 1 } });
  s("acumuloDecai", Boolean, true);
  s("acumuloCriticoDobra", Boolean, false);
  s("expostoAutomatico", Boolean, true);
  s("ganhoRecurso", Boolean, true);
  s("vinculosAutomaticos", Boolean, true);
  s("duranteFuria", Boolean, true);
  s("fasesModo", String, "confirmar", { choices: {
    auto: "SHV.Fases.Modo_auto", confirmar: "SHV.Fases.Modo_confirmar",
    manual: "SHV.Fases.Modo_manual", desligado: "SHV.Fases.Modo_desligado" } });
  s("fasesAnuncio", Boolean, true);
  s("escudoAutomatico", Boolean, true);
  s("escudoExigido", Boolean, true);
  s("aurasSemModulo", Boolean, true);
  s("motorAutomacao", Boolean, true);
  s("argonIntegracao", Boolean, true, { requiresReload: true });
  s("argonPainelSouls", Boolean, true, { requiresReload: true });
  s("listasMagias", Boolean, true, { requiresReload: true });
  registrarConfigCelular();
}

function registrarCondicoes() {
  for (const [id, data] of Object.entries(CONDICOES)) {
    CONFIG.DND5E.conditionTypes[id] = { ...data };
  }
  for (const [tipo, def] of Object.entries(ACUMULOS)) {
    CONFIG.DND5E.conditionTypes[`shvAcumulo${tipo}`] = { name: def.nome, img: def.img, pseudo: true, hud: false };
  }
}

Hooks.once("init", () => {
  registrarConfiguracoes();
  registrarCondicoes();
  registrarQueries();
  registrarCombate();
  registrarVinculos();
  registrarFases();
  registrarEscudo();
  registrarAutomacao();
  registrarCelular();
  registrarArgon();
  registrarStoryFlow();
  registrarSpellbook();
});

Hooks.once("ready", () => {
  const mod = game.modules.get(MODULE_ID);
  mod.api = {
    acumular, removerAcumulo, efeitosAcumulo, alternarStatus,
    resolverVinculos, sincronizarDurante, emFuria,
    gerador: abrirGerador, gerar, GeradorNPC,
    fases: apiFases,
    escudo: apiEscudo,
    automacao: apiAutomacao,
    celular: apiCelular,
    integracoes: {
      argon: apiArgon, storyflow: apiStoryFlow, spellbook: apiSpellbook,
      recursos: recursosDoAtor, acumulos: acumulosDoAtor, rotulos: rotulosAtividade, abrirEnigma: abrirEnigmaDoItem
    }
  };
  prepararEscudos();
});

/* Botão do gerador na aba de Atores */
Hooks.on("renderActorDirectory", (app, html) => {
  if (!game.user.isGM && !game.user.can("ACTOR_CREATE")) return;
  const root = html instanceof HTMLElement ? html : html[0];
  if (!root || root.querySelector(".shv-abrir-gerador")) return;
  const alvo = root.querySelector(".header-actions") ?? root.querySelector(".directory-header");
  if (!alvo) return;
  const b = document.createElement("button");
  b.type = "button";
  b.className = "shv-abrir-gerador";
  b.innerHTML = `<i class="fa-solid fa-dragon"></i> ${loc("SHV.Gerador.Botao")}`;
  b.addEventListener("click", ev => {
    ev.preventDefault();
    abrirGerador();
  });
  alvo.append(b);
});
