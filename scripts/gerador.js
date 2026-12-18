/**
 * Gerador de NPC/criatura.
 *
 * Dois caminhos:
 *  - a partir de uma base (criatura do bestiário do módulo ou do SRD 5.2), reescalada para o ND pedido;
 *  - do zero, montada pelo papel de combate e pela tabela de estatísticas por ND.
 * Depois aplica um molde temático do database (Podridão Escarlate, Abismo, Fera Sanguínea, Vazio...)
 * e, se pedido, o pacote de chefe (ações e resistências lendárias).
 */
import { MODULE_ID, PACKS, loc } from "./constantes.js";
import { MOLDES, NDS, PAPEIS, estatisticas, nomeAleatorio, rotuloND } from "./gerador-dados.js";

const rid = () => foundry.utils.randomID();
const media = d => (d + 1) / 2;
const UNIVERSO_DE_ID = { er: "elden-ring", ds: "dark-souls", bb: "bloodborne", hk: "hollow-knight", cm: "comum" };

/* -------------------------------------------- */
/*  Peças de itens                              */
/* -------------------------------------------- */

function parteDano(n, d, bonus, tipo) {
  return { number: n, denomination: d, bonus: bonus ? String(bonus) : "", types: tipo ? [tipo] : [],
    custom: { enabled: false, formula: "" }, scaling: { number: 1 } };
}

function dadosPara(alvo, dado, bonus = 0) {
  return Math.max(1, Math.round((alvo - bonus) / media(dado)));
}

function feat(nome, desc, { img = "icons/svg/book.svg", activities = {}, uses = null, trait = false, effects = [] } = {}) {
  return {
    name: nome, type: "feat", img, effects,
    system: {
      description: { value: `<p>${desc}</p>` }, type: { value: "monster", subtype: "" },
      properties: trait ? ["trait"] : [], activities, ...(uses ? { uses } : {})
    }
  };
}

function atividade(tipo, extra = {}) {
  const _id = rid();
  return { _id, type: tipo, activation: { type: "action", value: null }, ...extra };
}

function recarga(n) {
  return { max: "1", spent: 0, recovery: [{ period: "recharge", formula: String(n), type: "recoverAll" }] };
}

function ataqueNatural({ nome, img, bonus, partes, alcance = 5, distancia = 0, magia = false, acumulo = null }) {
  const act = atividade("attack", {
    attack: { bonus: String(bonus), flat: true,
      type: magia ? { value: distancia ? "ranged" : "melee", classification: "spell" }
        : distancia ? { value: "ranged", classification: "weapon" } : { value: "", classification: "" } },
    damage: { includeBase: false, parts: partes }
  });
  if (acumulo) act.flags = { [MODULE_ID]: { acumulo } };
  if (magia) {
    return feat(nome, loc("SHV.Gerador.AtaqueMagicoDesc", { alcance: distancia || alcance }),
      { img, activities: { [act._id]: { ...act, range: { units: "ft", value: String(distancia || alcance), override: true } } } });
  }
  return {
    name: nome, type: "weapon", img,
    system: {
      type: { value: "natural", baseItem: "" }, equipped: true, proficient: null,
      range: distancia ? { value: distancia, long: distancia * 4, units: "ft" } : { reach: alcance > 5 ? alcance : null, units: "ft" },
      damage: { base: { number: null, denomination: 0, types: [] } },
      activities: { [act._id]: act }
    }
  };
}

/* -------------------------------------------- */
/*  Criar do zero                               */
/* -------------------------------------------- */

const IMG_PAPEL = {
  bruto: "icons/skills/melee/unarmed-punch-fist-white.webp",
  soldado: "icons/skills/melee/weapons-crossed-swords-white-blue.webp",
  agil: "icons/skills/melee/blade-tip-smoke-green.webp",
  atirador: "icons/containers/ammunition/arrows-quiver-black.webp",
  conjurador: "icons/magic/light/projectile-bolts-salvo-white.webp",
  chefe: "icons/skills/melee/sword-winged-holy-orange.webp"
};

const ESPECIAL_PAPEL = {
  bruto: { nome: "Pancada no Chão", area: { type: "radius", size: "10" }, atr: "dex", tipo: "bludgeoning", status: "prone" },
  soldado: { nome: "Investida", area: { type: "line", size: "30", width: "5" }, atr: "dex", tipo: "piercing" },
  agil: { nome: "Corte em Arco", area: { type: "cone", size: "15" }, atr: "dex", tipo: "slashing" },
  atirador: { nome: "Rajada", area: { type: "line", size: "60", width: "5" }, atr: "dex", tipo: "piercing" },
  conjurador: { nome: "Explosão Arcana", area: { type: "sphere", size: "20" }, atr: "dex", tipo: "force", alcance: 120 },
  chefe: { nome: "Golpe Devastador", area: { type: "radius", size: "15" }, atr: "str", tipo: "force", status: "prone" }
};

