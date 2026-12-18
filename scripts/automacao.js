/**
 * Motor de automação das características, magias e itens.
 *
 * Atividades levam flags.<módulo>.auto com o que o dnd5e sozinho não faz:
 *   custoPV        "2d4"           dano em si mesmo depois do uso (Balas de Sangue, Cortar-se...)
 *   definirPV      "@classes.barbarian.levels"   fixa os PV atuais
 *   exaustao       1               níveis de exaustão depois do uso
 *   acumuloProprio "loucura:1"     acúmulo de status em si mesmo
 *   recurso        {item, qtd, alvo: "self"|"alvos"}   devolve (qtd > 0) ou gasta usos de um item pelo identificador
 *   quantidade     5               soma à quantidade do próprio item
 *   escolher       {grupo, max}    janela para ligar efeitos do grupo no próprio item
 *   repetir        "3 + @nivelAcima"  usa a atividade de novo, sem gastar, até completar o total
 *   porAlvo        true            uma rolagem separada para cada alvo marcado
 *   empurrar       10 | -10        empurra (ou puxa) quem foi atingido / falhou no teste
 *   aoCritico      {status: [..], acumulo}  condições (ou acúmulo) no alvo quando o ataque é crítico
 *   removerStatus  "shvExposto"    tira a condição do alvo atingido
 *   drenar         0.5             cura a si mesmo com a fração do dano causado
 *   statusAlvo     [..]            condições no alvo atingido / que falhou
 *   acumuloAlvo    "sangramento:1" acúmulo no alvo atingido / que falhou
 *   alvosUso       {status, remover, empurrar}  condições postas/tiradas (ou empurrão) nos alvos marcados logo no uso
 *   recuperarEspaco "@prof"         janela para recuperar um espaço de magia gasto até esse círculo
 *   proximaMagiaGratis true         a próxima magia sai sem gastar espaço
 *
 * Efeitos levam flags.<módulo>:
 *   escolha "grupo"                participa da janela de escolha (ver acima)
 *   perTurno {dano|cura, tipo, momento: "inicio"|"fim"}   dano ou cura a cada turno de quem tem o efeito
 *   ganho {item, qtd, quando: "acerto"|"acertoCorpo"|"critico"|"iniciativa", durante}  recupera usos
 *   escalaQuantidade {divisor, mudanca: índice}           valor da mudança multiplicado por floor(qtd/divisor)
 *   porUsos {min}                  liga quando os usos gastos do item chegam a min (níveis de Esvaziamento)
 *   curaAcerto {formula, quando: "acerto"|"acertoCorpo"}  cura quem tem o efeito ao acertar
 *   danoMinimo / rerrolar (no ator, via mudança flags.<módulo>.danoMinimo.<tipo|all>) dados de dano com mínimo / rerrolar 1
 * Itens levam flags.<módulo>:
 *   aoReceber {recurso: {item, qtd}, recuperacao: {item, rec}}  ajustes quando o item entra na ficha
 *   aoZerarPV {atividade}           oferece a atividade quando os PV chegam a 0
 *   aoConjurar {atividade, escola, nivelMin}  oferece a atividade depois de conjurar uma magia que combine
 * e o atacante pode ter flags.<módulo>.ignoraResistencia.<tipo> ("magia" | "tudo") e
 * flags.<módulo>.rebaixaImunidade.<tipo> (imunidade conta como resistência).
 */
import { MODULE_ID, loc, setting } from "./constantes.js";
import { acumular, alternarStatus, noMestre } from "./acumulos.js";

const Q_MOVER = `${MODULE_ID}.mover`;
const Q_USOS = `${MODULE_ID}.usos`;
const Q_DANO = `${MODULE_ID}.dano`;

const midiAtivo = () => !!game.modules?.get?.("midi-qol")?.active;
const flagsDe = doc => doc?.flags?.[MODULE_ID] ?? {};
export const autoDe = activity => flagsDe(activity).auto ?? null;
const ligado = () => setting("motorAutomacao") !== false;

/* -------------------------------------------- */
/*  Utilidades                                  */
/* -------------------------------------------- */

export async function rolarValor(formula, rollData = {}) {
  if (typeof formula === "number") return formula;
  const r = await new Roll(String(formula), rollData).evaluate();
  return r.total ?? 0;
}

function dadosDoUso(activity, usage = {}) {
  const rd = activity?.getRollData?.() ?? activity?.actor?.getRollData?.() ?? {};
  const acima = Number(usage?.scaling ?? 0) || 0;
  rd.nivelAcima = acima;
  rd.nivelMagia = Number(activity?.item?.system?.level ?? 0) + acima;
  return rd;
}

function tokenDe(actor) {
  return actor?.token?.object ?? actor?.getActiveTokens?.()[0] ?? null;
}

function cartao(actor, html) {
  return ChatMessage.create({ speaker: ChatMessage.getSpeaker({ actor }), content: `<div class="shv-auto-card">${html}</div>` });
}

