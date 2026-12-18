/**
 * Classes novas: o escudo do Mestre do Escudo (e de qualquer ficha que use as características dele).
 *
 * - Acompanha o escudo empunhado e grava em flags.<módulo>.escudo: ca, categoria (leve/medio/pesado), pesado,
 *   dado (dado da Pancada com Escudo, com Força Bruta) e infusao (dado da Infusão Mágica). As fórmulas das
 *   atividades leem esses valores com @flags.souls-hollow-verse.escudo.*.
 * - Liga e desliga efeitos com flags.<módulo>.requer ({escudo, armadura, nivel}) e a redução de deslocamento
 *   dos escudos pesados (flags.<módulo>.penalidadePesado).
 * - Bloqueia o uso de características com flags.<módulo>.exigeEscudo quando não há escudo empunhado.
 * - Auras (flags.<módulo>.aura): com o Aura Effects ativo, cria a aura de verdade (tipo "auraeffects.aura");
 *   sem ele, o Mestre conectado aplica e remove cópias do efeito nos tokens próximos.
 * - Efeitos com flags.<módulo>.origem: valores com @ são lidos da ficha de quem aplicou o efeito
 *   (o DAE já faz isso; o script cobre mesas sem DAE).
 */
import { MODULE_ID, loc, setting } from "./constantes.js";

export const CLASSE_ESCUDO = "mestre-do-escudo";
const AURA_TIPO = "auraeffects.aura";

/* -------------------------------------------- */
/*  Leitura                                     */
/* -------------------------------------------- */

const flagsDe = doc => doc?.flags?.[MODULE_ID] ?? {};

export function ehEscudo(item) {
  return item?.type === "equipment" && item.system?.type?.value === "shield";
}

/** leve | medio | pesado (flag do item ou bônus de CA: +1 leve, +2 médio, +3 ou mais pesado). */
export function categoriaEscudo(item) {
  if (!ehEscudo(item)) return null;
  const f = flagsDe(item).categoriaEscudo;
  if (f) return f;
  const v = Number(item.system?.armor?.value ?? 0);
  return v >= 3 ? "pesado" : v >= 2 ? "medio" : "leve";
}

export function escudoEquipado(actor) {
  const eq = actor?.system?.attributes?.ac?.equippedShield;
  if (eq) return eq;
  for (const i of actor?.items ?? []) if (ehEscudo(i) && i.system?.equipped) return i;
  return null;
}

const temItem = (actor, ident) => (actor?.items ?? []).some(i => i.system?.identifier === ident);

export function nivelClasse(actor, ident = CLASSE_ESCUDO) {
  const c = actor?.classes?.[ident];
  if (c) return Number(c.system?.levels ?? 0);
  for (const i of actor?.items ?? []) {
    if (i.type === "class" && i.system?.identifier === ident) return Number(i.system?.levels ?? 0);
  }
  return 0;
}

export function estadoEscudo(actor) {
  const esc = escudoEquipado(actor);
  const categoria = categoriaEscudo(esc) ?? "";
  const pesado = categoria === "pesado";
  const dados = temItem(actor, "forca-bruta") ? 2 : 1;
  const nivel = nivelClasse(actor);
  return {
    ca: esc ? Number(esc.system?.armor?.value ?? 0) + Number(esc.system?.armor?.magicalBonus ?? 0) : 0,
    categoria,
    pesado: pesado ? 1 : 0,
    dado: `${dados}d${pesado ? 8 : 6}`,
    infusao: `${nivel >= 16 ? 2 : 1}d${pesado ? 10 : 6}`
  };
}

export function requisitoOk(actor, req, estado = estadoEscudo(actor)) {
  if (!req) return true;
  if (req.escudo) {
    if (!estado.categoria) return false;
    if (req.escudo !== "qualquer" && req.escudo !== estado.categoria) return false;
  }
  if (req.armadura && !actor?.system?.attributes?.ac?.equippedArmor) return false;
  if (req.nivel && nivelClasse(actor, req.classe ?? CLASSE_ESCUDO) < Number(req.nivel)) return false;
  if (req.atributo) {
    // basta um dos atributos chegar ao mínimo (Sabedoria OU Carisma 18), ou todos com req.todos
    const abil = actor?.system?.abilities ?? {};
    const teste = ([k, min]) => Number(abil[k]?.value ?? 0) >= Number(min);
    const pares = Object.entries(req.atributo);
    const ok = req.todos ? pares.every(teste) : pares.some(teste);
    if (!ok) return false;
    if (req.tambem && !Object.entries(req.tambem).every(teste)) return false;
  }
  return true;
}