export function construirDoZero(op) {
  const s = estatisticas(op.nd);
  const papel = PAPEIS[op.papel] ?? PAPEIS.soldado;
  const modPrincipal = Math.max(1, s.ataque - s.prof);
  const abilities = {};
  for (const [k, off] of Object.entries(papel.atributos)) {
    const mod = k === papel.principal ? modPrincipal : Math.min(modPrincipal, off + Math.floor(op.nd / 6));
    abilities[k] = { value: Math.max(1, Math.min(30, 10 + 2 * mod)) };
  }
  const con = Math.floor((abilities.con.value - 10) / 2);
  const tamanho = op.tamanho || "med";
  const dadoPV = { tiny: 4, sm: 6, med: 8, lg: 10, huge: 12, grg: 20 }[tamanho] ?? 8;
  const pvAlvo = Math.round(s.pv * papel.pv);
  const nDV = Math.max(1, Math.round(pvAlvo / (media(dadoPV) + con)));
  const pv = Math.max(1, Math.floor(nDV * media(dadoPV)) + nDV * con);

  const nAtaques = op.nd < 2 ? 1 : op.nd < 8 ? 2 : op.nd < 17 ? 3 : 4;
  const temEspecial = op.nd >= 1;
  const porAtaque = s.dpr / nAtaques;
  const nDados = dadosPara(porAtaque, papel.dado, modPrincipal);
  const tipoArma = { bruto: "bludgeoning", soldado: "slashing", agil: "piercing", atirador: "piercing", conjurador: "force", chefe: "slashing" }[op.papel] ?? "slashing";
  const nomeArma = { bruto: "Pancada", soldado: "Lâmina", agil: "Estocada", atirador: "Disparo", conjurador: "Raio Arcano", chefe: "Golpe" }[op.papel] ?? "Ataque";

  const items = [];
  if (nAtaques > 1) {
    items.push(feat(loc("SHV.Gerador.Multiataque"), loc("SHV.Gerador.MultiataqueDesc", { n: nAtaques, arma: nomeArma }),
      { img: "icons/skills/melee/weapons-crossed-swords-yellow.webp", activities: { [rid()]: atividade("utility") } }));
  }
  items.push(ataqueNatural({
    nome: nomeArma, img: IMG_PAPEL[op.papel] ?? IMG_PAPEL.soldado, bonus: s.ataque,
    partes: [parteDano(nDados, papel.dado, modPrincipal, tipoArma)],
    alcance: papel.alcance <= 15 ? papel.alcance : 5, distancia: papel.alcance > 15 ? papel.alcance : 0,
    magia: papel.ataque === "spell"
  }));
  if (temEspecial) {
    const esp = ESPECIAL_PAPEL[op.papel] ?? ESPECIAL_PAPEL.soldado;
    items.push(acaoDeArea(esp, s, s.dpr * 0.55, 5));
  }
  return {
    name: op.nome || loc("SHV.Gerador.SemNome"), type: "npc", img: op.img || "icons/svg/mystery-man.svg",
    system: {
      abilities,
      attributes: {
        hp: { value: pv, max: pv, formula: `${nDV}d${dadoPV} + ${nDV * con}` },
        ac: { calc: "natural", flat: Math.max(10, s.ca + papel.ca) },
        movement: { speeds: { walk: "30" } }
      },
      details: { cr: s.nd, type: { value: op.tipo || "humanoid" }, alignment: "" },
      traits: { size: tamanho }
    },
    items,
    prototypeToken: { name: op.nome || loc("SHV.Gerador.SemNome"), width: tamanhoToken(tamanho), height: tamanhoToken(tamanho),
      disposition: -1, actorLink: false }
  };
}

function tamanhoToken(t) {
  return { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 }[t] ?? 1;
}

function acaoDeArea(esp, s, danoAlvo, rec) {
  const dado = 8;
  const n = Math.max(1, Math.round(danoAlvo / media(dado)));
  const effects = [];
  const extra = {
    save: { ability: [esp.atr ?? "dex"], dc: { calculation: "", formula: String(s.cd) } },
    damage: { onSave: "half", parts: esp.tipo ? [parteDano(n, dado, 0, esp.tipo)] : [] },
    range: esp.alcance ? { units: "ft", value: String(esp.alcance) } : { units: "self" },
    target: { template: { ...esp.area, count: "1", units: "ft" }, affects: { type: "creature" } }
  };
  const act = atividade("save", extra);
  if (esp.status) {
    const eid = rid();
    effects.push({ _id: eid, name: CONFIG.statusEffects?.find?.(x => x.id === esp.status)?.name ?? esp.status,
      img: `systems/dnd5e/icons/svg/statuses/${esp.status}.svg`, statuses: [esp.status], transfer: false });
    act.effects = [{ _id: eid, onSave: false }];
  }
  if (esp.acumulo) act.flags = { [MODULE_ID]: { acumulo: esp.acumulo } };
  act.consumption = { targets: [{ type: "itemUses", value: "1", target: "" }] };
  const desc = esp.desc ?? loc("SHV.Gerador.EspecialDesc", { cd: s.cd, atr: CONFIG.DND5E.abilities[esp.atr ?? "dex"]?.label ?? esp.atr });
  return feat(`${esp.nome} (${loc("SHV.Gerador.Recarga")} ${rec}-6)`, desc,
    { img: "icons/magic/light/explosion-star-glow-yellow.webp", activities: { [act._id]: act }, uses: recarga(rec), effects });
}

