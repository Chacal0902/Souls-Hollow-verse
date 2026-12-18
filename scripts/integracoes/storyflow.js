/**
 * Integração com o Story Flow (Dungeons Lab): nós próprios do Souls-Hollow-verse no editor de fluxos,
 * e a ponte de volta (uma fase de chefe pode começar um fluxo).
 *
 * Nós (categoria "Souls-Hollow-verse" no catálogo, grupos actor/flow/prop):
 *   shv.acumulo   acumula ou remove pontos de um acúmulo de status
 *   shv.recurso   ganha, gasta ou enche um recurso (Estus, Seda, ALMA...); saídas sucesso/falha
 *   shv.condicao  confere recurso, acúmulo, % de PV ou fase de chefe; saídas verdadeiro/falso
 *   shv.fase      próxima fase, fase N, desfazer ou reiniciar as fases de um chefe
 *   shv.enigma    mostra um enigma da Forja de Enigmas e (opcional) espera alguém resolver
 *
 * O Story Flow cria a API no "ready" dele; como a ordem dos módulos varia, o registro tenta de novo
 * algumas vezes. Os comportamentos rodam no cliente do Mestre que executa o fluxo.
 */
import { ACUMULOS, MODULE_ID, loc } from "../constantes.js";
import { acumular, removerAcumulo } from "../acumulos.js";
import { ajustarUsos } from "../automacao.js";
import { dadosFases, desfazerFase, estadoFases, iniciarFase, reiniciarFases } from "../fases.js";
import { FORJA, RECURSOS, STORYFLOW, acumulosDoAtor, apiDe, moduloAtivo, recursosDoAtor } from "./comum.js";

export const storyflowAtivo = () => moduloAtivo(STORYFLOW);

const ALVOS = ["trigger", "selected", "all"];
const TIPOS_ACUMULO = Object.keys(ACUMULOS);
const IDS_RECURSO = RECURSOS.map(r => r.id);

/* -------------------------------------------- */
/*  Quem é afetado                              */
/* -------------------------------------------- */

/** Atores do nó: quem disparou o fluxo, os tokens escolhidos no início ou todos os personagens dos jogadores. */
export function atoresDoFluxo(alvo, ctx = {}, nome = "") {
  const out = new Set();
  if (nome) {
    const n = String(nome).trim();
    const a = n.includes(".") ? fromUuidSync?.(n) : game.actors?.getName?.(n);
    if (a?.documentName === "Actor") out.add(a);
    else if (a?.actor) out.add(a.actor);
    if (out.size) return [...out];
  }
  if (alvo === "all") {
    for (const u of game.users ?? []) if (!u.isGM && u.character) out.add(u.character);
  } else if (alvo === "selected") {
    for (const id of ctx.targetTokenIds ?? []) {
      const t = canvas?.tokens?.get?.(id) ?? canvas?.scene?.tokens?.get?.(id);
      const a = t?.actor;
      if (a) out.add(a);
    }
    if (!out.size) for (const t of canvas?.tokens?.controlled ?? []) if (t.actor) out.add(t.actor);
  } else {
    const a = ctx.actorId ? game.actors?.get?.(ctx.actorId) : null;
    if (a) out.add(a);
    else {
      const u = game.users?.get?.(ctx.triggerUserId);
      if (u?.character) out.add(u.character);
    }
  }
  return [...out];
}

const dadosNo = (node, padrao) => ({ ...padrao, ...(node?.data ?? {}) });

async function rolar(formula, actor) {
  const f = String(formula ?? "1").trim() || "1";
  if (/^-?\d+$/.test(f)) return Number(f);
  const r = await new Roll(f, actor?.getRollData?.() ?? {}).evaluate();
  return Number(r.total) || 0;
}

function comparar(a, op, b) {
  if (op === "<=") return a <= b;
  if (op === "=") return a === b;
  return a >= b;
}

/* -------------------------------------------- */
/*  Comportamentos                              */
/* -------------------------------------------- */