/** Ajusta usos de um item pelo identificador (qtd > 0 recupera, < 0 gasta). */
export async function ajustarUsos(actor, ident, qtd) {
  if (!actor || !ident || !qtd) return false;
  return noMestre(Q_USOS, { actorUuid: actor.uuid, ident, qtd }, actor);
}

async function ajustarUsosLocal(actor, ident, qtd) {
  const item = actor.items.find(i => i.system?.identifier === ident);
  const uses = item?.system?.uses;
  if (!uses?.max) return false;
  const max = Number(uses.max) || 0;
  const spent = Math.clamp(Number(uses.spent ?? 0) - qtd, 0, max);
  if (spent === uses.spent) return false;
  await item.update({ "system.uses.spent": spent });
  return true;
}

/* -------------------------------------------- */
/*  Empurrar e puxar                            */
/* -------------------------------------------- */

export async function empurrar(fonteActor, alvoActor, pes) {
  const fonte = tokenDe(fonteActor);
  const alvo = tokenDe(alvoActor);
  if (!fonte || !alvo || !pes) return false;
  return noMestre(Q_MOVER, { fonte: fonte.document.uuid, alvo: alvo.document.uuid, pes }, alvoActor);
}

export function destinoEmpurrao(fonte, alvo, pes, grid = canvas.grid, dist = canvas.scene?.grid?.distance ?? 5) {
  const dx = alvo.center.x - fonte.center.x;
  const dy = alvo.center.y - fonte.center.y;
  const len = Math.hypot(dx, dy) || 1;
  const px = (pes / dist) * grid.size;
  // puxar não passa por cima de quem puxa: para no espaço vizinho
  const maxPuxar = Math.max(0, len - grid.size);
  const passo = pes < 0 ? -Math.min(Math.abs(px), maxPuxar) : px;
  const cx = alvo.center.x + (dx / len) * passo;
  const cy = alvo.center.y + (dy / len) * passo;
  const w = (alvo.document?.width ?? 1) * grid.size;
  const h = (alvo.document?.height ?? 1) * grid.size;
  let x = cx - w / 2;
  let y = cy - h / 2;
  if (grid.size) {
    x = Math.round(x / grid.size) * grid.size;
    y = Math.round(y / grid.size) * grid.size;
  }
  return { x, y };
}

async function moverLocal({ fonte, alvo, pes }) {
  const f = await fromUuid(fonte);
  const a = await fromUuid(alvo);
  if (!f?.object || !a?.object) return false;
  const { x, y } = destinoEmpurrao(f.object, a.object, pes);
  // não atravessa paredes de movimento
  const col = a.object.checkCollision?.({ x: x + a.object.w / 2, y: y + a.object.h / 2 }, { type: "move", mode: "any" });
  if (col) return false;
  await a.update({ x, y }, { animate: true });
  return true;
}

/* -------------------------------------------- */
/*  Escolha de efeitos                          */
/* -------------------------------------------- */

export async function escolherEfeitos(item, grupo, max = 1) {
  const opcoes = item.effects.filter(e => flagsDe(e).escolha === grupo);
  if (!opcoes.length) return [];
  const tipo = max > 1 ? "checkbox" : "radio";
  const linhas = opcoes.map(e => `<label class="shv-escolha"><input type="${tipo}" name="shv-escolha" value="${e.id}" ${e.disabled ? "" : "checked"}>`
    + `<img src="${e.img}" alt=""> <span>${e.name}</span></label>`).join("");
  const DialogV2 = foundry.applications.api.DialogV2;
  const ids = await DialogV2.prompt({
    window: { title: loc("SHV.Auto.EscolherTitulo", { nome: item.name }) },
    content: `<p>${loc(max > 1 ? "SHV.Auto.EscolherVarios" : "SHV.Auto.EscolherUm", { max })}</p><div class="shv-escolhas">${linhas}</div>`,
    ok: {
      label: loc("SHV.Auto.Aplicar"),
      callback: (_ev, button) => [...button.form.querySelectorAll("input[name=shv-escolha]:checked")].map(i => i.value)
    },
    rejectClose: false
  });
  if (!ids) return null;
  const escolhidos = ids.slice(0, max);
  await item.updateEmbeddedDocuments("ActiveEffect", opcoes.map(e => ({ _id: e.id, disabled: !escolhidos.includes(e.id) })));
  return escolhidos;
}

/* -------------------------------------------- */
/*  Uso das atividades                          */
/* -------------------------------------------- */

const pendentesPorAlvo = new WeakSet();