/** Raio de aura: número ou fórmula com dados da ficha (ex.: "10 + 20 * floor(@classes.paladin.levels / 18)"). */
export function raioAura(actor, raio) {
  if (typeof raio === "number") return raio;
  const txt = resolverValor(String(raio ?? 5), actor?.getRollData?.() ?? {});
  try {
    const v = Roll.safeEval(txt);
    return Number.isFinite(v) ? v : 5;
  } catch {
    return Number(txt) || 5;
  }
}

/** Braço Incansável com Força 15+ ou Mestre Diamante: escudos pesados não reduzem o deslocamento. */
export function penalidadeIgnorada(actor) {
  if (temItem(actor, "mestre-diamante")) return true;
  return temItem(actor, "braco-incansavel") && Number(actor?.system?.abilities?.str?.value ?? 0) >= 15;
}

function relevante(actor) {
  for (const i of actor?.items ?? []) {
    const f = flagsDe(i);
    if (f.exigeEscudo || f.categoriaEscudo) return true;
    for (const e of i.effects ?? []) {
      const ef = flagsDe(e);
      if (ef.requer || ef.penalidadePesado || ef.aura) return true;
    }
  }
  return false;
}

/** Só um cliente atualiza cada ficha: o primeiro dono jogador conectado, ou o Mestre ativo. */
function souResponsavel(actor) {
  const donos = (game.users?.filter?.(u => u.active && !u.isGM && actor.testUserPermission?.(u, "OWNER")) ?? [])
    .sort((a, b) => a.id.localeCompare(b.id));
  if (donos.length) return donos[0].id === game.user.id;
  return !!(game.user?.isActiveGM ?? game.user?.isGM);
}

const auraAtiva = () => !!game.modules?.get?.("auraeffects")?.active;
const mudancasDe = e => {
  const ch = e.system?.changes ?? e.changes ?? [];
  return (Array.isArray(ch) ? ch : [...ch]).map(c => {
    const o = typeof c.toObject === "function" ? c.toObject() : { ...c };
    delete o._id;
    return o;
  });
};
const caminhoMudancas = e => (e.system?.changes !== undefined ? "system.changes" : "changes");

/* -------------------------------------------- */
/*  Sincronização                               */
/* -------------------------------------------- */

export async function sincronizarEscudo(actor, { forcar = false } = {}) {
  if (!actor || setting("escudoAutomatico") === false) return null;
  if (!forcar && !souResponsavel(actor)) return null;
  if (!relevante(actor)) return null;
  const estado = estadoEscudo(actor);
  const atual = actor.getFlag?.(MODULE_ID, "escudo");
  if (JSON.stringify(atual) !== JSON.stringify(estado)) await actor.setFlag(MODULE_ID, "escudo", estado);

  const ignorar = penalidadeIgnorada(actor);
  const comAura = auraAtiva();
  for (const item of actor.items) {
    const ups = [];
    const novas = [];
    const apagar = [];
    for (const e of item.effects ?? []) {
      const f = flagsDe(e);
      if (f.aura) {
        // modelo de aura: fica desligado; com o Aura Effects, garante a aura de verdade ao lado
        const irma = item.effects.find(x => flagsDe(x).auraDe === e.id);
        if (comAura && !irma) novas.push(dadosAura(e, !requisitoOk(actor, f.requer, estado)));
        if (!comAura && irma) apagar.push(irma.id);
        continue;
      }
      let quer = null;
      if (f.requer) quer = !requisitoOk(actor, f.requer, estado);
      if (f.penalidadePesado) quer = ignorar;
      if (quer !== null && !!e.disabled !== quer) ups.push({ _id: e.id, disabled: quer });
    }
    if (ups.length) await item.updateEmbeddedDocuments("ActiveEffect", ups);
    if (novas.length) await item.createEmbeddedDocuments("ActiveEffect", novas);
    if (apagar.length) await item.deleteEmbeddedDocuments("ActiveEffect", apagar);
  }
  return estado;
}