export const COMPORTAMENTOS = {
  async acumulo(node, ctx) {
    const d = dadosNo(node, { shvModo: "acumular", shvTipo: "sangramento", shvPontos: 1, target: "trigger", shvAtor: "" });
    for (const a of atoresDoFluxo(d.target, ctx, d.shvAtor)) {
      if (d.shvModo === "remover") await removerAcumulo(a, Number(d.shvPontos) || 1);
      else await acumular(a, d.shvTipo, Number(d.shvPontos) || 1);
    }
    return { advance: "out" };
  },

  async recurso(node, ctx) {
    const d = dadosNo(node, { shvRecurso: "frasco-estus", shvModo: "ganhar", formula: "1", target: "trigger", shvAtor: "" });
    const atores = atoresDoFluxo(d.target, ctx, d.shvAtor);
    let ok = atores.length > 0;
    for (const a of atores) {
      const r = recursosDoAtor(a).find(x => x.id === d.shvRecurso);
      if (!r) { ok = false; continue; }
      if (d.shvModo === "encher") {
        await ajustarUsos(a, d.shvRecurso, r.max);
        continue;
      }
      const n = Math.max(0, await rolar(d.formula, a));
      if (d.shvModo === "gastar") {
        if (r.valor < n) { ok = false; continue; }
        await ajustarUsos(a, d.shvRecurso, -n);
      } else await ajustarUsos(a, d.shvRecurso, n);
    }
    return { advance: ok ? "success" : "failure" };
  },

  async condicao(node, ctx) {
    const d = dadosNo(node, { shvChecar: "recurso", shvRecurso: "frasco-estus", shvTipo: "sangramento",
      shvComparar: ">=", shvValor: 1, target: "trigger", shvAtor: "" });
    const atores = atoresDoFluxo(d.target, ctx, d.shvAtor);
    const valor = Number(d.shvValor) || 0;
    const medir = a => {
      switch (d.shvChecar) {
        case "acumulo": return acumulosDoAtor(a).find(x => x.tipo === d.shvTipo)?.pontos ?? 0;
        case "pv": {
          const hp = a.system?.attributes?.hp;
          return hp?.max ? Math.round((hp.value ?? 0) * 100 / hp.max) : 0;
        }
        case "fase": return estadoFases(a).atual;
        default: return recursosDoAtor(a).find(x => x.id === d.shvRecurso)?.valor ?? 0;
      }
    };
    const ok = atores.length > 0 && atores.every(a => comparar(medir(a), d.shvComparar, valor));
    return { advance: ok ? "true" : "false" };
  },

  async fase(node, ctx) {
    const d = dadosNo(node, { shvAcao: "proxima", shvFase: 1, target: "selected", shvAtor: "" });
    for (const a of atoresDoFluxo(d.target, ctx, d.shvAtor)) {
      if (!dadosFases(a).lista.length) continue;
      if (d.shvAcao === "desfazer") await desfazerFase(a);
      else if (d.shvAcao === "reiniciar") await reiniciarFases(a);
      else if (d.shvAcao === "iniciar") await iniciarFase(a, Math.max(0, (Number(d.shvFase) || 1) - 1));
      else await iniciarFase(a);
    }
    return { advance: "out" };
  },

  async enigma(node, ctx) {
    const d = dadosNo(node, { shvEnigma: "", shvAcao: "aguardar", shvTempo: 0, shvQuem: "todos" });
    const api = apiDe(FORJA);
    const id = String(d.shvEnigma ?? "").trim();
    if (!api || !id) {
      console.warn(`${MODULE_ID} | Story Flow: ${api ? "nó de enigma sem id" : "Forja de Enigmas inativa"}`);
      return { advance: "failure" };
    }
    if (enigmaResolvido(id)) return { advance: "success" };
    const quem = d.shvQuem === "gatilho" && ctx.triggerUserId && !game.users?.get(ctx.triggerUserId)?.isGM ? [ctx.triggerUserId] : null;
    try {
      await api.show(id, quem);
    } catch (err) {
      console.warn(`${MODULE_ID} | Story Flow: não deu para mostrar o enigma ${id}`, err);
      return { advance: "failure" };
    }
    if (d.shvAcao !== "aguardar") return { advance: "success" };
    const r = await esperarEnigma(id, (Number(d.shvTempo) || 0) * 60000);
    return { advance: r ? "success" : "failure" };
  }
};