/* -------------------------------------------- */
/*  Reescalar uma base                          */
/* -------------------------------------------- */

export function reescalar(data, ndDe, ndPara) {
  const a = estatisticas(ndDe);
  const b = estatisticas(ndPara);
  const sys = data.system;
  const razaoPV = b.pv / Math.max(1, a.pv);
  const razaoDano = b.dpr / Math.max(1, a.dpr);
  const dAtaque = b.ataque - a.ataque;
  const dProf = b.prof - a.prof;
  const dCD = b.cd - a.cd;
  const hp = sys.attributes.hp;
  hp.max = Math.max(1, Math.round((hp.max ?? hp.value) * razaoPV));
  hp.value = hp.max;
  hp.formula = "";
  if (sys.attributes.ac?.flat != null) sys.attributes.ac.flat = Math.max(8, sys.attributes.ac.flat + (b.ca - a.ca));
  sys.details.cr = b.nd;
  const escalarPartes = partes => (partes ?? []).forEach(p => {
    if (p.number) p.number = Math.max(1, Math.round(p.number * razaoDano));
  });
  for (const it of data.items ?? []) {
    const base = it.system?.damage?.base;
    if (base?.number) base.number = Math.max(1, Math.round(base.number * razaoDano));
    for (const act of Object.values(it.system?.activities ?? {})) {
      if (act.attack) {
        if (act.attack.flat) act.attack.bonus = String((Number(act.attack.bonus) || 0) + dAtaque);
        else if (dAtaque - dProf) act.attack.bonus = `${act.attack.bonus || ""} ${dAtaque - dProf >= 0 ? "+" : "-"} ${Math.abs(dAtaque - dProf)}`.trim();
      }
      if (act.save?.dc && !act.save.dc.calculation && /^\d+$/.test(String(act.save.dc.formula))) {
        act.save.dc.formula = String(Number(act.save.dc.formula) + dCD);
      }
      escalarPartes(act.damage?.parts);
      if (act.healing?.number) act.healing.number = Math.max(1, Math.round(act.healing.number * razaoDano));
    }
  }
  return data;
}

/* -------------------------------------------- */
/*  Moldes e chefe                              */
/* -------------------------------------------- */

const juntar = (lista, novos) => Array.from(new Set([...(lista ?? []), ...(novos ?? [])]));

export function aplicarMolde(data, moldeId) {
  const m = MOLDES[moldeId];
  if (!m || moldeId === "nenhum") return data;
  const sys = data.system;
  const s = estatisticas(sys.details?.cr ?? 1);
  if (m.tipo) sys.details.type = { ...(sys.details.type ?? {}), value: m.tipo };
  sys.traits ??= {};
  for (const k of ["dr", "di", "dv", "ci"]) {
    if (!m[k]) continue;
    sys.traits[k] ??= {};
    sys.traits[k].value = juntar(sys.traits[k].value, m[k]);
  }
  if (m.ca) sys.attributes.ac.flat = (sys.attributes.ac.flat ?? 10) + m.ca;
  if (m.pv) {
    sys.attributes.hp.max = Math.round(sys.attributes.hp.max * m.pv);
    sys.attributes.hp.value = sys.attributes.hp.max;
    sys.attributes.hp.formula = "";
  }
  const nExtra = Math.max(1, Math.round((sys.details.cr ?? 1) / 4));
  for (const it of data.items ?? []) {
    for (const act of Object.values(it.system?.activities ?? {})) {
      if (act.type !== "attack") continue;
      if (m.danoExtra) {
        act.damage ??= { parts: [] };
        act.damage.parts = [...(act.damage.parts ?? []), parteDano(nExtra, 6, 0, m.danoExtra)];
      }
      if (m.acumulo) {
        act.flags ??= {};
        act.flags[MODULE_ID] = { ...(act.flags[MODULE_ID] ?? {}), acumulo: m.acumulo };
      }
    }
  }
  for (const t of m.tracos ?? []) {
    data.items.push(feat(t.nome, t.desc.replace("(CD do molde)", `CD ${s.cd}`), { trait: true, img: "icons/svg/aura.svg" }));
  }
  if (m.multiataqueExtra) {
    const multi = data.items.find(i => /ataques múltiplos|multiattack/i.test(i.name));
    if (multi) multi.system.description.value += `<p>${loc("SHV.Gerador.MultiataqueExtra")}</p>`;
  }
  if (m.acao) {
    const ac = m.acao;
    if (ac.tipo === "save") {
      data.items.push(acaoDeArea({ nome: ac.nome, area: ac.area, atr: ac.atr, tipo: ac.dano, status: ac.status,
        desc: ac.desc, acumulo: m.acumulo }, s, s.dpr * 0.5, ac.recarga ?? 5));
    } else if (ac.tipo === "attack") {
      const item = ataqueNatural({ nome: ac.nome, img: "icons/containers/ammunition/arrows-quiver-black.webp", bonus: s.ataque,
        partes: [parteDano(dadosPara(s.dpr / 2, 8), 8, 0, ac.dano)], distancia: ac.alcance ?? 30 });
      const act = Object.values(item.system.activities)[0];
      act.activation = { type: ac.ativacao ?? "action", value: null };
      if (ac.exposto) {
        const eid = rid();
        item.effects = [{ _id: eid, name: loc("SHV.Condicao.Exposto"), img: "systems/dnd5e/icons/svg/statuses/marked.svg",
          statuses: ["shvExposto"], transfer: false, duration: { value: 1, units: "rounds" } }];
        act.effects = [{ _id: eid }];
      }
      item.system.description = { value: `<p>${ac.desc}</p>` };
      data.items.push(item);
    }
  }
  data.flags ??= {};
  data.flags[MODULE_ID] = { ...(data.flags[MODULE_ID] ?? {}), molde: moldeId };
  return data;
}

