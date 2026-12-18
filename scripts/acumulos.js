/**
 * Acúmulos de status (sangramento, veneno, congelamento, loucura...).
 *
 * Cada tipo vira um efeito no alvo ("Sangramento 2/3") com os pontos guardados em flag.
 * Ao chegar no limite, o disparo acontece e os pontos zeram. Sem pontos novos, cai 1 no fim
 * de cada turno da criatura. Quem não é Mestre pede ao Mestre ativo pela query do módulo.
 */
import { ACUMULOS, MODULE_ID, lerAcumulo, loc, setting, tipoAcumulo } from "./constantes.js";

const Q_ACUMULAR = `${MODULE_ID}.acumular`;
const Q_REMOVER = `${MODULE_ID}.removerAcumulo`;
const Q_STATUS = `${MODULE_ID}.status`;

export function registrarQueries() {
  CONFIG.queries[Q_ACUMULAR] = async ({ actorUuid, tipo, valor }) => {
    const actor = await fromUuid(actorUuid);
    if (actor) await acumularLocal(actor, tipo, valor);
    return true;
  };
  CONFIG.queries[Q_REMOVER] = async ({ actorUuid, pontos }) => {
    const actor = await fromUuid(actorUuid);
    if (actor) await removerLocal(actor, pontos);
    return true;
  };
  CONFIG.queries[Q_STATUS] = async ({ actorUuid, status, ativo }) => {
    const actor = await fromUuid(actorUuid);
    if (actor) await actor.toggleStatusEffect(status, { active: ativo });
    return true;
  };
}

/** Executa no Mestre ativo (ou aqui mesmo, se este usuário for o Mestre ou dono do ator). */
export async function noMestre(query, data, actor) {
  if (game.user.isGM || actor?.isOwner) return CONFIG.queries[query](data);
  const gm = game.users.activeGM;
  if (!gm) {
    ui.notifications.warn(loc("SHV.Aviso.SemMestre"));
    return false;
  }
  return gm.query(query, data, { timeout: 10000 });
}

/* -------------------------------------------- */
/*  API pública                                 */
/* -------------------------------------------- */

export async function acumular(actor, tipo, valor = 1) {
  const t = tipoAcumulo(tipo);
  if (!actor || !t) return false;
  return noMestre(Q_ACUMULAR, { actorUuid: actor.uuid, tipo: t, valor }, actor);
}

export async function removerAcumulo(actor, pontos = 1) {
  if (!actor) return false;
  return noMestre(Q_REMOVER, { actorUuid: actor.uuid, pontos }, actor);
}

export async function alternarStatus(actor, status, ativo) {
  if (!actor) return false;
  return noMestre(Q_STATUS, { actorUuid: actor.uuid, status, ativo }, actor);
}

export function efeitosAcumulo(actor) {
  return actor.effects.filter(e => e.getFlag(MODULE_ID, "acumulo"));
}

/* -------------------------------------------- */
/*  Lógica local (roda no Mestre)               */
/* -------------------------------------------- */

function limite() {
  return Number(setting("acumuloLimite")) || 3;
}

function nomeEfeito(tipo, pontos) {
  return `${loc(ACUMULOS[tipo].nome)} ${pontos}/${limite()}`;
}

async function acumularLocal(actor, tipo, valor) {
  const def = ACUMULOS[tipo];
  if (!def) return;
  if (def.imune && actor.system.traits?.ci?.value?.has?.(def.imune)) return;
  // Imunidade direta (fichas do bestiário: "imune a Sono", "imune a Loucura"...).
  if ((actor.getFlag(MODULE_ID, "imuneAcumulos") ?? []).includes(tipo)) return;
  let efeito = actor.effects.find(e => e.getFlag(MODULE_ID, "acumulo") === tipo);
  const atual = efeito?.getFlag(MODULE_ID, "pontos") ?? 0;
  const total = atual + valor;
  if (total >= limite()) {
    if (efeito) await efeito.delete();
    await disparar(actor, tipo);
    return;
  }
  const data = {
    name: nomeEfeito(tipo, total), img: def.img,
    statuses: [`shvAcumulo${tipo}`],
    flags: { [MODULE_ID]: { acumulo: tipo, pontos: total, ganhou: true } }
  };
  if (efeito) await efeito.update(data);
  else await actor.createEmbeddedDocuments("ActiveEffect", [{ ...data, origin: actor.uuid }]);
}