/* -------------------------------------------- */
/*  Enigmas: estado lido do cofre da Forja      */
/* -------------------------------------------- */

function sessoesForja() {
  const cofre = game.journal?.find?.(j => j.getFlag?.(FORJA, "vault") === true);
  const raw = cofre?.getFlag?.(FORJA, "sessions") ?? "{}";
  try {
    const s = typeof raw === "string" ? JSON.parse(raw) : raw;
    return s && typeof s === "object" ? s : {};
  } catch {
    return {};
  }
}

/** true = resolvido; false = bloqueado (sem tentativas); null = em andamento. */
export function estadoEnigma(id, sessoes = sessoesForja()) {
  let bloqueado = false;
  for (const [k, s] of Object.entries(sessoes)) {
    if (!k.startsWith(`${id}:`) || !s) continue;
    if (s.solved) return true;
    if (s.lockedOut) bloqueado = true;
  }
  return bloqueado ? false : null;
}

export const enigmaResolvido = id => estadoEnigma(id) === true;

/** Espera o enigma ser resolvido (true) ou bloqueado/tempo esgotado (false). */
export function esperarEnigma(id, ms = 0) {
  return new Promise(resolve => {
    let timer = null;
    const fim = v => {
      Hooks.off("updateJournalEntry", hook);
      if (timer) clearTimeout(timer);
      resolve(v);
    };
    const hook = Hooks.on("updateJournalEntry", (j, mud) => {
      if (!foundry.utils.hasProperty(mud ?? {}, `flags.${FORJA}.sessions`)) return;
      const e = estadoEnigma(id);
      if (e !== null) fim(e);
    });
    if (ms > 0) timer = setTimeout(() => fim(false), ms);
  });
}

/* -------------------------------------------- */
/*  Definições dos nós                          */
/* -------------------------------------------- */

const alvo = (initial = "trigger") => ({ kind: "string", initial, choices: ALVOS });
const ator = { kind: "string", initial: "" };

export function definicoesNos() {
  const base = { apiVersion: 1, category: "action" };
  return [
    { ...base, type: "shv.acumulo",
      pins: { in: ["in"], out: ["out"] },
      catalog: { group: "actor", icon: "fa-droplet", keywords: ["souls", "acumulo", "sangramento", "veneno", "buildup", "status"] },
      payload: {
        shvModo: { kind: "string", initial: "acumular", choices: ["acumular", "remover"] },
        shvTipo: { kind: "string", initial: "sangramento", choices: TIPOS_ACUMULO, showIf: { field: "shvModo", eq: "acumular" } },
        shvPontos: { kind: "number", initial: 1, min: 1, max: 10, integer: true },
        target: alvo(), shvAtor: ator
      },
      behavior: { enter: (n, c) => COMPORTAMENTOS.acumulo(n, c) } },

    { ...base, type: "shv.recurso",
      pins: { in: ["in"], out: ["success", "failure"] },
      catalog: { group: "actor", icon: "fa-flask", keywords: ["souls", "estus", "seda", "alma", "frasco", "recurso", "resource"] },
      payload: {
        shvRecurso: { kind: "string", initial: "frasco-estus", choices: IDS_RECURSO },
        shvModo: { kind: "string", initial: "ganhar", choices: ["ganhar", "gastar", "encher"] },
        formula: { kind: "string", initial: "1", showIf: { field: "shvModo", in: ["ganhar", "gastar"] } },
        target: alvo(), shvAtor: ator
      },
      behavior: { enter: (n, c) => COMPORTAMENTOS.recurso(n, c) } },

    { ...base, type: "shv.condicao",
      pins: { in: ["in"], out: ["true", "false"] },
      catalog: { group: "flow", icon: "fa-scale-balanced", keywords: ["souls", "condicao", "se", "if", "recurso", "acumulo", "fase"] },
      payload: {
        shvChecar: { kind: "string", initial: "recurso", choices: ["recurso", "acumulo", "pv", "fase"] },
        shvRecurso: { kind: "string", initial: "frasco-estus", choices: IDS_RECURSO, showIf: { field: "shvChecar", eq: "recurso" } },
        shvTipo: { kind: "string", initial: "sangramento", choices: TIPOS_ACUMULO, showIf: { field: "shvChecar", eq: "acumulo" } },
        shvComparar: { kind: "string", initial: ">=", choices: [">=", "<=", "="] },
        shvValor: { kind: "number", initial: 1, integer: true },
        target: alvo(), shvAtor: ator
      },
      behavior: { enter: (n, c) => COMPORTAMENTOS.condicao(n, c) } },

    { ...base, type: "shv.fase",
      pins: { in: ["in"], out: ["out"] },
      catalog: { group: "actor", icon: "fa-skull", keywords: ["souls", "chefe", "boss", "fase", "phase"] },
      payload: {
        shvAcao: { kind: "string", initial: "proxima", choices: ["proxima", "iniciar", "desfazer", "reiniciar"] },
        shvFase: { kind: "number", initial: 1, min: 1, max: 20, integer: true, showIf: { field: "shvAcao", eq: "iniciar" } },
        target: alvo("selected"), shvAtor: ator
      },
      behavior: { enter: (n, c) => COMPORTAMENTOS.fase(n, c) } },

    { ...base, type: "shv.enigma",
      pins: { in: ["in"], out: ["success", "failure"] },
      catalog: { group: "prop", icon: "fa-puzzle-piece", keywords: ["enigma", "puzzle", "forja", "enigma-forge"] },
      payload: {
        shvEnigma: { kind: "string", initial: "" },
        shvAcao: { kind: "string", initial: "aguardar", choices: ["mostrar", "aguardar"] },
        shvTempo: { kind: "number", initial: 0, min: 0, max: 600, integer: true, showIf: { field: "shvAcao", eq: "aguardar" } },
        shvQuem: { kind: "string", initial: "todos", choices: ["todos", "gatilho"] }
      },
      behavior: { enter: (n, c) => COMPORTAMENTOS.enigma(n, c) } }
  ];
}