function antesDeUsar(activity, usage = {}) {
  if (!ligado()) return true;
  const auto = autoDe(activity);
  if (!auto?.porAlvo || usage.shvPorAlvo) return true;
  const alvos = [...game.user.targets];
  if (alvos.length < 2) return true;
  // refaz o uso uma vez por alvo (o primeiro gasta, os outros não)
  if (pendentesPorAlvo.has(activity)) return true;
  pendentesPorAlvo.add(activity);
  (async () => {
    try {
      for (const [i, t] of alvos.entries()) {
        t.setTarget(true, { releaseOthers: true, groupSelection: false });
        await activity.use({ ...usage, shvPorAlvo: true, consume: i === 0 ? usage.consume : false }, { configure: i === 0 });
      }
    } finally {
      alvos.forEach((t, i) => t.setTarget(true, { releaseOthers: i === 0, groupSelection: true }));
      pendentesPorAlvo.delete(activity);
    }
  })();
  return false;
}

async function depoisDeUsar(activity, usage = {}) {
  if (!ligado()) return;
  const auto = autoDe(activity);
  if (!auto) return;
  const actor = activity.actor;
  const item = activity.item;
  if (!actor) return;
  const rd = dadosDoUso(activity, usage);

  if (auto.custoPV && !usage.shvRepeticao) {
    const v = await rolarValor(auto.custoPV, rd);
    if (v > 0) {
      await noMestre(Q_DANO, { actorUuid: actor.uuid, valor: v }, actor);
      await cartao(actor, `<p>${loc("SHV.Auto.CustoPV", { nome: activity.name || item.name, valor: v })}</p>`);
    }
  }
  if (auto.definirPV) {
    const v = Math.max(0, await rolarValor(auto.definirPV, rd));
    await actor.update({ "system.attributes.hp.value": v });
  }
  if (auto.exaustao && !usage.shvRepeticao) {
    const atual = Number(actor.system.attributes?.exhaustion ?? 0);
    await actor.update({ "system.attributes.exhaustion": Math.min(6, atual + Number(auto.exaustao)) });
  }
  if (auto.acumuloProprio && !usage.shvRepeticao) {
    const [tipo, valor] = String(auto.acumuloProprio).split(":");
    await acumular(actor, tipo, Number(valor) || 1);
  }
  if (auto.recurso) {
    const lista = Array.isArray(auto.recurso) ? auto.recurso : [auto.recurso];
    for (const r of lista) {
      const alvos = r.alvo === "alvos" ? [...game.user.targets].map(t => t.actor).filter(Boolean) : [actor];
      const qtd = await rolarValor(r.qtd ?? 1, rd);
      for (const a of alvos) await ajustarUsos(a, r.item, qtd);
    }
  }
  if (auto.quantidade && item) {
    await item.update({ "system.quantity": Math.max(0, Number(item.system.quantity ?? 0) + Number(auto.quantidade)) });
  }
  if (auto.escolher && item) {
    const e = typeof auto.escolher === "string" ? { grupo: auto.escolher } : auto.escolher;
    await escolherEfeitos(item, e.grupo, Number(e.max ?? 1));
  }
  if (auto.alvosUso) {
    for (const t of game.user.targets) {
      if (!t.actor) continue;
      for (const st of [].concat(auto.alvosUso.status ?? [])) await alternarStatus(t.actor, st, true);
      for (const st of [].concat(auto.alvosUso.remover ?? [])) await alternarStatus(t.actor, st, false);
      if (auto.alvosUso.empurrar) await empurrar(actor, t.actor, Number(auto.alvosUso.empurrar));
    }
  }
  if (auto.recuperarEspaco && !usage.shvRepeticao) {
    await recuperarEspaco(actor, Math.floor(await rolarValor(auto.recuperarEspaco, rd)));
  }
  if (auto.proximaMagiaGratis) await actor.setFlag(MODULE_ID, "magiaGratis", true);
  if (auto.repetir && !usage.shvRepeticao) {
    const total = Math.min(20, Math.max(1, Math.floor(await rolarValor(auto.repetir, rd))));
    for (let i = 1; i < total; i++) {
      await cartao(actor, `<p>${loc("SHV.Auto.Repeticao", { nome: activity.name || item.name, n: i + 1, total })}</p>`);
      await activity.use({ ...usage, shvRepeticao: true, consume: false }, { configure: false });
    }
  }
}

/* -------------------------------------------- */
/*  Acertos, falhas e dano                      */
/* -------------------------------------------- */

async function aplicarNosAlvos(activity, alvos, { critico = false } = {}) {
  if (!alvos.length || !ligado()) return;
  // armas com acúmulo só no crítico (Uchigatana)
  const acCrit = flagsDe(activity?.item).acumuloCritico;
  if (critico && acCrit) {
    const [tipo, valor] = String(acCrit).split(":");
    for (const alvo of alvos) await acumular(alvo, tipo, Number(valor) || 1);
  }
  const auto = autoDe(activity);
  if (!auto) return;
  const actor = activity.actor;
  for (const alvo of alvos) {
    if (auto.empurrar) await empurrar(actor, alvo, Number(auto.empurrar));
    if (auto.removerStatus) await alternarStatus(alvo, auto.removerStatus, false);
    for (const s of auto.statusAlvo ?? []) await alternarStatus(alvo, s, true);
    if (auto.acumuloAlvo) {
      const [tipo, valor] = String(auto.acumuloAlvo).split(":");
      await acumular(alvo, tipo, Number(valor) || 1);
    }
    if (critico) for (const s of auto.aoCritico?.status ?? []) await alternarStatus(alvo, s, true);
    if (critico && auto.aoCritico?.acumulo) {
      const [tipo, valor] = String(auto.aoCritico.acumulo).split(":");
      await acumular(alvo, tipo, Number(valor) || 1);
    }
  }
}