async function removerLocal(actor, pontos) {
  const efs = efeitosAcumulo(actor).sort((a, b) => b.getFlag(MODULE_ID, "pontos") - a.getFlag(MODULE_ID, "pontos"));
  const ef = efs[0];
  if (!ef) return;
  const resto = ef.getFlag(MODULE_ID, "pontos") - pontos;
  if (resto <= 0) await ef.delete();
  else await ef.update({ name: nomeEfeito(ef.getFlag(MODULE_ID, "acumulo"), resto), [`flags.${MODULE_ID}.pontos`]: resto });
}

async function disparar(actor, tipo) {
  const def = ACUMULOS[tipo];
  const d = def.disparo;
  const speaker = ChatMessage.getSpeaker({ actor });
  const titulo = loc("SHV.Acumulo.Disparou", { tipo: loc(def.nome), nome: actor.name });
  if (d.dano) {
    const roll = await new Roll(d.dano, actor.getRollData()).evaluate();
    await roll.toMessage({ speaker, flavor: `${titulo} (${CONFIG.DND5E.damageTypes[d.tipo]?.label ?? d.tipo})` });
    await actor.applyDamage([{ value: roll.total, type: d.tipo }]);
  }
  if (d.efeito) {
    const e = d.efeito;
    const duration = e.segundos ? { value: e.segundos, units: "seconds" }
      : e.rodadas ? { value: e.rodadas, units: "rounds" } : {};
    await actor.createEmbeddedDocuments("ActiveEffect", [{
      name: loc(e.nome), img: def.img, statuses: e.statuses ?? [], duration,
      description: e.desc ? loc(e.desc) : "", origin: actor.uuid,
      changes: (e.changes ?? []).map(c => ({ ...c, phase: "initial" })),
      flags: { [MODULE_ID]: { disparo: tipo } }
    }]);
    if (!d.dano) await ChatMessage.create({ speaker, content: `<p><strong>${titulo}</strong></p>` });
  }
  if (d.teste) {
    const rolls = await actor.rollSavingThrow({ ability: d.teste.atr, target: d.teste.cd },
      { configure: false }, { data: { flavor: titulo } });
    const total = rolls?.[0]?.total ?? 0;
    if (total < d.teste.cd) {
      await actor.update({ "system.attributes.hp.value": 0 });
      await ChatMessage.create({ speaker, content: `<p>${loc("SHV.Acumulo.MorteFalhou", { nome: actor.name })}</p>` });
    }
  }
}

/** Fim do turno: cai 1 ponto de cada acúmulo que não ganhou pontos desde o último turno. */
export async function decairAcumulos(actor) {
  if (!actor || !setting("acumuloDecai")) return;
  for (const ef of efeitosAcumulo(actor)) {
    if (ef.getFlag(MODULE_ID, "ganhou")) {
      await ef.setFlag(MODULE_ID, "ganhou", false);
      continue;
    }
    const resto = (ef.getFlag(MODULE_ID, "pontos") ?? 1) - 1;
    if (resto <= 0) await ef.delete();
    else await ef.update({ name: nomeEfeito(ef.getFlag(MODULE_ID, "acumulo"), resto), [`flags.${MODULE_ID}.pontos`]: resto });
  }
}

/* -------------------------------------------- */
/*  De onde vem o acúmulo de um ataque          */
/* -------------------------------------------- */

/** Junta os acúmulos que uma atividade aplica: da atividade, do item (arma/encantamento) e do ator (magias). */
export function acumulosDaAtividade(activity) {
  const out = [];
  const add = raw => {
    const a = lerAcumulo(raw);
    if (a?.tipo) out.push(a);
  };
  add(activity?.flags?.[MODULE_ID]?.acumulo);
  const item = activity?.item;
  if (item) {
    add(item.flags?.[MODULE_ID]?.acumulo);
    if (item.type === "spell") add(item.actor?.flags?.[MODULE_ID]?.acumuloMagia);
  }
  // soma o mesmo tipo vindo de fontes diferentes
  const soma = {};
  for (const a of out) soma[a.tipo] = (soma[a.tipo] ?? 0) + a.valor;
  return Object.entries(soma).map(([tipo, valor]) => ({ tipo, valor }));
}

export function remocaoDaAtividade(activity) {
  const a = lerAcumulo(activity?.flags?.[MODULE_ID]?.acumulo);
  return a?.remover ?? 0;
}
