/**
 * Peças comuns das integrações (Argon Combat HUD, Story Flow, Spell Book, Forja de Enigmas)
 * e do modo celular: recursos soulslike do personagem, rótulos das atividades e itens de enigma.
 *
 * Tudo aqui é só leitura e barato: nenhuma função faz consulta a compêndio nem await.
 */
import { MODULE_ID, loc } from "../constantes.js";

export const ARGON = "enhancedcombathud";
export const ARGON_DND5E = "enhancedcombathud-dnd5e";
export const STORYFLOW = "storyflow-dungeons-lab";
export const SPELLBOOK = "spell-book";
export const FORJA = "enigma-forge";

export const moduloAtivo = id => !!game.modules?.get?.(id)?.active;
export const apiDe = id => (moduloAtivo(id) ? game.modules.get(id)?.api ?? null : null);

/**
 * Recursos soulslike, na ordem em que aparecem (HUD, painel do celular, Story Flow).
 * cor: usada no Argon e no celular; curto: rótulo de 3-4 letras para espaços pequenos.
 */
export const RECURSOS = [
  { id: "frasco-estus", nome: "SHV.Recurso.Estus", curto: "EST", cor: "#e8913a", frasco: true },
  { id: "frasco-lagrimas-carmesins", nome: "SHV.Recurso.Lagrimas", curto: "LÁG", cor: "#d9534f", frasco: true },
  { id: "frasco-ceruleo", nome: "SHV.Recurso.Ceruleo", curto: "CER", cor: "#4f8fd9", frasco: true },
  { id: "frasco-sangue", nome: "SHV.Recurso.Sangue", curto: "SAN", cor: "#a3242a", frasco: true },
  { id: "seda", nome: "SHV.Recurso.Seda", curto: "SEDA", cor: "#e6e0d0" },
  { id: "alma", nome: "SHV.Recurso.Alma", curto: "ALMA", cor: "#cfd8ff" },
  { id: "discernimento", nome: "SHV.Recurso.Discernimento", curto: "DISC", cor: "#7fc8c2" },
  { id: "frenesi", nome: "SHV.Recurso.Frenesi", curto: "FREN", cor: "#c04a8b" },
  { id: "esvaziamento", nome: "SHV.Recurso.Esvaziamento", curto: "ESV", cor: "#8f8f8f" },
  { id: "cinzas-de-guerra", nome: "SHV.Recurso.Cinzas", curto: "CINZ", cor: "#b59a6a" }
];
export const RECURSO_POR_ID = Object.fromEntries(RECURSOS.map(r => [r.id, r]));

/** Usos restantes/máximo de um item (dnd5e 6: value é derivado; spent é o que fica salvo). */
export function usosDe(item) {
  const u = item?.system?.uses;
  const max = Number(u?.max) || 0;
  if (!max) return null;
  const valor = Number.isFinite(Number(u.value)) ? Number(u.value) : Math.max(0, max - Number(u.spent ?? 0));
  return { valor: Math.max(0, valor), max };
}

/** Recursos soulslike que o ator tem (pelo identificador do item). */
export function recursosDoAtor(actor) {
  if (!actor?.items) return [];
  const porIdent = new Map();
  for (const item of actor.items) {
    const id = item.system?.identifier;
    if (id && RECURSO_POR_ID[id] && !porIdent.has(id)) porIdent.set(id, item);
  }
  const out = [];
  for (const def of RECURSOS) {
    const item = porIdent.get(def.id);
    const usos = item && usosDe(item);
    if (usos) out.push({ ...def, item, ...usos });
  }
  return out;
}

/** Acúmulos de status em andamento ("Sangramento 2/3"). */
export function acumulosDoAtor(actor) {
  const out = [];
  for (const e of actor?.effects ?? []) {
    const tipo = e.getFlag?.(MODULE_ID, "acumulo");
    if (tipo) out.push({ tipo, pontos: Number(e.getFlag(MODULE_ID, "pontos") ?? 0), nome: e.name, img: e.img, efeito: e });
  }
  return out;
}

/* -------------------------------------------- */
/*  Rótulos das atividades                       */
/* -------------------------------------------- */