async function drenarMidi(wf) {
  const auto = autoDe(wf.activity);
  if (!auto?.drenar || !ligado()) return;
  const total = (wf.damageList ?? []).reduce((s, d) => s + Math.max(0, Number(d.hpDamage ?? d.totalDamage ?? 0)), 0);
  const cura = Math.floor(total * Number(auto.drenar));
  if (cura > 0) {
    await wf.actor.applyDamage([{ value: cura, type: "healing" }]);
    await cartao(wf.actor, `<p>${loc("SHV.Auto.Drenar", { nome: wf.activity.name || wf.item.name, valor: cura })}</p>`);
  }
}

/** Sem MidiQOL: cartão com botões (curar com a fração do dano, empurrar quem falhou). */
async function aoRolarDano(rolls, { subject: activity } = {}) {
  if (midiAtivo() || !ligado() || !activity) return;
  const auto = autoDe(activity);
  if (!auto) return;
  const total = (rolls ?? []).reduce((s, r) => s + (r.total ?? 0), 0);
  const partes = [];
  if (auto.drenar) {
    const cura = Math.floor(total * Number(auto.drenar));
    partes.push(`<button type="button" data-shv-auto="drenar" data-valor="${cura}">${loc("SHV.Auto.BotaoDrenar", { valor: cura })}</button>`);
  }
  if (activity.type === "save" && (auto.empurrar || auto.statusAlvo?.length || auto.acumuloAlvo)) {
    for (const t of game.user.targets) {
      partes.push(`<button type="button" data-shv-auto="falhou" data-alvo="${t.actor?.uuid}">${loc("SHV.Auto.BotaoFalhou", { nome: t.name })}</button>`);
    }
  }
  if (!partes.length) return;
  await ChatMessage.create({
    speaker: ChatMessage.getSpeaker({ actor: activity.actor }),
    content: `<div class="shv-auto-card"><p><strong>${activity.name || activity.item.name}</strong></p><div class="shv-botoes">${partes.join("")}</div></div>`,
    flags: { [MODULE_ID]: { autoAtividade: activity.uuid } }
  });
}

function prepararCartao(message, html) {
  const uuid = message.getFlag?.(MODULE_ID, "autoAtividade");
  if (!uuid) return;
  html.querySelectorAll("[data-shv-auto]").forEach(btn => btn.addEventListener("click", async ev => {
    ev.preventDefault();
    const activity = await fromUuid(uuid);
    if (!activity) return;
    if (btn.dataset.shvAuto === "drenar") {
      await activity.actor.applyDamage([{ value: Number(btn.dataset.valor), type: "healing" }]);
    } else {
      const alvo = await fromUuid(btn.dataset.alvo);
      if (alvo) await aplicarNosAlvos(activity, [alvo]);
    }
    btn.disabled = true;
  }));
}

/* -------------------------------------------- */
/*  Ignorar resistência / rebaixar imunidade     */
/* -------------------------------------------- */

function atorFonte(options) {
  const uuid = options?.midi?.sourceActorUuid;
  if (uuid) {
    try { return fromUuidSync(uuid); } catch { /* segue */ }
  }
  const msg = options?.originatingMessage;
  return msg ? ChatMessage.getSpeakerActor?.(msg.speaker) ?? null : null;
}

function ehMagia(options) {
  if (options?.midi?.itemType) return options.midi.itemType === "spell";
  const it = options?.originatingMessage?.getAssociatedItem?.();
  return it?.type === "spell";
}

export function ajustarDanoRecebido(actor, damages, options) {
  if (!ligado()) return;
  const fonte = atorFonte(options);
  const fl = { ...flagsDe(fonte) };
  // sem o MidiQOL: a própria atividade pode ignorar resistências (com ele, vai em midiProperties.ignoreTraits)
  if (!options?.midi) {
    const act = options?.originatingMessage?.getAssociatedActivity?.();
    const lista = autoDe(act)?.ignoraResistencia;
    if (lista?.length) fl.ignoraResistencia = { ...(fl.ignoraResistencia ?? {}), ...Object.fromEntries(lista.map(t => [t, "tudo"])) };
  }
  if (!fl.ignoraResistencia && !fl.rebaixaImunidade) return;
  const magia = ehMagia(options);
  const vale = v => v === "tudo" || v === "all" || (magia && (v === "magia" || v === "spell"));
  const tipos = new Set(damages.map(d => d.type));
  for (const [tipo, v] of Object.entries(fl.ignoraResistencia ?? {})) {
    if (!vale(v)) continue;
    const alvo = tipo === "all" ? tipos : new Set([tipo]);
    for (const t of alvo) {
      if (!tipos.has(t)) continue;
      options.ignore ??= {};
      if (options.ignore !== true) {
        if (!(options.ignore.resistance instanceof Set)) options.ignore.resistance = new Set();
        options.ignore.resistance.add(t);
      }
    }
  }
  for (const [tipo, v] of Object.entries(fl.rebaixaImunidade ?? {})) {
    if (!vale(v) || !tipos.has(tipo)) continue;
    if (options.downgrade === true) continue;
    if (!(options.downgrade instanceof Set)) options.downgrade = new Set();
    options.downgrade.add(tipo);
  }
}