export function aplicarChefe(data) {
  const sys = data.system;
  const nd = sys.details?.cr ?? 1;
  sys.resources ??= {};
  sys.resources.legact = { max: 3, spent: 0 };
  sys.resources.legres = { max: nd >= 15 ? 3 : nd >= 8 ? 2 : 1, spent: 0 };
  const legres = atividade("utility", {
    activation: { type: "special", condition: loc("SHV.Gerador.LendariaCondicao") },
    consumption: { targets: [{ type: "attribute", value: "1", target: "resources.legres.value" }] }
  });
  const legact = (custo, extra = {}) => atividade(extra.tipo ?? "utility", {
    activation: { type: "legendary", value: custo },
    consumption: { targets: [{ type: "attribute", value: String(custo), target: "resources.legact.value" }] }, ...extra.dados
  });
  const items = data.items;
  if (!items.some(i => /resistência lendária|legendary resistance/i.test(i.name))) {
    const a = legres;
    items.push(feat(`${loc("SHV.Gerador.ResistenciaLendaria")} (${sys.resources.legres.max}/${loc("SHV.Gerador.Dia")})`,
      loc("SHV.Gerador.ResistenciaLendariaDesc"), { img: "icons/magic/defensive/barrier-shield-dome-deflect-teal.webp", activities: { [a._id]: a }, trait: true }));
  }
  const ataque = legact(1);
  const mover = legact(1);
  const s = estatisticas(nd);
  const pesado = legact(2, { tipo: "save", dados: {
    save: { ability: ["dex"], dc: { calculation: "", formula: String(s.cd) } },
    damage: { onSave: "half", parts: [parteDano(Math.max(1, Math.round(s.dpr * 0.25 / 4.5)), 8, 0, "force")] },
    range: { units: "self" }, target: { template: { type: "radius", size: "10", count: "1", units: "ft" } }
  } });
  items.push(feat(loc("SHV.Gerador.LendAtaque"), loc("SHV.Gerador.LendAtaqueDesc"), { activities: { [ataque._id]: ataque },
    img: "icons/skills/melee/weapons-crossed-swords-yellow.webp" }));
  items.push(feat(loc("SHV.Gerador.LendMover"), loc("SHV.Gerador.LendMoverDesc"), { activities: { [mover._id]: mover },
    img: "icons/magic/movement/trail-streak-zigzag-yellow.webp" }));
  items.push(feat(loc("SHV.Gerador.LendPesado"), loc("SHV.Gerador.LendPesadoDesc", { cd: s.cd }),
    { activities: { [pesado._id]: pesado }, img: "icons/magic/light/explosion-star-glow-yellow.webp" }));
  return data;
}

/* -------------------------------------------- */
/*  Montagem final                              */
/* -------------------------------------------- */

