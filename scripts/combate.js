/**
 * Ganchos de combate: acertos (acúmulos, Seda/ALMA, Retomada), Exposto, decaimento dos acúmulos
 * e botões de acúmulo para testes de resistência. Com o MidiQOL ativo, usa os alvos atingidos e as
 * falhas de resistência do próprio fluxo do Midi.
 */
import { ACUMULOS, MODULE_ID, loc, setting } from "./constantes.js";
import {
  acumular, acumulosDaAtividade, alternarStatus, decairAcumulos, remocaoDaAtividade, removerAcumulo
} from "./acumulos.js";

const midiAtivo = () => game.modules.get("midi-qol")?.active;

function ehCorpoACorpo(activity, attackMode) {
  const tipo = activity?.getActionType?.(attackMode) ?? activity?.actionType ?? "";
  return tipo === "mwak" || tipo === "msak";
}

function ehArma(activity) {
  return activity?.item?.type === "weapon" || activity?.attack?.type?.classification === "weapon";
}

function alvosAtuais() {
  return [...game.user.targets].map(t => t.actor).filter(Boolean);
}

/* -------------------------------------------- */
/*  Exposto: vantagem e crítico no corpo a corpo */
/* -------------------------------------------- */

function alvoExposto() {
  const alvos = alvosAtuais();
  return alvos.length === 1 && alvos[0].statuses?.has("shvExposto") ? alvos[0] : null;
}

function preAtaque(config) {
  if (!setting("expostoAutomatico")) return;
  const activity = config.subject;
  if (!ehCorpoACorpo(activity, config.attackMode) || !alvoExposto()) return;
  const r = config.rolls?.[0];
  if (r) {
    r.options ??= {};
    r.options.advantage = true;
  }
}

function preDano(config, dialog) {
  if (!setting("expostoAutomatico")) return;
  const activity = config.subject;
  if (activity?.type !== "attack" || !ehCorpoACorpo(activity, config.attackMode)) return;
  const alvo = alvoExposto();
  if (!alvo) return;
  config.isCritical = true;
  if (dialog) {
    dialog.options ??= {};
    dialog.options.defaultButton = "critical";
  }
  // o Exposto se gasta no golpe
  alternarStatus(alvo, "shvExposto", false);
}

/* -------------------------------------------- */
/*  Acertos                                     */
/* -------------------------------------------- */

async function aoAcertar(activity, alvos, { corpo, critico }) {
  const atacante = activity?.actor;
  if (!atacante) return;
  Hooks.callAll("shvAcerto", { activity, alvos, corpo, critico });
  // acúmulos
  if (setting("acumuloAutomatico")) {
    const acs = acumulosDaAtividade(activity);
    for (const alvo of alvos) {
      for (const a of acs) await acumular(alvo, a.tipo, a.valor * (critico && setting("acumuloCriticoDobra") ? 2 : 1));
    }
  }
  if (!alvos.length || !corpo) return;
  // Seda / ALMA: 1 por turno (ALMA: 2 com Coletor de Alma)
  if (setting("ganhoRecurso") && ehArma(activity)) await ganharRecurso(atacante);
  // Retomada: cura 1d6 a cada acerto corpo a corpo
  if (atacante.statuses?.has("shvRetomada")) {
    const roll = await new Roll("1d6").evaluate();
    await roll.toMessage({
      speaker: ChatMessage.getSpeaker({ actor: atacante }), flavor: loc("SHV.Condicao.RetomadaCura")
    });
    await atacante.applyDamage([{ value: roll.total, type: "healing" }]);
  }
}

function chaveTurno() {
  const c = game.combat;
  return c?.started ? `${c.id}.${c.round}.${c.turn}` : null;
}

async function ganharRecurso(actor) {
  const chave = chaveTurno();
  for (const ident of ["seda", "alma"]) {
    const item = actor.items.find(i => i.system.identifier === ident);
    if (!item?.system.uses?.max) continue;
    const coletor = ident === "alma" && actor.appliedEffects.some(e => /coletor de alma|soul catcher/i.test(e.name));
    const maxTurno = coletor ? 2 : 1;
    const reg = actor.getFlag(MODULE_ID, `ganho.${ident}`) ?? {};
    const ja = chave && reg.chave === chave ? reg.n : 0;
    if (chave && ja >= maxTurno) continue;
    if (item.system.uses.spent <= 0) continue;
    await item.update({ "system.uses.spent": item.system.uses.spent - 1 });
    if (chave) await actor.setFlag(MODULE_ID, `ganho.${ident}`, { chave, n: ja + 1 });
  }
}