/* -------------------------------------------- */
/*  Efeitos: por turno, ganhos, quantidade       */
/* -------------------------------------------- */

function efeitosAtivos(actor) {
  const lista = [...(actor?.appliedEffects ?? actor?.effects ?? [])];
  // encantamentos ficam no item (Chikage desembainhada...)
  for (const item of actor?.items ?? []) {
    for (const e of item.effects ?? []) if (e.type === "enchantment" && e.isAppliedEnchantment && !lista.includes(e)) lista.push(e);
  }
  return lista.filter(e => !e.disabled && !e.isSuppressed);
}

export async function aplicarPorTurno(actor, momento) {
  if (!actor || !ligado()) return 0;
  let n = 0;
  for (const e of efeitosAtivos(actor)) {
    const pt = flagsDe(e).perTurno;
    if (!pt || (pt.momento ?? "inicio") !== momento) continue;
    const valor = await rolarValor(pt.dano ?? pt.cura, actor.getRollData());
    if (!valor) continue;
    const tipo = pt.cura ? (pt.tipo ?? "healing") : (pt.tipo ?? "none");
    if (tipo === "none") await actor.applyDamage(valor);
    else await actor.applyDamage([{ value: valor, type: tipo }]);
    await cartao(actor, `<p>${loc(pt.cura ? "SHV.Auto.CuraTurno" : "SHV.Auto.DanoTurno", { efeito: e.name, valor })}</p>`);
    n++;
  }
  return n;
}

export async function aplicarGanhos(actor, quando, { furia = false } = {}) {
  if (!actor || !ligado()) return 0;
  let n = 0;
  for (const e of efeitosAtivos(actor)) {
    const g = flagsDe(e).ganho;
    if (!g) continue;
    const qs = Array.isArray(g.quando) ? g.quando : [g.quando];
    if (!qs.includes(quando)) continue;
    if (g.durante === "rage" && !furia) continue;
    if (await ajustarUsos(actor, g.item, Number(g.qtd ?? 1))) n++;
  }
  return n;
}

/** Efeitos que ligam conforme os usos gastos do item (níveis de Esvaziamento...). */
export async function sincronizarUsos(item) {
  const ups = [];
  const gastos = Number(item.system?.uses?.spent ?? 0);
  for (const e of item.effects ?? []) {
    const pu = flagsDe(e).porUsos;
    if (!pu) continue;
    const quer = gastos < Number(pu.min ?? 1);
    if (!!e.disabled !== quer) ups.push({ _id: e.id, disabled: quer });
  }
  if (ups.length) await item.updateEmbeddedDocuments("ActiveEffect", ups);
  return ups.length;
}

/** Efeitos cujo valor depende da quantidade do item (Fragmentos de Máscara, de Carretel...). */
export async function sincronizarQuantidade(item) {
  const ups = [];
  for (const e of item.effects ?? []) {
    const eq = flagsDe(e).escalaQuantidade;
    if (!eq) continue;
    const mult = Math.floor(Number(item.system?.quantity ?? 0) / Number(eq.divisor || 1));
    const changes = (e.system?.changes ?? e.changes ?? []).map(c => (typeof c.toObject === "function" ? c.toObject() : { ...c }));
    const i = Number(eq.mudanca ?? 0);
    if (!changes[i]) continue;
    const novo = String(Number(eq.valor) * mult);
    if (changes[i].value === novo && e.disabled === (mult === 0)) continue;
    changes[i].value = novo;
    ups.push({ _id: e.id, [e.system?.changes !== undefined ? "system.changes" : "changes"]: changes, disabled: mult === 0 });
  }
  if (ups.length) await item.updateEmbeddedDocuments("ActiveEffect", ups);
  return ups.length;
}


/* -------------------------------------------- */
/*  Espaços de magia                            */
/* -------------------------------------------- */