/** Serviço para outros pacotes do Story Flow: getService("souls-hollow-verse"). */
function servico() {
  return {
    acumular, removerAcumulo, recursos: recursosDoAtor, acumulos: acumulosDoAtor,
    iniciarFase, estadoEnigma, esperarEnigma
  };
}

let registrados = false;

export function registrarNos(api = apiDe(STORYFLOW)) {
  if (registrados || !api?.registerNode) return false;
  if (Number(api.apiVersion ?? 1) < 1) return false;
  let n = 0;
  for (const def of definicoesNos()) if (api.registerNode(def)) n++;
  try {
    api.registerService?.(MODULE_ID, servico());
  } catch (err) {
    console.warn(`${MODULE_ID} | Story Flow: serviço`, err);
  }
  registrados = true;
  console.log(`${MODULE_ID} | Story Flow: ${n} nós registrados`);
  return n;
}

/** Começa o fluxo ligado a uma fase de chefe (campo "fluxo" da fase: UUID de uma página do Story Flow). */
async function aoIniciarFase(actor, fase) {
  const uuid = String(fase?.fluxo ?? "").trim();
  if (!uuid || !game.user?.isActiveGM) return;
  const api = apiDe(STORYFLOW);
  if (!api?.startFlow) return;
  try {
    await api.startFlow(uuid, { actorId: actor?.id, targetTokenIds: actor?.getActiveTokens?.().map(t => t.id) ?? [] });
  } catch (err) {
    console.warn(`${MODULE_ID} | Story Flow: não deu para começar o fluxo da fase`, err);
  }
}

export function registrarStoryFlow() {
  if (!storyflowAtivo()) return false;
  Hooks.once("ready", () => {
    let tentativas = 0;
    const tentar = () => {
      if (registrarNos() !== false || ++tentativas > 20) return;
      setTimeout(tentar, 250);
    };
    tentar();
  });
  Hooks.on("shv.faseIniciada", aoIniciarFase);
  return true;
}

export const apiStoryFlow = { ativo: storyflowAtivo, registrarNos, estadoEnigma, esperarEnigma, atoresDoFluxo };