/** dnd5e puro: compara o ataque com a CA dos alvos marcados. */
function aoRolarAtaque(rolls, { subject: activity }) {
  if (midiAtivo() || !activity || !rolls?.length) return;
  const roll = rolls[0];
  const alvos = alvosAtuais();
  const atingidos = alvos.filter(a => {
    if (roll.isFumble) return false;
    if (roll.isCritical) return true;
    const ca = a.system.attributes?.ac?.value;
    return ca == null || roll.total >= ca;
  });
  aoAcertar(activity, atingidos, {
    corpo: ehCorpoACorpo(activity, roll.options?.attackMode), critico: roll.isCritical
  });
}

/* -------------------------------------------- */
/*  Testes de resistência e dano sem ataque     */
/* -------------------------------------------- */

async function aoRolarDano(rolls, { subject: activity } = {}) {
  if (!activity || activity.type === "attack" || midiAtivo()) return;
  const acs = acumulosDaAtividade(activity);
  if (!acs.length) return;
  const alvos = [...game.user.targets].filter(t => t.actor);
  const linhas = acs.map(a => `${loc(ACUMULOS[a.tipo].nome)} (${a.valor})`).join(", ");
  const botoes = alvos.map(t => `<button type="button" data-shv-acumular="${t.actor.uuid}">${t.name}</button>`).join("");
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: activity.actor }),
    content: `<div class="shv-acumulo-card"><p><strong>${loc("SHV.Acumulo.Titulo")}:</strong> ${linhas}</p>`
      + `<p>${loc("SHV.Acumulo.AplicarDica")}</p><div class="shv-botoes">${botoes || `<em>${loc("SHV.Acumulo.SemAlvos")}</em>`}</div></div>`,
    flags: { [MODULE_ID]: { acumulos: acs } }
  });
}

function prepararCartao(message, html) {
  const acs = message.getFlag(MODULE_ID, "acumulos");
  if (!acs) return;
  html.querySelectorAll("[data-shv-acumular]").forEach(btn => {
    btn.addEventListener("click", async ev => {
      ev.preventDefault();
      const actor = await fromUuid(btn.dataset.shvAcumular);
      if (!actor) return;
      for (const a of acs) await acumular(actor, a.tipo, a.valor);
      btn.disabled = true;
    });
  });
}

/* -------------------------------------------- */
/*  MidiQOL                                     */
/* -------------------------------------------- */

function registrarMidi() {
  Hooks.on("midi-qol.AttackRollComplete", wf => {
    const alvos = [...(wf.hitTargets ?? [])].map(t => t.actor).filter(Boolean);
    aoAcertar(wf.activity, alvos, {
      corpo: ehCorpoACorpo(wf.activity, wf.attackMode), critico: !!wf.isCritical
    });
  });
  Hooks.on("midi-qol.RollComplete", async wf => {
    const activity = wf.activity;
    if (activity?.type === "save") {
      Hooks.callAll("shvFalhaResistencia", { activity, alvos: [...(wf.failedSaves ?? [])].map(t => t.actor ?? t).filter(Boolean) });
    }
    Hooks.callAll("shvFluxoCompleto", wf);
    if (!activity || activity.type === "attack" || !setting("acumuloAutomatico")) return;
    const acs = acumulosDaAtividade(activity);
    if (!acs.length) return;
    const alvos = activity.type === "save" ? [...(wf.failedSaves ?? [])] : [...(wf.hitTargets ?? wf.targets ?? [])];
    for (const t of alvos) {
      if (!t.actor) continue;
      for (const a of acs) await acumular(t.actor, a.tipo, a.valor);
    }
  });
}

/* -------------------------------------------- */
/*  Uso de atividades que removem acúmulo       */
/* -------------------------------------------- */

async function aoUsarAtividade(activity) {
  const n = remocaoDaAtividade(activity);
  if (!n) return;
  const alvos = alvosAtuais();
  const lista = alvos.length && activity.range?.units !== "self" ? alvos : [activity.actor];
  for (const a of lista) await removerAcumulo(a, n);
}

/* -------------------------------------------- */
/*  Decaimento no fim do turno                  */
/* -------------------------------------------- */

function aoMudarTurno(combat, anterior) {
  if (!game.users.activeGM?.isSelf) return;
  const c = combat.combatants.get(anterior?.combatantId);
  if (c?.actor) decairAcumulos(c.actor);
}

export function registrarCombate() {
  Hooks.on("dnd5e.preRollAttackV2", preAtaque);
  Hooks.on("dnd5e.preRollDamageV2", preDano);
  Hooks.on("dnd5e.rollAttackV2", aoRolarAtaque);
  Hooks.on("dnd5e.rollDamageV2", aoRolarDano);
  Hooks.on("dnd5e.postUseActivity", aoUsarAtividade);
  Hooks.on("renderChatMessageHTML", prepararCartao);
  Hooks.on("combatTurnChange", aoMudarTurno);
  if (midiAtivo()) registrarMidi();
}