export function espacosGastos(actor, nivelMax) {
  const out = [];
  for (const [k, sl] of Object.entries(actor?.system?.spells ?? {})) {
    const nivel = k === "pact" ? Number(sl.level ?? 0) : Number(k.replace("spell", ""));
    if (!nivel || nivel > nivelMax || !(Number(sl.max) > 0) || Number(sl.value) >= Number(sl.max)) continue;
    out.push({ chave: k, nivel, valor: Number(sl.value), max: Number(sl.max) });
  }
  return out.sort((a, b) => b.nivel - a.nivel);
}

export async function recuperarEspaco(actor, nivelMax) {
  const lista = espacosGastos(actor, nivelMax);
  if (!lista.length) {
    ui.notifications?.info(loc("SHV.Auto.SemEspaco"));
    return null;
  }
  let chave = lista[0].chave;
  if (lista.length > 1) {
    const linhas = lista.map((e, i) => `<label class="shv-escolha"><input type="radio" name="shv-espaco" value="${e.chave}" ${i ? "" : "checked"}>`
      + `<span>${loc("SHV.Auto.Espaco", { nivel: e.nivel, valor: e.valor, max: e.max })}</span></label>`).join("");
    chave = await foundry.applications.api.DialogV2.prompt({
      window: { title: loc("SHV.Auto.RecuperarEspaco") },
      content: `<div class="shv-escolhas">${linhas}</div>`,
      ok: { label: loc("SHV.Auto.Aplicar"), callback: (_ev, b) => b.form.querySelector("input[name=shv-espaco]:checked")?.value },
      rejectClose: false
    });
    if (!chave) return null;
  }
  const sl = actor.system.spells[chave];
  await actor.update({ [`system.spells.${chave}.value`]: Math.min(Number(sl.max), Number(sl.value) + 1) });
  return chave;
}

/** Próxima magia grátis: a flag é gasta na primeira magia com círculo. */
function magiaGratis(activity, usage) {
  const actor = activity?.actor;
  if (activity?.item?.type !== "spell" || !(activity.item.system?.level > 0)) return;
  if (!actor?.getFlag?.(MODULE_ID, "magiaGratis")) return;
  usage.consume ??= {};
  if (typeof usage.consume === "object") usage.consume.spellSlot = false;
  actor.unsetFlag(MODULE_ID, "magiaGratis");
  ui.notifications?.info(loc("SHV.Auto.MagiaGratis", { nome: activity.item.name }));
}

/* -------------------------------------------- */
/*  Gatilhos dos itens                          */
/* -------------------------------------------- */

function atividadePorNome(item, nome) {
  const acts = [...(item.system?.activities?.values?.() ?? [])];
  return acts.find(a => a.name === nome) ?? acts[0] ?? null;
}

function temUsos(item, activity) {
  const u = item.system?.uses;
  if (u?.max && Number(u.value ?? (Number(u.max) - Number(u.spent ?? 0))) <= 0) return false;
  const au = activity?.uses;
  if (au?.max && Number(au.value ?? (Number(au.max) - Number(au.spent ?? 0))) <= 0) return false;
  return true;
}

async function oferecer(item, activity, texto) {
  if (!activity || !temUsos(item, activity)) return false;
  const ok = await foundry.applications.api.DialogV2.confirm({
    window: { title: item.name },
    content: `<p>${texto}</p>`,
    rejectClose: false
  });
  if (ok) await activity.use({}, { configure: true });
  return !!ok;
}

/** Quem responde por uma ficha: o primeiro dono jogador conectado, ou o Mestre ativo. */
function responsavel(actor) {
  const donos = (game.users?.filter?.(u => u.active && !u.isGM && actor.testUserPermission?.(u, "OWNER")) ?? [])
    .sort((a, b) => a.id.localeCompare(b.id));
  if (donos.length) return donos[0].id === game.user.id;
  return !!game.user?.isActiveGM;
}

export async function aoZerarPV(actor) {
  if (!ligado() || !actor || !responsavel(actor)) return false;
  for (const item of actor.items) {
    const z = flagsDe(item).aoZerarPV;
    if (!z) continue;
    const act = atividadePorNome(item, z.atividade);
    if (await oferecer(item, act, loc("SHV.Auto.OferecerZerar", { nome: act?.name ?? item.name }))) return true;
  }
  return false;
}

export function combinaMagia(cond, spell, nivel) {
  if (!cond || spell?.type !== "spell") return false;
  if (cond.escola && ![].concat(cond.escola).includes(spell.system?.school)) return false;
  if (cond.nivelMin && Number(nivel) < Number(cond.nivelMin)) return false;
  if (cond.cura && ![...(spell.system?.activities?.values?.() ?? [])].some(a => a.type === "heal")) return false;
  if (cond.tipoDano) {
    const tipos = new Set();
    for (const a of spell.system?.activities?.values?.() ?? []) {
      for (const p of a.damage?.parts ?? []) for (const t of p.types ?? []) tipos.add(t);
    }
    if (![].concat(cond.tipoDano).some(t => tipos.has(t))) return false;
  }
  return true;
}

