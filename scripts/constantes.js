export const MODULE_ID = "souls-hollow-verse";
export const PACKS = {
  bestiario: `${MODULE_ID}.shv-bestiario`,
  mecanicas: `${MODULE_ID}.shv-mecanicas`
};

const ST = "systems/dnd5e/icons/svg/statuses";

/** Condições novas do módulo (aparecem no HUD do token e podem ir em efeitos). */
export const CONDICOES = {
  shvExposto: {
    name: "SHV.Condicao.Exposto", img: `${ST}/marked.svg`, pseudo: true,
    description: "SHV.Condicao.ExpostoDesc"
  },
  shvRetomada: {
    name: "SHV.Condicao.Retomada", img: `${ST}/bloodied.svg`, pseudo: true,
    description: "SHV.Condicao.RetomadaDesc"
  },
  shvSemMisericordia: {
    name: "SHV.Condicao.SemMisericordia", img: `${ST}/marked.svg`, pseudo: true,
    description: "SHV.Condicao.SemMisericordiaDesc"
  }
};

/**
 * Tipos de acúmulo de status. "aliases" cobre como o database escreve o nome.
 * disparo: o que acontece quando os pontos chegam ao limite.
 */
export const ACUMULOS = {
  sangramento: {
    nome: "SHV.Acumulo.Sangramento", img: `${ST}/bleeding.svg`,
    disparo: { dano: "min(50, floor(@attributes.hp.max / 10) + 2d6)", tipo: "slashing" }
  },
  veneno: {
    nome: "SHV.Acumulo.Veneno", img: `${ST}/poisoned.svg`, imune: "poisoned",
    disparo: { efeito: { nome: "SHV.Acumulo.EfeitoVeneno", statuses: ["poisoned"], segundos: 60,
      desc: "SHV.Acumulo.EfeitoVenenoDesc" } }
  },
  toxina: {
    nome: "SHV.Acumulo.Toxina", img: `${ST}/diseased.svg`, imune: "poisoned",
    disparo: { efeito: { nome: "SHV.Acumulo.EfeitoToxina", statuses: ["poisoned"], segundos: 60,
      desc: "SHV.Acumulo.EfeitoToxinaDesc" } }
  },
  podridao: {
    nome: "SHV.Acumulo.Podridao", img: `${ST}/diseased.svg`, imune: "poisoned", aliases: ["podridao-escarlate", "escarlate"],
    disparo: { efeito: { nome: "SHV.Acumulo.EfeitoPodridao", statuses: ["poisoned"], segundos: 60,
      desc: "SHV.Acumulo.EfeitoPodridaoDesc" } }
  },
  congelamento: {
    nome: "SHV.Acumulo.Congelamento", img: "icons/svg/frozen.svg", aliases: ["gelo", "frio"],
    disparo: { dano: "2d8", tipo: "cold", efeito: { nome: "SHV.Acumulo.EfeitoCongelado", rodadas: 1,
      changes: [{ key: "system.attributes.movement.multiplier", value: "0.5", type: "multiply" }],
      desc: "SHV.Acumulo.EfeitoCongeladoDesc" } }
  },
  loucura: {
    nome: "SHV.Acumulo.Loucura", img: "icons/svg/daze.svg", aliases: ["frenesi"],
    disparo: { dano: "3d6", tipo: "psychic", efeito: { nome: "SHV.Acumulo.EfeitoLoucura", statuses: ["stunned"],
      rodadas: 1 } }
  },
  sono: {
    nome: "SHV.Acumulo.Sono", img: `${ST}/sleeping.svg`, imune: "unconscious",
    disparo: { efeito: { nome: "SHV.Acumulo.EfeitoSono", statuses: ["incapacitated", "prone"], rodadas: 1,
      desc: "SHV.Acumulo.EfeitoSonoDesc" } }
  },
  morte: {
    nome: "SHV.Acumulo.Morte", img: `${ST}/dead-outline.svg`, aliases: ["maldicao-de-morte"],
    disparo: { teste: { atr: "con", cd: 18 } }
  },
  maldicao: {
    nome: "SHV.Acumulo.Maldicao", img: `${ST}/cursed.svg`, imune: "petrified", aliases: ["petrificacao"],
    disparo: { efeito: { nome: "SHV.Acumulo.EfeitoMaldicao", statuses: ["petrified"],
      desc: "SHV.Acumulo.EfeitoMaldicaoDesc" } }
  }
};

export function tipoAcumulo(tipo) {
  if (!tipo) return null;
  const t = String(tipo).toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").trim();
  if (ACUMULOS[t]) return t;
  for (const [k, v] of Object.entries(ACUMULOS)) {
    if (v.aliases?.includes(t)) return k;
  }
  const base = t.split(/[-\s]/)[0];
  return ACUMULOS[base] ? base : null;
}

/** "sangramento:1" | {tipo, valor} | {remover} -> {tipo, valor} | {remover} | null */
export function lerAcumulo(raw) {
  if (!raw) return null;
  if (typeof raw === "string") {
    const [t, v] = raw.split(":");
    const tipo = tipoAcumulo(t);
    return tipo ? { tipo, valor: Number(v) || 1 } : null;
  }
  if (typeof raw === "object") {
    if (raw.remover) return { remover: Number(raw.remover) || 1 };
    const tipo = tipoAcumulo(raw.tipo);
    return tipo ? { tipo, valor: Number(raw.valor) || 1 } : null;
  }
  return null;
}

export function setting(key) {
  try {
    return game.settings.get(MODULE_ID, key);
  } catch {
    return undefined;
  }
}

export function loc(key, data) {
  return data ? game.i18n.format(key, data) : game.i18n.localize(key);
}