export async function gerar(op) {
  let data;
  if (op.base) {
    const base = await fromUuid(op.base);
    if (!base) throw new Error(`Base não encontrada: ${op.base}`);
    data = base.toObject();
    delete data._id;
    delete data.folder;
    delete data._stats;
    data.items = (data.items ?? []).map(i => ({ ...i, _id: undefined }));
    const ndBase = data.system.details?.cr ?? op.nd;
    if (op.nd != null && ndBase != null && op.nd !== ndBase) reescalar(data, ndBase, op.nd);
    if (op.nome) data.name = op.nome;
    if (op.tamanho) data.system.traits.size = op.tamanho;
    if (op.tipo) data.system.details.type.value = op.tipo;
    data.prototypeToken = { ...(data.prototypeToken ?? {}), name: data.name };
    if (op.tamanho) Object.assign(data.prototypeToken, { width: tamanhoToken(op.tamanho), height: tamanhoToken(op.tamanho) });
    data.flags = { ...(data.flags ?? {}), [MODULE_ID]: { base: op.base } };
  } else {
    data = construirDoZero(op);
  }
  aplicarMolde(data, op.molde);
  if (op.chefe || op.papel === "chefe" || MOLDES[op.molde]?.chefe) aplicarChefe(data);
  data.flags[MODULE_ID] = { ...(data.flags[MODULE_ID] ?? {}), gerado: true, opcoes: { ...op } };
  const nota = [
    op.base ? loc("SHV.Gerador.NotaBase", { base: op.baseNome ?? "" }) : loc("SHV.Gerador.NotaZero", { papel: loc(PAPEIS[op.papel]?.nome ?? "") }),
    op.molde && op.molde !== "nenhum" ? loc("SHV.Gerador.NotaMolde", { molde: loc(MOLDES[op.molde].nome) }) : ""
  ].filter(Boolean).join(" ");
  data.system.details.biography ??= {};
  data.system.details.biography.value = `${data.system.details.biography.value ?? ""}<p><em>${nota}</em></p>`;
  if (op.pasta) data.folder = op.pasta;
  return data;
}

async function pastaGerados() {
  const nome = loc("SHV.Gerador.Pasta");
  return game.folders.find(f => f.type === "Actor" && f.name === nome)
    ?? Folder.create({ name: nome, type: "Actor", color: "#7a1f2b" });
}

/* -------------------------------------------- */
/*  Janela                                      */
/* -------------------------------------------- */

const { ApplicationV2 } = foundry.applications.api;