async function aoConjurar(activity, usage) {
  const actor = activity?.actor;
  const spell = activity?.item;
  if (!ligado() || spell?.type !== "spell" || usage?.shvRepeticao || !actor) return;
  const nivel = Number(spell.system?.level ?? 0) + Number(usage?.scaling ?? 0);
  for (const item of actor.items) {
    const c = flagsDe(item).aoConjurar;
    if (!c || item === spell || !combinaMagia(c, spell, nivel)) continue;
    const act = atividadePorNome(item, c.atividade);
    await oferecer(item, act, loc("SHV.Auto.OferecerConjurar", { nome: act?.name ?? item.name, magia: spell.name }));
  }
}

const recebidos = new Set();

/** Aplica os ajustes de quem tem aoReceber assim que o item alvo também está na ficha (vale nas duas ordens). */
export async function aoReceber(item) {
  const actor = item.parent;
  if (!actor) return 0;
  const ident = item.system?.identifier;
  const fontes = actor.items.filter(i => {
    const r = flagsDe(i).aoReceber;
    if (!r || recebidos.has(i.uuid) || i.getFlag?.(MODULE_ID, "recebido")) return false;
    return i === item || r.recurso?.item === ident || r.recuperacao?.item === ident;
  });
  let n = 0;
  for (const fonte of fontes) {
    const r = flagsDe(fonte).aoReceber;
    const alvoR = r.recurso && actor.items.find(i => i.system?.identifier === r.recurso.item);
    const alvoC = r.recuperacao && actor.items.find(i => i.system?.identifier === r.recuperacao.item);
    if ((r.recurso && !alvoR) || (r.recuperacao && !alvoC)) continue;  // espera o outro item chegar
    recebidos.add(fonte.uuid);
    if (alvoR) await ajustarUsosLocal(actor, r.recurso.item, Number(r.recurso.qtd ?? 1));
    if (alvoC?.system?.uses) {
      const rec = [].concat(r.recuperacao.rec).map(period => ({ period, type: "recoverAll" }));
      await alvoC.update({ "system.uses.recovery": rec });
    }
    await fonte.setFlag(MODULE_ID, "recebido", true);
    n++;
  }
  return n;
}

/* -------------------------------------------- */
/*  Dados de dano: mínimo e rerrolar            */
/* -------------------------------------------- */

const DADO = /(\d*d\d+)((?:[a-z]+\d*)*)/gi;

export function ajustarFormula(formula, { minimo = 0, rerrolar = 0 } = {}) {
  return String(formula).replace(DADO, (m, dado, mods) => {
    let out = dado + mods;
    if (minimo && !/min\d/.test(mods)) out += `min${minimo}`;
    if (rerrolar && !/r\d/.test(mods.replace(/min\d+/g, ""))) out += `r<=${rerrolar}`;
    return out;
  });
}

function tiposDaRolagem(roll) {
  const t = roll?.options?.types ?? (roll?.options?.type ? [roll.options.type] : []);
  return new Set(t);
}

export function ajustarDadosDano(config) {
  if (!ligado()) return;
  const activity = config?.subject;
  const fl = flagsDe(activity?.actor);
  const minimos = fl.danoMinimo ?? {};
  const rerr = fl.rerrolar ?? {};
  if (!Object.keys(minimos).length && !Object.keys(rerr).length) return;
  const valor = (mapa, tipos) => {
    let v = Number(mapa.all ?? 0) || 0;
    for (const t of tipos) v = Math.max(v, Number(mapa[t] ?? 0) || 0);
    return v;
  };
  for (const roll of config.rolls ?? []) {
    const tipos = tiposDaRolagem(roll);
    const minimo = valor(minimos, tipos);
    const rerrolar = valor(rerr, tipos);
    if (!minimo && !rerrolar) continue;
    roll.parts = (roll.parts ?? []).map(p => ajustarFormula(p, { minimo, rerrolar }));
  }
}

/** Cura ao acertar (Lenda do Lobo, Êxtase, Frenesi de Seda...). */
export async function curarAoAcertar(actor, quando) {
  if (!actor || !ligado()) return 0;
  let total = 0;
  for (const e of efeitosAtivos(actor)) {
    const c = flagsDe(e).curaAcerto;
    if (!c) continue;
    const qs = [].concat(c.quando ?? "acerto");
    if (!qs.includes(quando)) continue;
    const v = await rolarValor(c.formula, actor.getRollData());
    if (v > 0) {
      await noMestre(Q_DANO, { actorUuid: actor.uuid, valor: -v }, actor);
      await cartao(actor, `<p>${loc("SHV.Auto.CuraTurno", { efeito: e.name, valor: v })}</p>`);
      total += v;
    }
  }
  return total;
}

/* -------------------------------------------- */
/*  Registro                                    */
/* -------------------------------------------- */

function emFuria(actor) {
  return [...(actor?.appliedEffects ?? [])].some(e => e.statuses?.has?.("rage") || /^(rage|fúria|furia)$/i.test(e.name));
}