const curtoAtr = k => {
  const a = CONFIG.DND5E?.abilities?.[k];
  return String(a?.abbreviation ? loc(a.abbreviation) : k ?? "").toUpperCase();
};

function nomeTipoDano(t) {
  if (!t) return "";
  const d = CONFIG.DND5E?.damageTypes?.[t] ?? CONFIG.DND5E?.healingTypes?.[t];
  return d?.label ? loc(d.label) : String(t);
}

/** Uma parte de dano em texto, aceitando string ou objeto ({formula, damageType, label}). */
function textoDano(d) {
  if (!d) return "";
  if (typeof d === "string") return d;
  if (typeof d !== "object") return String(d);
  const formula = d.formula ?? d.base?.formula ?? "";
  if (!formula) return typeof d.label === "string" ? d.label : "";
  const tipo = d.damageType ?? (d.types instanceof Set ? [...d.types][0] : Array.isArray(d.types) ? d.types[0] : null);
  return [formula, nomeTipoDano(tipo)].filter(Boolean).join(" ");
}

function listaDe(v) {
  if (!v) return [];
  if (Array.isArray(v)) return v;
  if (v instanceof Set) return [...v];
  return [v];
}

/**
 * Rótulos prontos de uma atividade do dnd5e 6, sem "[object Object]" nem "CD undefined":
 * labels.damage é uma lista de objetos e labels.save vem de uma string localizada com {dc}.
 * Devolve [{tipo: "acerto"|"dano"|"cura"|"cd", txt}].
 */
export function rotulosAtividade(activity) {
  if (!activity) return [];
  const L = activity.labels ?? {};
  const out = [];
  const acerto = typeof L.toHit === "string" ? L.toHit : (L.toHit != null ? String(L.toHit) : "");
  if (acerto && acerto !== "undefined") out.push({ tipo: "acerto", txt: acerto });

  const cura = activity.type === "heal";
  const partes = listaDe(L.damage ?? L.damages ?? L.healing).map(textoDano).filter(Boolean);
  if (partes.length) out.push({ tipo: cura ? "cura" : "dano", txt: partes.join(" + ") });

  const save = activity.save;
  if (save && (activity.type === "save" || save.ability?.size || (Array.isArray(save.ability) && save.ability.length))) {
    const dc = Number(save.dc?.value);
    const atrs = listaDe(save.ability).map(curtoAtr).filter(Boolean).join("/");
    if (Number.isFinite(dc) && dc > 0) out.push({ tipo: "cd", txt: `${loc("SHV.Cel.CD")} ${dc}${atrs ? ` ${atrs}` : ""}` });
    else if (atrs) out.push({ tipo: "cd", txt: `${loc("SHV.Cel.Resistencia")} ${atrs}` });
  }
  return out;
}

/** Texto de alcance/área curto ("5 pés", "Cone 15 pés"). */
export function alcanceAtividade(activity) {
  const L = activity?.labels ?? {};
  const t = [L.range, L.target].filter(v => typeof v === "string" && v && v !== "undefined");
  return t.join(" · ");
}

/* -------------------------------------------- */
/*  Forja de Enigmas                             */
/* -------------------------------------------- */

/** Id do enigma guardado num item (flag do Forja de Enigmas), ou null. */
export function enigmaDoItem(item) {
  try {
    return item?.flags?.[FORJA]?.puzzleItem?.puzzleId ?? null;
  } catch {
    return null;
  }
}

export function itensEnigma(actor) {
  return (actor?.items ?? []).filter(i => enigmaDoItem(i));
}

/** Abre o enigma de um item pelo próprio Forja de Enigmas (o Mestre valida tudo). */
export function abrirEnigmaDoItem(item) {
  const id = enigmaDoItem(item);
  const api = apiDe(FORJA) ?? globalThis.EnigmaForge ?? null;
  if (!id) return false;
  if (!api?.open) {
    ui.notifications?.warn(loc("SHV.Integra.ForjaInativa"));
    return false;
  }
  api.open(id, { source: item.uuid });
  return true;
}