export class GeradorNPC extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    id: "shv-gerador",
    tag: "form",
    classes: ["shv-gerador"],
    window: { title: "SHV.Gerador.Titulo", icon: "fa-solid fa-dragon", resizable: true },
    position: { width: 860, height: "auto" },
    form: { handler: GeradorNPC.#aoEnviar, closeOnSubmit: false, submitOnChange: false },
    actions: { nomeAleatorio: GeradorNPC.#nomeAleatorio, aleatorio: GeradorNPC.#tudoAleatorio }
  };

  #bases = null;

  async #carregarBases() {
    if (this.#bases) return this.#bases;
    const out = [];
    const campos = ["system.details.cr", "system.details.type.value", `flags.${MODULE_ID}.dbId`];
    const pack = game.packs.get(PACKS.bestiario);
    if (pack) {
      const idx = await pack.getIndex({ fields: campos });
      for (const e of idx) {
        const dbId = foundry.utils.getProperty(e, `flags.${MODULE_ID}.dbId`) ?? "";
        out.push({ uuid: e.uuid, nome: e.name, nd: foundry.utils.getProperty(e, "system.details.cr"),
          universo: UNIVERSO_DE_ID[dbId.split("-")[0]] ?? "comum", fonte: "shv" });
      }
    }
    const srd = game.packs.get("dnd5e.actors24");
    if (srd) {
      const idx = await srd.getIndex({ fields: campos.concat(["type"]) });
      for (const e of idx) {
        if (e.type && e.type !== "npc") continue;
        const nd = foundry.utils.getProperty(e, "system.details.cr");
        if (nd == null) continue;
        out.push({ uuid: e.uuid, nome: e.name, nd, universo: "srd", fonte: "srd" });
      }
    }
    out.sort((a, b) => a.nome.localeCompare(b.nome, game.i18n.lang));
    this.#bases = out;
    return out;
  }

  async _prepareContext() {
    return { bases: await this.#carregarBases() };
  }

  async _renderHTML(context) {
    const esc = foundry.utils.escapeHTML ?? (s => s);
    const opt = (v, l, sel) => `<option value="${v}"${sel ? " selected" : ""}>${esc(l)}</option>`;
    const universos = { todos: loc("SHV.Gerador.Todos"), "elden-ring": "Elden Ring", "dark-souls": "Dark Souls",
      bloodborne: "Bloodborne", "hollow-knight": "Hollow Knight & Silksong", srd: "SRD 5.2" };
    const grupos = {};
    for (const b of context.bases) (grupos[b.universo] ??= []).push(b);
    const optBases = Object.entries(grupos).map(([u, lista]) =>
      `<optgroup label="${esc(universos[u] ?? u)}" data-universo="${u}">${lista.map(b =>
        `<option value="${b.uuid}" data-nd="${b.nd}" data-universo="${u}">${esc(b.nome)} (ND ${rotuloND(b.nd)})</option>`).join("")}</optgroup>`).join("");
    const tipos = Object.entries(CONFIG.DND5E.creatureTypes).map(([k, v]) => opt(k, v.label ?? v, false)).join("");
    const tamanhos = Object.entries(CONFIG.DND5E.actorSizes).map(([k, v]) => opt(k, v.label ?? v, false)).join("");
    const moldes = Object.entries(MOLDES).map(([k, m]) =>
      `<option value="${k}" data-universo="${m.universo}">${esc(loc(m.nome))}${m.universo !== "comum" ? ` — ${esc(universos[m.universo] ?? "")}` : ""}</option>`).join("");
    const iconesUni = { todos: "fa-infinity", "elden-ring": "fa-ring", "dark-souls": "fa-fire", bloodborne: "fa-moon",
      "hollow-knight": "fa-bug" };
    const tiles = Object.entries(universos).filter(([k]) => k !== "srd").map(([k, v]) =>
      `<label class="shv-tile" data-uni="${k}" data-tooltip="${esc(v)}"><input type="radio" name="universo" value="${k}"${k === "todos" ? " checked" : ""}>
        <i class="fa-solid ${iconesUni[k]}"></i><span>${esc(k === "hollow-knight" ? "Hollow Knight" : v)}</span></label>`).join("");
    const iconesPapel = { bruto: "fa-hammer", soldado: "fa-shield-halved", agil: "fa-wind", atirador: "fa-crosshairs",
      conjurador: "fa-hat-wizard", chefe: "fa-crown" };
    const papeis = Object.entries(PAPEIS).map(([k, p]) =>
      `<label class="shv-chip"><input type="radio" name="papel" value="${k}"${k === "soldado" ? " checked" : ""}>
        <i class="fa-solid ${iconesPapel[k] ?? "fa-user"}"></i><span>${esc(loc(p.nome))}</span></label>`).join("");
    const iNd = Math.max(0, NDS.indexOf(5));
    const html = `
      <div class="shv-gerador-corpo">
        <section class="shv-col shv-col-form">
          <p class="shv-dica"><i class="fa-solid fa-circle-info"></i> ${loc("SHV.Gerador.Dica")}</p>

          <fieldset class="shv-cartao">
            <legend><i class="fa-solid fa-signature"></i> ${loc("SHV.Gerador.Nome")}</legend>
            <div class="shv-linha">
              <input type="text" name="nome" placeholder="${loc("SHV.Gerador.SemNome")}">
              <button type="button" class="shv-icone" data-action="nomeAleatorio" data-tooltip="${loc("SHV.Gerador.NomeAleatorio")}"><i class="fa-solid fa-dice"></i></button>
            </div>
          </fieldset>

          <fieldset class="shv-cartao">
            <legend><i class="fa-solid fa-globe"></i> ${loc("SHV.Gerador.Universo")}</legend>
            <div class="shv-tiles">${tiles}</div>
          </fieldset>

          <fieldset class="shv-cartao">
            <legend><i class="fa-solid fa-book-skull"></i> ${loc("SHV.Gerador.Base")}</legend>
            <select name="base">${opt("", loc("SHV.Gerador.DoZero"), true)}${optBases}</select>
            <p class="shv-hint">${loc("SHV.Gerador.BaseDica")}</p>
            <div class="shv-so-zero">
              <span class="shv-subtitulo">${loc("SHV.Gerador.Papel.Rotulo")}</span>
              <div class="shv-chips">${papeis}</div>
            </div>
          </fieldset>

          <fieldset class="shv-cartao">
            <legend><i class="fa-solid fa-skull"></i> ${loc("SHV.Gerador.ND")}</legend>
            <div class="shv-nd">
              <input type="range" name="ndIdx" min="0" max="${NDS.length - 1}" step="1" value="${iNd}">
              <output class="shv-nd-valor">${rotuloND(NDS[iNd])}</output>
              <input type="hidden" name="nd" value="${NDS[iNd]}">
            </div>
          </fieldset>

          <fieldset class="shv-cartao">
            <legend><i class="fa-solid fa-wand-magic-sparkles"></i> ${loc("SHV.Gerador.Molde.Rotulo")}</legend>
            <select name="molde">${moldes}</select>
            <div class="shv-grade2">
              <label><span class="shv-subtitulo">${loc("SHV.Gerador.Tamanho")}</span>
                <select name="tamanho">${opt("", loc("SHV.Gerador.DaBase"), true)}${tamanhos}</select></label>
              <label><span class="shv-subtitulo">${loc("SHV.Gerador.Tipo")}</span>
                <select name="tipo">${opt("", loc("SHV.Gerador.DaBase"), true)}${tipos}</select></label>
            </div>
            <label class="shv-chefe">
              <input type="checkbox" name="chefe">
              <span class="shv-chave"></span>
              <span><strong><i class="fa-solid fa-crown"></i> ${loc("SHV.Gerador.Chefe")}</strong><br><small>${loc("SHV.Gerador.ChefeDica")}</small></span>
            </label>
          </fieldset>
        </section>

        <section class="shv-col shv-col-previa">
          <div class="shv-previa"></div>
          <div class="shv-passos">
            <h4><i class="fa-solid fa-scroll"></i> ${loc("SHV.Gerador.Passos.Titulo")}</h4>
            <ol>
              <li><i class="fa-solid fa-book-skull"></i> ${loc("SHV.Gerador.Passos.Base")}</li>
              <li><i class="fa-solid fa-scale-balanced"></i> ${loc("SHV.Gerador.Passos.Escala")}</li>
              <li><i class="fa-solid fa-wand-magic-sparkles"></i> ${loc("SHV.Gerador.Passos.Molde")}</li>
              <li><i class="fa-solid fa-folder-open"></i> ${loc("SHV.Gerador.Passos.Pasta")}</li>
            </ol>
          </div>
        </section>
      </div>
      <footer class="shv-rodape">
        <button type="button" data-action="aleatorio"><i class="fa-solid fa-shuffle"></i> ${loc("SHV.Gerador.Aleatorio")}</button>
        <button type="submit" class="shv-primario"><i class="fa-solid fa-dragon"></i> ${loc("SHV.Gerador.Gerar")}</button>
      </footer>`;
    const div = document.createElement("div");
    div.innerHTML = html;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(...result.children);
  }

  _onRender() {
    const f = this.element;
    f.addEventListener("change", ev => this.#aoMudar(ev));
    f.addEventListener("input", ev => { if (ev.target.name === "ndIdx" || ev.target.name === "nome") this.#aoMudar(ev); });
    this.#filtrar();
    this.#previa();
  }

  #definirND(nd) {
    const f = this.element;
    const i = NDS.reduce((best, n, k) => (Math.abs(n - nd) < Math.abs(NDS[best] - nd) ? k : best), 0);
    f.elements.ndIdx.value = String(i);
    f.elements.nd.value = String(NDS[i]);
  }

  #aoMudar(ev) {
    const f = this.element;
    if (ev.target.name === "ndIdx") f.elements.nd.value = String(NDS[Number(ev.target.value)]);
    if (ev.target.name === "base" && ev.target.value) {
      const nd = ev.target.selectedOptions[0]?.dataset.nd;
      if (nd != null) this.#definirND(Number(nd));
    }
    if (ev.target.name === "universo") this.#filtrar();
    this.#previa();
  }

  #filtrar() {
    const f = this.element;
    const u = f.elements.universo.value;
    f.dataset.universo = u;
    for (const g of f.elements.base.querySelectorAll("optgroup")) {
      g.hidden = u !== "todos" && g.dataset.universo !== u && g.dataset.universo !== "srd";
    }
    for (const o of f.elements.molde.options) {
      o.hidden = u !== "todos" && o.dataset.universo !== u && o.dataset.universo !== "comum";
    }
    if (f.elements.molde.selectedOptions[0]?.hidden) f.elements.molde.value = "nenhum";
    f.querySelector(".shv-so-zero").hidden = !!f.elements.base.value;
  }

  #previa() {
    const f = this.element;
    const esc = foundry.utils.escapeHTML ?? (s => s);
    const s = estatisticas(Number(f.elements.nd.value));
    const papel = PAPEIS[f.elements.papel.value];
    const zero = !f.elements.base.value;
    f.querySelector(".shv-so-zero").hidden = !zero;
    f.querySelector(".shv-nd-valor").textContent = rotuloND(s.nd);
    const ca = zero ? s.ca + (papel?.ca ?? 0) : s.ca;
    const pv = zero ? Math.round(s.pv * (papel?.pv ?? 1)) : s.pv;
    const baseOpt = f.elements.base.selectedOptions[0];
    const nome = f.elements.nome.value.trim() || (zero ? loc("SHV.Gerador.SemNome")
      : baseOpt.textContent.replace(/\s*\(ND[^)]*\)$/, ""));
    const molde = MOLDES[f.elements.molde.value];
    const chefe = f.elements.chefe.checked;
    const tam = f.elements.tamanho.selectedOptions[0];
    const tip = f.elements.tipo.selectedOptions[0];
    const linhaTipo = [tam?.value ? tam.textContent : "", tip?.value ? tip.textContent : "",
      zero ? loc(papel?.nome ?? "") : loc("SHV.Gerador.Base") + ": " + baseOpt.textContent.replace(/\s*\(ND[^)]*\)$/, "")]
      .filter(Boolean).join(" · ");
    const tracos = [...(molde?.tracos ?? [])];
    if (molde?.acao) tracos.push({ nome: molde.acao.nome, desc: molde.acao.desc ?? "" });
    const stat = (rot, val, ico) => `<div class="shv-stat"><i class="fa-solid ${ico}"></i><span>${rot}</span><strong>${val}</strong></div>`;
    f.querySelector(".shv-previa").innerHTML = `
      <div class="shv-bloco${chefe ? " shv-bloco-chefe" : ""}">
        <header>
          <h3>${esc(nome)}</h3>
          <p>${esc(linhaTipo)}</p>
          <span class="shv-selo">ND ${rotuloND(s.nd)}${chefe ? ` · <i class="fa-solid fa-crown"></i>` : ""}</span>
        </header>
        <div class="shv-stats">
          ${stat(loc("SHV.Gerador.PreviaCA"), ca, "fa-shield")}
          ${stat(loc("SHV.Gerador.PreviaPV"), "~" + pv, "fa-heart")}
          ${stat(loc("SHV.Gerador.PreviaAtaque"), "+" + s.ataque, "fa-hand-fist")}
          ${stat(loc("SHV.Gerador.PreviaDano"), "~" + s.dpr, "fa-burst")}
          ${stat(loc("SHV.Gerador.PreviaCD"), s.cd, "fa-bullseye")}
          ${stat(loc("SHV.Gerador.PreviaProf"), "+" + s.prof, "fa-star")}
        </div>
        ${tracos.length ? `<div class="shv-tracos"><h4>${esc(loc(molde.nome))}</h4>${tracos.map(t =>
          `<p><strong>${esc(t.nome)}.</strong> ${esc(t.desc)}</p>`).join("")}</div>` : ""}
        ${chefe ? `<div class="shv-tracos"><h4>${loc("SHV.Gerador.Chefe")}</h4><p>${loc("SHV.Gerador.ChefeDica")}</p></div>` : ""}
      </div>`;
  }

  static #nomeAleatorio() {
    const f = this.element;
    const u = f.elements.universo.value;
    const lista = ["elden-ring", "dark-souls", "bloodborne", "hollow-knight"];
    f.elements.nome.value = nomeAleatorio(u === "todos" ? lista[Math.floor(Math.random() * 4)] : u);
    this.#previa();
  }

  static #tudoAleatorio() {
    const f = this.element;
    const r = l => l[Math.floor(Math.random() * l.length)];
    const u = f.elements.universo.value;
    const moldes = [...f.elements.molde.options].filter(o => !o.hidden && o.value !== "nenhum");
    if (moldes.length) f.elements.molde.value = r(moldes).value;
    const bases = [...f.elements.base.querySelectorAll("optgroup:not([hidden]) option")]
      .filter(o => o.dataset.universo !== "srd" || u === "todos");
    if (Math.random() < 0.6 && bases.length) {
      const b = r(bases);
      f.elements.base.value = b.value;
      this.#definirND(Number(b.dataset.nd));
    } else {
      f.elements.base.value = "";
      f.elements.papel.value = r(Object.keys(PAPEIS));
      this.#definirND(r(NDS));
    }
    GeradorNPC.#nomeAleatorio.call(this);
    this.#filtrar();
    this.#previa();
  }

  static async #aoEnviar(event, form, formData) {
    const d = formData.object;
    const baseOpt = form.elements.base.selectedOptions[0];
    const op = {
      nome: d.nome?.trim() || "", nd: Number(d.nd), papel: d.papel, molde: d.molde || "nenhum",
      base: d.base || null, baseNome: d.base ? baseOpt?.textContent : null,
      tamanho: d.tamanho || (d.base ? null : "med"), tipo: d.tipo || null, chefe: !!d.chefe,
      universo: d.universo
    };
    if (!op.nome) op.nome = d.base ? baseOpt.textContent.replace(/\s*\(ND[^)]*\)$/, "") : nomeAleatorio(op.universo === "todos" ? "comum" : op.universo);
    try {
      const pasta = await pastaGerados();
      const data = await gerar({ ...op, pasta: pasta?.id });
      const actor = await Actor.create(data);
      ui.notifications.info(loc("SHV.Gerador.Criado", { nome: actor.name }));
      actor.sheet.render(true);
    } catch (err) {
      console.error(`${MODULE_ID} | gerador`, err);
      ui.notifications.error(loc("SHV.Gerador.Erro", { erro: err.message }));
    }
  }
}

export function abrirGerador() {
  if (!game.user.isGM && !game.user.can("ACTOR_CREATE")) {
    ui.notifications.warn(loc("SHV.Aviso.SemPermissao"));
    return null;
  }
  return new GeradorNPC().render(true);
}