export function dadosAura(modelo, desligada = false) {
  const f = flagsDe(modelo);
  const au = f.aura ?? {};
  return {
    name: modelo.name, img: modelo.img, type: AURA_TIPO, transfer: true, disabled: desligada,
    description: modelo.description ?? "",
    system: {
      changes: mudancasDe(modelo),
      distanceFormula: String(au.raio ?? 5),
      disposition: Number(au.disposicao ?? 1),
      applyToSelf: !!au.aplicaASi,
      evaluatePreApply: true,
      collisionType: "move",
      disableOnHidden: true,
      showRadius: false,
      canStack: false
    },
    flags: { [MODULE_ID]: { auraDe: modelo.id, requer: f.requer ?? null } }
  };
}

/* -------------------------------------------- */
/*  Valores da origem (@ do aplicador)          */
/* -------------------------------------------- */

function atorDaOrigem(origem) {
  if (!origem) return null;
  let doc = null;
  try {
    doc = fromUuidSync(origem);
  } catch {
    return null;
  }
  while (doc && doc.documentName !== "Actor") doc = doc.parent ?? doc.actor ?? null;
  return doc;
}

export function resolverValor(valor, rollData) {
  return String(valor).replace(/@([\w.-]+)/g, (m, path) => {
    const v = foundry.utils.getProperty(rollData, path.replace(/\.$/, ""));
    if (v === undefined || v === null) return m;
    if (typeof v === "object") return v.formula ?? (typeof v.toString === "function" && v.toString() !== "[object Object]" ? v.toString() : m);
    return String(v);
  });
}

export async function resolverOrigem(effect) {
  const f = flagsDe(effect);
  if (!f.origem) return false;
  const changes = mudancasDe(effect);
  if (!changes.some(c => String(c.value).includes("@"))) return false;
  const ator = atorDaOrigem(effect.origin);
  if (!ator) return false;
  const rd = ator.getRollData();
  const novas = changes.map(c => ({ ...c, value: resolverValor(c.value, rd) }));
  await effect.update({ [caminhoMudancas(effect)]: novas });
  return true;
}

/* -------------------------------------------- */
/*  Auras sem o Aura Effects                    */
/* -------------------------------------------- */

function distancia(a, b) {
  try {
    const r = canvas.grid.measurePath([a.center, b.center]);
    return r.distance ?? r.cost ?? Infinity;
  } catch {
    const dx = (a.center.x - b.center.x) / canvas.grid.size;
    const dy = (a.center.y - b.center.y) / canvas.grid.size;
    return Math.max(Math.abs(dx), Math.abs(dy)) * (canvas.scene?.grid?.distance ?? 5);
  }
}

function dispOk(fonte, alvo, disp) {
  if (disp === 0) return true;
  const a = fonte.document?.disposition ?? fonte.disposition;
  const b = alvo.document?.disposition ?? alvo.disposition;
  return disp > 0 ? a === b : a === -b && a !== 0;
}

export async function atualizarAurasManuais() {
  if (auraAtiva() || !game.user?.isActiveGM || setting("aurasSemModulo") === false || !canvas?.tokens) return 0;
  const tokens = canvas.tokens.placeables.filter(t => t.actor);
  const desejadas = new Map(); // tokenId alvo -> Map(chave -> dados)
  for (const fonte of tokens) {
    const estado = estadoEscudo(fonte.actor);
    for (const item of fonte.actor.items) {
      for (const e of item.effects ?? []) {
        const f = flagsDe(e);
        if (!f.aura || !requisitoOk(fonte.actor, f.requer, estado)) continue;
        if (fonte.document?.hidden) continue;
        const rd = fonte.actor.getRollData();
        for (const alvo of tokens) {
          if (alvo === fonte && !f.aura.aplicaASi) continue;
          if (alvo !== fonte && (!dispOk(fonte, alvo, Number(f.aura.disposicao ?? 1)) ||
            distancia(fonte, alvo) > raioAura(fonte.actor, f.aura.raio))) continue;
          const chave = `${fonte.id}.${item.id}.${e.id}`;
          const mapa = desejadas.get(alvo.id) ?? new Map();
          mapa.set(chave, {
            name: e.name, img: e.img, type: "base", transfer: false, disabled: false,
            description: e.description ?? "", origin: item.uuid,
            [caminhoMudancas(e)]: mudancasDe(e).map(c => ({ ...c, value: resolverValor(c.value, rd) })),
            flags: { [MODULE_ID]: { auraOrigem: chave } }
          });
          desejadas.set(alvo.id, mapa);
        }
      }
    }
  }
  let n = 0;
  for (const alvo of tokens) {
    const mapa = desejadas.get(alvo.id) ?? new Map();
    const atuais = alvo.actor.effects.filter(e => flagsDe(e).auraOrigem);
    const apagar = atuais.filter(e => !mapa.has(flagsDe(e).auraOrigem)).map(e => e.id);
    const tem = new Set(atuais.map(e => flagsDe(e).auraOrigem));
    const criar = [...mapa].filter(([k]) => !tem.has(k)).map(([, v]) => foundry.utils.expandObject(v));
    if (apagar.length) await alvo.actor.deleteEmbeddedDocuments("ActiveEffect", apagar);
    if (criar.length) await alvo.actor.createEmbeddedDocuments("ActiveEffect", criar);
    n += apagar.length + criar.length;
  }
  return n;
}