export function registrarAutomacao() {
  CONFIG.queries[Q_MOVER] = data => moverLocal(data);
  CONFIG.queries[Q_USOS] = async ({ actorUuid, ident, qtd }) => {
    const a = await fromUuid(actorUuid);
    return a ? ajustarUsosLocal(a, ident, qtd) : false;
  };
  CONFIG.queries[Q_DANO] = async ({ actorUuid, valor }) => {
    const a = await fromUuid(actorUuid);
    if (!a) return false;
    if (valor < 0) await a.applyDamage([{ value: -valor, type: "healing" }]);
    else await a.applyDamage(valor);
    return true;
  };
  Hooks.on("dnd5e.preUseActivity", (activity, usage) => {
    if (ligado()) magiaGratis(activity, usage);
    return antesDeUsar(activity, usage);
  });
  Hooks.on("dnd5e.postUseActivity", (activity, usage) => {
    depoisDeUsar(activity, usage).catch(err => console.error(`${MODULE_ID} | automação`, err));
    aoConjurar(activity, usage).catch(err => console.error(`${MODULE_ID} | ao conjurar`, err));
  });
  Hooks.on("dnd5e.preRollDamageV2", config => { ajustarDadosDano(config); });
  Hooks.on("updateActor", (actor, mudanca, _o, userId) => {
    const hp = foundry.utils.getProperty(mudanca, "system.attributes.hp.value");
    if (hp === 0 && actor.type === "character") aoZerarPV(actor).catch(err => console.error(`${MODULE_ID} | 0 PV`, err));
  });
  Hooks.on("shvAcerto", ({ activity, alvos, corpo, critico }) => {
    aplicarNosAlvos(activity, alvos, { critico }).catch(err => console.error(`${MODULE_ID} | acerto`, err));
    const atacante = activity?.actor;
    if (atacante && alvos.length) {
      const furia = emFuria(atacante);
      aplicarGanhos(atacante, "acerto", { furia });
      if (corpo) aplicarGanhos(atacante, "acertoCorpo", { furia });
      if (critico) aplicarGanhos(atacante, "critico", { furia });
      curarAoAcertar(atacante, "acerto");
      if (corpo) curarAoAcertar(atacante, "acertoCorpo");
    }
  });
  Hooks.on("shvFalhaResistencia", ({ activity, alvos }) => {
    aplicarNosAlvos(activity, alvos).catch(err => console.error(`${MODULE_ID} | falha`, err));
  });
  Hooks.on("shvFluxoCompleto", wf => drenarMidi(wf).catch(err => console.error(`${MODULE_ID} | drenar`, err)));
  Hooks.on("dnd5e.rollDamageV2", aoRolarDano);
  Hooks.on("renderChatMessageHTML", prepararCartao);
  Hooks.on("dnd5e.preCalculateDamage", (actor, damages, options) => { ajustarDanoRecebido(actor, damages, options); });
  Hooks.on("combatTurnChange", (combat, anterior, atual) => {
    if (!game.users.activeGM?.isSelf) return;
    const fim = combat.combatants.get(anterior?.combatantId)?.actor;
    const ini = combat.combatants.get(atual?.combatantId)?.actor;
    if (fim) aplicarPorTurno(fim, "fim");
    if (ini) aplicarPorTurno(ini, "inicio");
  });
  Hooks.on("dnd5e.rollInitiative", actor => aplicarGanhos(actor, "iniciativa", { furia: emFuria(actor) }));
  Hooks.on("updateItem", (item, mudanca, _o, userId) => {
    if (userId !== game.user.id) return;
    if (foundry.utils.hasProperty(mudanca, "system.quantity")) sincronizarQuantidade(item);
    if (foundry.utils.hasProperty(mudanca, "system.uses.spent")) sincronizarUsos(item);
  });
  Hooks.on("createItem", (item, _o, userId) => {
    if (userId === game.user.id && item.parent) {
      sincronizarQuantidade(item);
      garantirRecursos(item);
      aoReceber(item);
    }
  });
}

/** Itens com flags.<módulo>.recursoCompartilhado trazem junto o item de recurso (ex.: usos das Cinzas de Guerra). */
export async function garantirRecursos(item) {
  const r = flagsDe(item).recursoCompartilhado;
  const actor = item.parent;
  if (!r || !actor || actor.items.some(i => i.system?.identifier === r.identificador)) return false;
  const pack = game.packs.get(`${MODULE_ID}.${r.pack ?? "shv-mecanicas"}`);
  const doc = pack ? await pack.getDocument(r.id) : null;
  if (!doc) return false;
  await actor.createEmbeddedDocuments("Item", [doc.toObject()]);
  return true;
}

export const apiAutomacao = {
  empurrar, escolherEfeitos, ajustarUsos, aplicarPorTurno, aplicarGanhos, sincronizarQuantidade,
  recuperarEspaco, curarAoAcertar, aoZerarPV
};