/* -------------------------------------------- */
/*  Ganchos                                     */
/* -------------------------------------------- */

const pendentes = new Map();
function agendar(actor) {
  if (!actor || actor.documentName !== "Actor") return;
  clearTimeout(pendentes.get(actor.uuid));
  pendentes.set(actor.uuid, setTimeout(() => {
    pendentes.delete(actor.uuid);
    sincronizarEscudo(actor).then(() => agendarAuras()).catch(err => console.error(`${MODULE_ID} | escudo`, err));
  }, 50));
}
let timerAuras = null;
function agendarAuras() {
  clearTimeout(timerAuras);
  timerAuras = setTimeout(() => atualizarAurasManuais().catch(err => console.error(`${MODULE_ID} | auras`, err)), 100);
}

function avisarPesado(item, mudanca) {
  if (!ehEscudo(item) || !foundry.utils.hasProperty(mudanca, "system.equipped") || !mudanca.system.equipped) return;
  const actor = item.actor ?? item.parent;
  if (categoriaEscudo(item) !== "pesado" || !actor || temItem(actor, "discipulo-do-escudo-pesado")) return;
  ui.notifications.warn(loc("SHV.Escudo.SemTreinoPesado", { nome: actor.name, escudo: item.name }));
}

export function bloquearSemEscudo(activity) {
  const item = activity?.item;
  if (!item || !flagsDe(item).exigeEscudo || setting("escudoExigido") === false) return true;
  const actor = item.actor;
  if (!actor || escudoEquipado(actor)) return true;
  ui.notifications.warn(loc("SHV.Escudo.SemEscudo", { nome: item.name }));
  return false;
}

export function registrarEscudo() {
  Hooks.on("dnd5e.preUseActivity", activity => bloquearSemEscudo(activity));
  for (const h of ["createItem", "deleteItem"]) Hooks.on(h, item => agendar(item.parent));
  Hooks.on("updateItem", (item, mudanca, _o, userId) => {
    if (userId === game.user?.id) avisarPesado(item, mudanca);
    agendar(item.parent);
  });
  Hooks.on("updateActor", (actor, mudanca) => {
    if (foundry.utils.hasProperty(mudanca, "system.abilities")) agendar(actor);
  });
  Hooks.on("createActiveEffect", (effect, _o, userId) => {
    if (userId !== game.user?.id) return;
    resolverOrigem(effect).catch(err => console.error(`${MODULE_ID} | origem`, err));
  });
  Hooks.on("updateToken", (_t, mudanca) => {
    if ("x" in mudanca || "y" in mudanca || "hidden" in mudanca || "disposition" in mudanca) agendarAuras();
  });
  Hooks.on("createToken", agendarAuras);
  Hooks.on("deleteToken", agendarAuras);
  Hooks.on("canvasReady", agendarAuras);
}

export function prepararEscudos() {
  for (const a of game.actors ?? []) if (relevante(a)) agendar(a);
}

export const apiEscudo = {
  estado: estadoEscudo, categoria: categoriaEscudo, sincronizar: sincronizarEscudo,
  auras: atualizarAurasManuais, resolverOrigem
};
