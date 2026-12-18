/**
 * Modo celular: uma interface própria para quem joga pelo telefone.
 *
 * - Painel de tela cheia com abas embaixo (Ficha, Ações, Magias, Itens, Chat, Dados, Mapa), feito para o polegar.
 * - Usa os próprios métodos do Foundry e do dnd5e (activity.use, rollSkill, applyDamage, moveMany...), então
 *   MidiQOL, DAE e o resto do módulo continuam funcionando.
 * - Desempenho em primeiro lugar: o mapa só desenha quando a aba Mapa está aberta, a resolução do canvas cai,
 *   o FPS é limitado, animações e sombras caras da interface somem, e só a aba visível é montada (com
 *   atualização agrupada por quadro).
 */
import { MODULE_ID, loc, setting } from "./constantes.js";
import {
  abrirEnigmaDoItem, acumulosDoAtor, alcanceAtividade, enigmaDoItem, itensEnigma, moduloAtivo, recursosDoAtor, rotulosAtividade
} from "./integracoes/comum.js";
import { abrirGrimorio, ganchosSpellbook, spellbookAtivo } from "./integracoes/spellbook.js";

const ABAS = [
  { id: "ficha", icone: "fa-user" },
  { id: "acoes", icone: "fa-hand-fist" },
  { id: "magias", icone: "fa-wand-sparkles" },
  { id: "itens", icone: "fa-bag-shopping" },
  { id: "chat", icone: "fa-comments" },
  { id: "dados", icone: "fa-dice-d20" },
  { id: "mapa", icone: "fa-map" }
];

/** Qualidade do mapa: resolução do canvas e FPS máximo. */
export const QUALIDADE = {
  baixa: { resolucao: 0.5, fps: 24, desempenho: 0 },
  media: { resolucao: 0.75, fps: 30, desempenho: 1 },
  alta: { resolucao: 1, fps: 60, desempenho: 2 }
};

const MAX_CHAT = 40;
const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const sinal = n => (Number(n) >= 0 ? `+${Number(n)}` : `${Number(n)}`);
const lbl = v => (typeof v === "string" ? loc(v) : loc(v?.label ?? v?.name ?? ""));

/* -------------------------------------------- */
/*  Detecção e configurações                    */
/* -------------------------------------------- */

export function pareceCelular(win = globalThis) {
  const toque = win.matchMedia?.("(pointer: coarse)")?.matches ?? false;
  const menor = Math.min(win.screen?.width ?? win.innerWidth ?? 9999, win.screen?.height ?? win.innerHeight ?? 9999);
  return toque && menor <= 820;
}

export function celularAtivo() {
  const modo = setting("modoCelular") ?? "auto";
  if (modo === "ligado") return true;
  if (modo === "desligado") return false;
  return pareceCelular();
}

export function registrarConfigCelular() {
  const c = (key, type, def, extra = {}) => game.settings.register(MODULE_ID, key, {
    name: `SHV.Config.${key}.Nome`, hint: `SHV.Config.${key}.Dica`, scope: "client", config: true,
    type, default: def, ...extra
  });
  c("modoCelular", String, "auto", { requiresReload: true, choices: {
    auto: "SHV.Cel.Modo_auto", ligado: "SHV.Cel.Modo_ligado", desligado: "SHV.Cel.Modo_desligado" } });
  c("celularQualidade", String, "media", { requiresReload: true, choices: {
    baixa: "SHV.Cel.Qualidade_baixa", media: "SHV.Cel.Qualidade_media", alta: "SHV.Cel.Qualidade_alta" } });
  c("celularVisual", String, "auto", { onChange: () => aplicarVisual(), choices: {
    auto: "SHV.Cel.Visual_auto", souls: "SHV.Cel.Visual_souls", argon: "SHV.Cel.Visual_argon" } });
  game.settings.register(MODULE_ID, "celularAtor", { scope: "client", config: false, type: String, default: "" });
  game.settings.register(MODULE_ID, "celularBackup", { scope: "client", config: false, type: Object, default: {} });
}

/** Cores do painel: as do Argon Combat HUD (quando ativo, ou escolhido) ou a paleta soulslike. */
export function visualArgon() {
  const v = setting("celularVisual") ?? "auto";
  return v === "argon" || (v === "auto" && moduloAtivo("enhancedcombathud"));
}

export function aplicarVisual() {
  document.body?.classList.toggle("shv-cel-argon", visualArgon());
}

/* -------------------------------------------- */
/*  Desempenho                                  */
/* -------------------------------------------- */

const qualidade = () => QUALIDADE[setting("celularQualidade")] ?? QUALIDADE.media;

/** Antes do canvas existir: menos pixels, sem antialias, GPU em modo econômico. */
export function configurarCanvas(config) {
  const q = qualidade();
  config.resolution = Math.min(globalThis.devicePixelRatio || 1, q.resolucao);
  config.antialias = false;
  config.powerPreference = "low-power";
  return config;
}

/** Ajustes do core só neste aparelho; o valor anterior fica guardado e volta ao desligar o modo. */
const AJUSTES_CORE = () => {
  const q = qualidade();
  return { maxFPS: q.fps, performanceMode: q.desempenho, lightAnimation: false, mipmap: false, chatBubblesPan: false };
};

export async function aplicarAjustesCore() {
  const backup = { ...(setting("celularBackup") ?? {}) };
  let mudou = false;
  for (const [k, v] of Object.entries(AJUSTES_CORE())) {
    if (!game.settings.settings.has(`core.${k}`)) continue;
    const atual = game.settings.get("core", k);
    if (atual === v) continue;
    if (!(k in backup)) backup[k] = atual;
    try {
      await game.settings.set("core", k, v);
      mudou = true;
    } catch (err) {
      console.warn(`${MODULE_ID} | ajuste core.${k}`, err);
    }
  }
  if (mudou) await game.settings.set(MODULE_ID, "celularBackup", backup);
}

export async function restaurarAjustesCore() {
  const backup = setting("celularBackup") ?? {};
  if (!Object.keys(backup).length) return;
  for (const [k, v] of Object.entries(backup)) {
    if (game.settings.settings.has(`core.${k}`)) await game.settings.set("core", k, v).catch(() => null);
  }
  await game.settings.set(MODULE_ID, "celularBackup", {});
}

/** Liga ou desliga o desenho do mapa (o canvas não gasta bateria escondido atrás do painel). */
export function mapaDesenhando(ligar) {
  const ticker = globalThis.canvas?.app?.ticker;
  if (ticker) ligar ? ticker.start() : ticker.stop();
  document.body.classList.toggle("shv-cel-mapa", !!ligar);
}

/* -------------------------------------------- */
/*  Dados da ficha                              */
/* -------------------------------------------- */

export function atoresDoJogador() {
  return (game.actors?.filter?.(a => a.isOwner && a.type === "character") ?? []);
}

export function atorEscolhido() {
  const id = setting("celularAtor");
  const lista = atoresDoJogador();
  return lista.find(a => a.id === id) ?? game.user?.character ?? canvas?.tokens?.controlled?.[0]?.actor ?? lista[0] ?? null;
}

const usosTxt = u => (u?.max ? `${u.value ?? Math.max(0, Number(u.max) - Number(u.spent ?? 0))}/${u.max}` : "");

export function atividadesDe(item) {
  const col = item.system?.activities;
  const lista = col ? (typeof col.values === "function" ? [...col.values()] : Object.values(col)) : [];
  return lista.filter(a => a.canUse ?? true);
}

const GRUPOS = ["action", "bonus", "reaction", "outras"];
const TITULOS_GRUPO = { action: "SHV.Cel.Acao", bonus: "SHV.Cel.AcaoBonus", reaction: "SHV.Cel.Reacao", outras: "SHV.Cel.Outras" };
const grupoDe = t => (["action", "bonus", "reaction"].includes(t) ? t : "outras");

/** Ações agrupadas por tipo de ativação; armas só quando empunhadas. */
export function acoesDoAtor(actor) {
  const grupos = Object.fromEntries(GRUPOS.map(g => [g, []]));
  for (const item of actor.items) {
    if (item.type === "spell" || item.type === "class" || item.type === "subclass" || item.type === "background") continue;
    if (item.type === "weapon" && item.system.equipped === false) continue;
    if (enigmaDoItem(item)) continue;
    const acts = atividadesDe(item);
    for (const a of acts) {
      grupos[grupoDe(a.activation?.type)].push({ item, activity: a, varias: acts.length > 1 });
    }
  }
  for (const g of GRUPOS) grupos[g].sort((x, y) => (x.item.type === "weapon" ? -1 : 0) - (y.item.type === "weapon" ? -1 : 0)
    || x.item.name.localeCompare(y.item.name));
  return grupos;
}

/** Junta cópias iguais (três Lanças +1 com a mesma atividade viram uma carta "×3"). */
export function agruparIguais(lista) {
  const qtdItem = item => (["weapon", "consumable"].includes(item.type) ? Math.max(1, Number(item.system?.quantity ?? 1) || 1) : 1);
  const out = new Map();
  for (const x of lista) {
    const rotulos = rotulosAtividade(x.activity);
    const chave = `${x.item.type}|${x.item.name}|${x.activity.name}|${rotulos.map(r => r.txt).join("|")}`;
    const ja = out.get(chave);
    if (!ja) out.set(chave, { ...x, rotulos, itens: new Set([x.item]), qtd: qtdItem(x.item) });
    else if (!ja.itens.has(x.item)) {
      ja.itens.add(x.item);
      ja.qtd += qtdItem(x.item);
    }
  }
  return [...out.values()];
}

export function magiasDoAtor(actor, todas = false) {
  const niveis = new Map();
  for (const s of actor.items) {
    if (s.type !== "spell") continue;
    const nv = Number(s.system.level ?? 0);
    const sempre = nv === 0 || Number(s.system.prepared ?? 0) > 0 || ["innate", "atwill", "pact"].includes(s.system.method);
    if (!todas && !sempre) continue;
    if (!niveis.has(nv)) niveis.set(nv, []);
    niveis.get(nv).push(s);
  }
  return [...niveis.entries()].sort((a, b) => a[0] - b[0]).map(([nv, l]) => [nv, l.sort((a, b) => a.name.localeCompare(b.name))]);
}

export function espacosDoAtor(actor) {
  const out = [];
  for (const [k, sl] of Object.entries(actor.system?.spells ?? {})) {
    if (!(Number(sl.max) > 0)) continue;
    const nivel = k === "pact" ? Number(sl.level ?? 0) : Number(k.replace("spell", ""));
    out.push({ chave: k, nivel, valor: Number(sl.value ?? 0), max: Number(sl.max), pacto: k === "pact" });
  }
  return out.sort((a, b) => a.nivel - b.nivel);
}

/* -------------------------------------------- */
/*  Painel                                      */
/* -------------------------------------------- */

export class PainelCelular {
  constructor() {
    this.aba = "ficha";
    this.filtroItens = "";
    this.tipoItens = "todos";
    this.todasMagias = false;
    this.filtroAcoes = "todas";
    this.abertos = new Set();
    this.dados = { 4: 0, 6: 0, 8: 0, 10: 0, 12: 0, 20: 0, 100: 0, mod: 0, modo: 0 };
    this.chatNos = new Map();
    this._pendente = false;
    this._hooks = [];
    this.classico = false;
  }

  get actor() {
    return atorEscolhido();
  }

  montar(raiz = document.body) {
    const el = document.createElement("section");
    el.id = "shv-celular";
    el.setAttribute("aria-label", loc("SHV.Cel.Titulo"));
    el.innerHTML = `<header class="shv-cel-topo"></header>
      <main class="shv-cel-conteudo" tabindex="-1"></main>
      <div class="shv-cel-mapa-ctrl"></div>
      <nav class="shv-cel-abas" role="tablist">${ABAS.map(a => `<button type="button" role="tab" data-aba="${a.id}"
        aria-label="${esc(loc(`SHV.Cel.Aba_${a.id}`))}"><i class="fa-solid ${a.icone}"></i><span>${esc(loc(`SHV.Cel.Aba_${a.id}`))}</span></button>`).join("")}</nav>`;
    raiz.append(el);
    const fab = document.createElement("button");
    fab.type = "button";
    fab.id = "shv-celular-voltar";
    fab.innerHTML = `<i class="fa-solid fa-mobile-screen"></i>`;
    fab.setAttribute("aria-label", loc("SHV.Cel.VoltarPainel"));
    raiz.append(fab);
    this.el = el;
    this.fab = fab;
    this.topo = el.querySelector(".shv-cel-topo");
    this.conteudo = el.querySelector(".shv-cel-conteudo");
    this.ctrlMapa = el.querySelector(".shv-cel-mapa-ctrl");
    el.addEventListener("click", ev => this._clique(ev));
    el.addEventListener("change", ev => this._mudanca(ev));
    el.addEventListener("input", ev => this._digitando(ev));
    el.addEventListener("keydown", ev => this._tecla(ev));
    fab.addEventListener("click", () => this.alternarClassico(false));
    document.body.classList.add("shv-celular-painel");
    this.trocarAba(this.aba);
    return el;
  }

  /** Atualiza no próximo quadro, uma vez só, mesmo com várias mudanças seguidas. */
  agendar(tudo = false) {
    if (tudo) this._tudo = true;
    if (this._pendente || !this.el) return;
    this._pendente = true;
    requestAnimationFrame(() => {
      this._pendente = false;
      const t = this._tudo;
      this._tudo = false;
      this.render(t);
    });
  }

  render(topo = true) {
    if (!this.el || this.classico) return;
    const actor = this.actor;
    if (topo) this.topo.innerHTML = this._htmlTopo(actor);
    if (this.aba === "chat") return this._renderChat();
    if (this.aba === "mapa") {
      this.conteudo.innerHTML = "";
      this.ctrlMapa.innerHTML = this._htmlMapa(actor);
      return;
    }
    const y = this.conteudo.scrollTop;
    const html = actor ? this[`_html_${this.aba}`](actor) : `<p class="shv-cel-vazio">${esc(loc("SHV.Cel.SemPersonagem"))}</p>`;
    this.conteudo.innerHTML = html;
    this.conteudo.scrollTop = y;
  }

  trocarAba(aba) {
    const mudou = aba !== this.aba;
    this.aba = aba;
    for (const b of this.el.querySelectorAll("[data-aba]")) b.setAttribute("aria-selected", String(b.dataset.aba === aba));
    this.el.dataset.aba = aba;
    mapaDesenhando(aba === "mapa");
    if (aba !== "mapa") this.ctrlMapa.innerHTML = "";
    if (mudou) this.conteudo.scrollTop = 0;
    if (aba === "chat") this.chatNos.clear();
    this.render(true);
  }

  alternarClassico(ligar = !this.classico) {
    this.classico = ligar;
    document.body.classList.toggle("shv-celular-painel", !ligar);
    document.body.classList.toggle("shv-celular-classico", ligar);
    if (ligar) mapaDesenhando(true);
    else this.trocarAba(this.aba);
  }

  /* ---------------- HTML das partes ---------------- */

  _htmlTopo(actor) {
    if (!actor) return `<div class="shv-cel-nome">${esc(loc("SHV.Cel.Titulo"))}</div>`;
    const hp = actor.system.attributes?.hp ?? {};
    const pct = hp.max ? Math.round(Math.max(0, Math.min(1, hp.value / hp.max)) * 100) : 0;
    const outros = atoresDoJogador().length > 1;
    const classes = actor.items.filter(i => i.type === "class").map(i => `${esc(i.name)} ${i.system.levels}`).join(" · ");
    return `<img src="${esc(actor.img)}" alt="" width="40" height="40" decoding="async">
      <div class="shv-cel-id"><div class="shv-cel-nome">${esc(actor.name)}</div><div class="shv-cel-sub">${classes}</div></div>
      <div class="shv-cel-pv" style="--pct:${pct}%"><span>${hp.value ?? 0}${hp.temp ? `+${hp.temp}` : ""}/${hp.max ?? 0}</span></div>
      <div class="shv-cel-ca" title="${esc(loc("SHV.Cel.CA"))}"><i class="fa-solid fa-shield"></i>${actor.system.attributes?.ac?.value ?? "—"}</div>
      ${outros ? `<button type="button" data-acao="trocar-ator" aria-label="${esc(loc("SHV.Cel.TrocarPersonagem"))}"><i class="fa-solid fa-users"></i></button>` : ""}
      <button type="button" data-acao="classico" aria-label="${esc(loc("SHV.Cel.InterfaceCompleta"))}"><i class="fa-solid fa-display"></i></button>`;
  }

  _html_ficha(actor) {
    const s = actor.system;
    const hp = s.attributes.hp;
    const morte = hp.value <= 0 && s.attributes.death ? `<div class="shv-cel-cartao shv-cel-morte">
      <strong>${esc(loc("SHV.Cel.TestesMorte"))}</strong>
      <span class="ok">${"●".repeat(s.attributes.death.success ?? 0)}${"○".repeat(3 - (s.attributes.death.success ?? 0))}</span>
      <span class="falha">${"●".repeat(s.attributes.death.failure ?? 0)}${"○".repeat(3 - (s.attributes.death.failure ?? 0))}</span>
      <button type="button" data-acao="morte">${esc(loc("SHV.Cel.Rolar"))}</button></div>` : "";
    const cond = (CONFIG.statusEffects ?? []).filter(e => actor.statuses?.has?.(e.id));
    const temp = [...(actor.temporaryEffects ?? [])].filter(e => !e.statuses?.size || ![...e.statuses].every(st => cond.some(c => c.id === st)));
    const abil = Object.entries(CONFIG.DND5E.abilities).map(([k, a]) => {
      const v = s.abilities?.[k] ?? {};
      return `<div class="shv-cel-atr"><button type="button" data-acao="teste" data-atr="${k}">
        <small>${esc(lbl(a.abbreviation ?? a.label)).toUpperCase()}</small><b>${sinal(v.mod ?? 0)}</b><small>${v.value ?? 10}</small></button>
        <button type="button" data-acao="resist" data-atr="${k}" class="${v.proficient ? "prof" : ""}">${esc(loc("SHV.Cel.Res"))} ${sinal(v.save?.value ?? v.save ?? v.mod ?? 0)}</button></div>`;
    }).join("");
    const pericias = Object.entries(CONFIG.DND5E.skills).map(([k, sk]) => {
      const v = s.skills?.[k] ?? {};
      return `<button type="button" class="shv-cel-linha" data-acao="pericia" data-pericia="${k}">
        <span class="prof-${Number(v.value ?? 0) * 2}"></span><span>${esc(lbl(sk))}</span><b>${sinal(v.total ?? 0)}</b></button>`;
    }).join("");
    return `${morte}
      <div class="shv-cel-cartao shv-cel-hp">
        <div class="shv-cel-hp-num"><b>${hp.value}</b>/${hp.max}${hp.temp ? ` <span class="temp">+${hp.temp}</span>` : ""}</div>
        <input type="number" inputmode="numeric" min="0" class="shv-cel-hp-valor" placeholder="0" aria-label="${esc(loc("SHV.Cel.Valor"))}">
        <div class="shv-cel-hp-bts">
          <button type="button" data-acao="dano" class="perigo"><i class="fa-solid fa-heart-crack"></i> ${esc(loc("SHV.Cel.Dano"))}</button>
          <button type="button" data-acao="cura" class="bom"><i class="fa-solid fa-heart"></i> ${esc(loc("SHV.Cel.Cura"))}</button>
          <button type="button" data-acao="temp"><i class="fa-solid fa-shield-heart"></i> ${esc(loc("SHV.Cel.Temp"))}</button>
        </div>
      </div>
      <div class="shv-cel-stats">
        <div><small>${esc(loc("SHV.Cel.CA"))}</small><b>${s.attributes.ac?.value ?? "—"}</b></div>
        <button type="button" data-acao="iniciativa"><small>${esc(loc("SHV.Cel.Iniciativa"))}</small><b>${sinal(s.attributes.init?.total ?? 0)}</b></button>
        <div><small>${esc(loc("SHV.Cel.Deslocamento"))}</small><b>${s.attributes.movement?.walk ?? 0}</b></div>
        <div><small>${esc(loc("SHV.Cel.Prof"))}</small><b>${sinal(s.attributes.prof ?? 0)}</b></div>
        <button type="button" data-acao="inspiracao" class="${s.attributes.inspiration ? "ligado" : ""}"><small>${esc(loc("SHV.Cel.Inspiracao"))}</small><b><i class="fa-solid fa-star"></i></b></button>
        <div class="shv-cel-exaustao"><small>${esc(loc("SHV.Cel.Exaustao"))}</small>
          <span><button type="button" data-acao="exaustao" data-delta="-1">−</button><b>${s.attributes.exhaustion ?? 0}</b><button type="button" data-acao="exaustao" data-delta="1">+</button></span></div>
      </div>
      <div class="shv-cel-cartao"><div class="shv-cel-titulo">${esc(loc("SHV.Cel.Condicoes"))}
        <button type="button" data-acao="abrir" data-chave="cond" class="mini">${this.abertos.has("cond") ? "−" : "+"}</button></div>
        <div class="shv-cel-chips">${cond.map(c => `<button type="button" class="chip" data-acao="status" data-status="${c.id}"><img src="${esc(c.img)}" alt="" width="20" height="20">${esc(lbl(c.name))}<i class="fa-solid fa-xmark"></i></button>`).join("")
          || `<small>${esc(loc("SHV.Cel.Nenhuma"))}</small>`}
        ${temp.map(e => `<span class="chip efeito"><img src="${esc(e.img)}" alt="" width="20" height="20">${esc(e.name)}</span>`).join("")}</div>
        ${this.abertos.has("cond") ? `<div class="shv-cel-chips todas">${(CONFIG.statusEffects ?? []).filter(e => !actor.statuses?.has?.(e.id) && e.hud !== false && !e.pseudo)
          .map(c => `<button type="button" class="chip" data-acao="status" data-status="${c.id}"><img src="${esc(c.img)}" alt="" width="20" height="20" loading="lazy">${esc(lbl(c.name))}</button>`).join("")}</div>` : ""}
      </div>
      <div class="shv-cel-atrs">${abil}</div>
      <div class="shv-cel-cartao shv-cel-lista">${pericias}</div>
      <div class="shv-cel-descansos">
        <button type="button" data-acao="curto"><i class="fa-solid fa-mug-hot"></i> ${esc(loc("SHV.Cel.DescansoCurto"))}</button>
        <button type="button" data-acao="longo"><i class="fa-solid fa-campground"></i> ${esc(loc("SHV.Cel.DescansoLongo"))}</button>
      </div>`;
  }

  _htmlAlvos() {
    const alvos = [...(game.user.targets ?? [])];
    return `<div class="shv-cel-alvos"><i class="fa-solid fa-crosshairs"></i>
      ${alvos.length ? alvos.map(t => `<button type="button" class="chip" data-acao="desmirar" data-token="${t.id}">${esc(t.name)}<i class="fa-solid fa-xmark"></i></button>`).join("")
        : `<small>${esc(loc("SHV.Cel.SemAlvo"))}</small>`}
      <button type="button" class="mini" data-acao="abrir" data-chave="mirar">${esc(loc("SHV.Cel.Mirar"))}</button></div>
      ${this.abertos.has("mirar") ? `<div class="shv-cel-chips todas">${this._tokensProximos().map(t => `<button type="button" class="chip ${t.alvo ? "ligado" : ""}" data-acao="mirar" data-token="${t.id}">
        <img src="${esc(t.img)}" alt="" width="20" height="20" loading="lazy">${esc(t.name)} <small>${t.distancia} ${esc(loc("SHV.Cel.Pes"))}</small></button>`).join("")
        || `<small>${esc(loc("SHV.Cel.NinguemVisivel"))}</small>`}</div>` : ""}`;
  }

  _tokensProximos() {
    const meu = this._meuToken();
    const lista = (canvas?.tokens?.placeables ?? []).filter(t => t.visible !== false && t !== meu && !t.document.hidden);
    const dist = t => {
      if (!meu) return 0;
      try {
        return Math.round(canvas.grid.measurePath([meu.center, t.center]).distance);
      } catch {
        return Math.round(Math.hypot(meu.center.x - t.center.x, meu.center.y - t.center.y) / canvas.grid.size * canvas.scene.grid.distance);
      }
    };
    return lista.map(t => ({ id: t.id, name: t.name, img: t.document.texture?.src, alvo: !!t.isTargeted, distancia: dist(t) }))
      .sort((a, b) => a.distancia - b.distancia).slice(0, 16);
  }

  _meuToken() {
    const actor = this.actor;
    return actor?.getActiveTokens?.(true)?.[0] ?? canvas?.tokens?.controlled?.[0] ?? null;
  }

  /** Pontos de ação usados neste turno (MidiQOL marca em flags.midi-qol.actions). */
  _economia(actor) {
    if (!moduloAtivo("midi-qol")) return null;
    const f = actor.getFlag?.("midi-qol", "actions") ?? {};
    return { action: !!f.action, bonus: !!f.bonus, reaction: !!f.reactionsUsed || !!f.reaction };
  }

  _htmlCombate(actor) {
    const c = game.combat;
    if (!c?.started) return "";
    const atual = c.combatant;
    const meu = c.combatants.find(x => x.actor?.id === actor.id);
    const minhaVez = atual && meu && atual.id === meu.id;
    const eco = this._economia(actor);
    const pips = eco ? `<span class="shv-cel-eco">${["action", "bonus", "reaction"].map(k =>
      `<i class="pip ${k} ${eco[k] ? "usada" : ""}" title="${esc(loc(TITULOS_GRUPO[k]))}"></i>`).join("")}</span>` : "";
    return `<div class="shv-cel-cartao shv-cel-combate ${minhaVez ? "vez" : ""}">
      <span class="rodada"><i class="fa-solid fa-swords"></i> ${esc(loc("SHV.Cel.Rodada", { n: c.round }))} · ${esc(atual?.name ?? "")}</span>
      ${pips}
      ${meu && meu.initiative == null ? `<button type="button" data-acao="iniciativa">${esc(loc("SHV.Cel.RolarIniciativa"))}</button>` : ""}
      ${minhaVez ? `<button type="button" data-acao="fim-turno" class="bom"><i class="fa-solid fa-hourglass-end"></i> ${esc(loc("SHV.Cel.EncerrarTurno"))}</button>` : ""}</div>`;
  }

  /** Recursos soulslike (frascos, Seda, ALMA...) e acúmulos em andamento, no topo da aba Ações. */
  _htmlSouls(actor) {
    const recs = recursosDoAtor(actor);
    const acs = acumulosDoAtor(actor);
    if (!recs.length && !acs.length) return "";
    const lim = Number(setting("acumuloLimite")) || 3;
    const rec = recs.map(r => {
      const usar = (r.item.system.activities?.size ?? 0) > 0;
      const tag = usar ? "button" : "div";
      return `<${tag} ${usar ? `type="button" data-acao="usar" data-item="${r.item.id}"` : ""} class="shv-cel-rec ${r.valor ? "" : "vazio"}" style="--cor:${r.cor}">
        <img src="${esc(r.item.img)}" alt="" width="28" height="28" loading="lazy" decoding="async">
        <span><small>${esc(loc(r.nome))}</small><b>${r.valor}<em>/${r.max}</em></b></span></${tag}>`;
    }).join("");
    const ac = acs.map(a => `<span class="chip acumulo" title="${esc(a.nome)}"><img src="${esc(a.img)}" alt="" width="18" height="18">
      ${esc(String(a.nome).replace(/\s*\d+\/\d+\s*$/, ""))} <b>${a.pontos}/${lim}</b></span>`).join("");
    return `<div class="shv-cel-souls">${rec ? `<div class="shv-cel-recs">${rec}</div>` : ""}${ac ? `<div class="shv-cel-chips">${ac}</div>` : ""}</div>`;
  }

  _cartaAcao({ item, activity, varias, qtd, rotulos }) {
    const usos = usosTxt(activity.uses?.max ? activity.uses : item.system.uses);
    const rot = rotulos ?? rotulosAtividade(activity);
    const alc = alcanceAtividade(activity);
    const titulo = [item.name, varias ? activity.name : "", alc].filter(Boolean).join(" · ");
    return `<button type="button" class="shv-cel-carta ${usos ? "com-usos" : ""}" data-acao="usar" data-item="${item.id}" data-ativ="${activity.id}" title="${esc(titulo)}">
      <span class="ico"><img src="${esc(activity.img || item.img)}" alt="" width="44" height="44" loading="lazy" decoding="async">
        ${qtd > 1 ? `<span class="qtd">×${qtd}</span>` : ""}</span>
      <span class="txt"><b>${esc(item.name)}</b>${varias ? `<small>${esc(activity.name)}</small>` : alc ? `<small>${esc(alc)}</small>` : ""}</span>
      ${usos ? `<span class="usos">${usos}</span>` : ""}
      ${rot.length ? `<span class="rots">${rot.map(r => `<i class="rot ${r.tipo}">${esc(r.txt)}</i>`).join("")}</span>` : ""}
    </button>`;
  }

  _html_acoes(actor) {
    const grupos = acoesDoAtor(actor);
    const presentes = GRUPOS.filter(g => grupos[g].length);
    const enigmas = itensEnigma(actor);
    const filtro = presentes.includes(this.filtroAcoes) || (this.filtroAcoes === "enigmas" && enigmas.length) ? this.filtroAcoes : "todas";
    const abas = presentes.length + (enigmas.length ? 1 : 0) > 1 ? `<div class="shv-cel-filtro-acoes" role="tablist">
      ${["todas", ...presentes, ...(enigmas.length ? ["enigmas"] : [])].map(g => `<button type="button" data-acao="filtro-acoes" data-grupo="${g}"
        class="${g} ${filtro === g ? "ligado" : ""}">${esc(loc(g === "todas" ? "SHV.Cel.Todas" : g === "enigmas" ? "SHV.Cel.Enigmas" : TITULOS_GRUPO[g]))}</button>`).join("")}</div>` : "";
    const paineis = presentes.filter(g => filtro === "todas" || filtro === g).map(g => `<section class="shv-cel-painel-acao ${g}">
      <h3 class="shv-cel-painel-tit"><span>${esc(loc(TITULOS_GRUPO[g]))}</span><small>${grupos[g].length}</small></h3>
      <div class="shv-cel-grade">${agruparIguais(grupos[g]).map(x => this._cartaAcao(x)).join("")}</div></section>`).join("");
    const enig = enigmas.length && (filtro === "todas" || filtro === "enigmas") ? `<section class="shv-cel-painel-acao enigmas">
      <h3 class="shv-cel-painel-tit"><span>${esc(loc("SHV.Cel.Enigmas"))}</span><small>${enigmas.length}</small></h3>
      <div class="shv-cel-grade">${enigmas.map(i => `<button type="button" class="shv-cel-carta" data-acao="enigma" data-item="${i.id}">
        <span class="ico"><img src="${esc(i.img)}" alt="" width="44" height="44" loading="lazy" decoding="async"></span>
        <span class="txt"><b>${esc(i.name)}</b><small>${esc(loc("SHV.Cel.Examinar"))}</small></span>
        <span class="rots"><i class="rot enigma"><i class="fa-solid fa-puzzle-piece"></i> ${esc(loc("SHV.Cel.Enigma"))}</i></span></button>`).join("")}</div></section>` : "";
    const vazio = !paineis && !enig ? `<p class="shv-cel-vazio">${esc(loc("SHV.Cel.SemAcoes"))}</p>` : "";
    return this._htmlCombate(actor) + this._htmlAlvos() + this._htmlSouls(actor) + abas + paineis + enig + vazio;
  }

  _html_magias(actor) {
    const slots = espacosDoAtor(actor).map(e => `<div class="slot ${e.pacto ? "pacto" : ""}"><small>${e.pacto ? esc(loc("SHV.Cel.Pacto")) : `${e.nivel}º`}</small>
      <span>${"●".repeat(e.valor)}${"○".repeat(Math.max(0, e.max - e.valor))}</span></div>`).join("");
    const conc = actor.statuses?.has?.("concentrating");
    const grupos = magiasDoAtor(actor, this.todasMagias).map(([nv, l]) => `<h3 class="shv-cel-grupo">${esc(lbl(CONFIG.DND5E.spellLevels?.[nv] ?? `${nv}`))}</h3>
      ${l.map(sp => {
        const prep = Number(sp.system.prepared ?? 0);
        return `<div class="shv-cel-magia"><button type="button" class="shv-cel-acao" data-acao="usar" data-item="${sp.id}">
          <img src="${esc(sp.img)}" alt="" width="36" height="36" loading="lazy" decoding="async">
          <span class="txt"><b>${esc(sp.name)}</b><small>${esc([sp.labels?.school, sp.labels?.activation, sp.system.properties?.has?.("concentration") ? loc("SHV.Cel.Concentracao") : ""].filter(Boolean).join(" · "))}</small></span></button>
          ${this.todasMagias && nv > 0 && prep < 2 ? `<button type="button" class="prep ${prep ? "ligado" : ""}" data-acao="preparar" data-item="${sp.id}" aria-label="${esc(loc("SHV.Cel.Preparar"))}"><i class="fa-solid fa-book"></i></button>` : ""}</div>`;
      }).join("")}`).join("");
    return `${slots ? `<div class="shv-cel-cartao shv-cel-slots">${slots}</div>` : ""}
      ${conc ? `<div class="shv-cel-cartao shv-cel-conc"><i class="fa-solid fa-brain"></i> ${esc(loc("SHV.Cel.Concentrando"))}<button type="button" data-acao="status" data-status="concentrating">${esc(loc("SHV.Cel.Encerrar"))}</button></div>` : ""}
      ${this._htmlAlvos()}
      ${spellbookAtivo() ? `<button type="button" class="shv-cel-grimorio" data-acao="grimorio"><i class="fa-solid fa-book-open"></i> ${esc(loc("SHV.Cel.Grimorio"))}</button>` : ""}
      <label class="shv-cel-toggle"><input type="checkbox" data-campo="todasMagias" ${this.todasMagias ? "checked" : ""}> ${esc(loc("SHV.Cel.TodasMagias"))}</label>
      ${grupos || `<p class="shv-cel-vazio">${esc(loc("SHV.Cel.SemMagias"))}</p>`}`;
  }

  _html_itens(actor) {
    const TIPOS = { todos: null, weapon: ["weapon"], equipment: ["equipment"], consumable: ["consumable"], outros: ["loot", "tool", "container"] };
    const filtro = this.filtroItens.toLowerCase();
    const tipos = TIPOS[this.tipoItens];
    const itens = actor.items.filter(i => ["weapon", "equipment", "consumable", "loot", "tool", "container"].includes(i.type)
      && (!tipos || tipos.includes(i.type)) && (!filtro || i.name.toLowerCase().includes(filtro)))
      .sort((a, b) => (b.system.equipped ? 1 : 0) - (a.system.equipped ? 1 : 0) || a.name.localeCompare(b.name));
    const cur = actor.system.currency ?? {};
    const enc = actor.system.attributes?.encumbrance;
    const lista = itens.map(i => {
      const sys = i.system;
      const equipavel = "equipped" in sys && i.type !== "consumable" && i.type !== "loot";
      const usar = atividadesDe(i).length;
      const aberto = this.abertos.has(`item:${i.id}`);
      return `<div class="shv-cel-item ${sys.equipped ? "equipado" : ""}">
        <button type="button" class="topo" data-acao="abrir" data-chave="item:${i.id}">
          <img src="${esc(i.img)}" alt="" width="32" height="32" loading="lazy" decoding="async">
          <span class="txt"><b>${esc(i.name)}</b><small>${esc([usosTxt(sys.uses), sys.weight?.value ? `${sys.weight.value} ${sys.weight.units ?? "lb"}` : ""].filter(Boolean).join(" · "))}</small></span>
          ${sys.quantity > 1 || i.type === "consumable" ? `<span class="qtd">×${sys.quantity ?? 1}</span>` : ""}</button>
        <div class="bts">
          ${i.type === "consumable" || i.type === "loot" ? `<button type="button" data-acao="qtd" data-item="${i.id}" data-delta="-1">−</button><button type="button" data-acao="qtd" data-item="${i.id}" data-delta="1">+</button>` : ""}
          ${equipavel ? `<button type="button" data-acao="equipar" data-item="${i.id}" class="${sys.equipped ? "ligado" : ""}" aria-label="${esc(loc("SHV.Cel.Equipar"))}"><i class="fa-solid fa-shirt"></i></button>` : ""}
          ${enigmaDoItem(i) ? `<button type="button" data-acao="enigma" data-item="${i.id}" class="bom"><i class="fa-solid fa-puzzle-piece"></i> ${esc(loc("SHV.Cel.Examinar"))}</button>`
            : usar ? `<button type="button" data-acao="usar" data-item="${i.id}" class="bom">${esc(loc("SHV.Cel.Usar"))}</button>` : ""}
        </div>
        ${aberto ? `<div class="desc" data-desc="${i.id}">…</div>` : ""}</div>`;
    }).join("");
    queueMicrotask(() => this._descricoes(actor));
    return `<div class="shv-cel-cartao shv-cel-moedas">${["pp", "gp", "ep", "sp", "cp"].map(k => `<span><small>${k.toUpperCase()}</small><b>${cur[k] ?? 0}</b></span>`).join("")}
        ${enc ? `<span class="carga"><small>${esc(loc("SHV.Cel.Carga"))}</small><b>${Math.round(enc.value ?? 0)}/${enc.max ?? "—"}</b></span>` : ""}</div>
      <div class="shv-cel-filtro"><input type="search" data-campo="filtroItens" value="${esc(this.filtroItens)}" placeholder="${esc(loc("SHV.Cel.Buscar"))}">
        <select data-campo="tipoItens">${Object.keys(TIPOS).map(t => `<option value="${t}" ${t === this.tipoItens ? "selected" : ""}>${esc(loc(`SHV.Cel.Tipo_${t}`))}</option>`).join("")}</select></div>
      ${lista || `<p class="shv-cel-vazio">${esc(loc("SHV.Cel.SemItens"))}</p>`}`;
  }

  /** Descrições só de itens abertos, enriquecidas sob demanda (o resto não custa nada). */
  async _descricoes(actor) {
    for (const el of this.conteudo.querySelectorAll("[data-desc]")) {
      const item = actor.items.get(el.dataset.desc);
      if (!item) continue;
      const TE = foundry.applications?.ux?.TextEditor?.implementation ?? globalThis.TextEditor;
      const html = await TE?.enrichHTML?.(item.system.description?.value ?? "", { rollData: item.getRollData?.(), relativeTo: item })
        ?? item.system.description?.value ?? "";
      el.innerHTML = html || "—";
    }
  }

  _html_dados() {
    const d = this.dados;
    const formula = this.formulaDados();
    return `<div class="shv-cel-dados">${[4, 6, 8, 10, 12, 20, 100].map(f => `<button type="button" data-acao="dado" data-faces="${f}" class="${d[f] ? "ligado" : ""}">
        <i class="fa-solid fa-dice-${f === 20 ? "d20" : f === 6 ? "d6" : "d20"}"></i><b>d${f}</b>${d[f] ? `<span class="n">${d[f]}</span>` : ""}</button>`).join("")}</div>
      <div class="shv-cel-cartao shv-cel-mod"><span>${esc(loc("SHV.Cel.Modificador"))}</span>
        <button type="button" data-acao="mod" data-delta="-1">−</button><b>${sinal(d.mod)}</b><button type="button" data-acao="mod" data-delta="1">+</button></div>
      <div class="shv-cel-modo">${[[-1, "SHV.Cel.Desvantagem"], [0, "SHV.Cel.Normal"], [1, "SHV.Cel.Vantagem"]].map(([v, k]) =>
        `<button type="button" data-acao="modo" data-modo="${v}" class="${d.modo === v ? "ligado" : ""}">${esc(loc(k))}</button>`).join("")}</div>
      <div class="shv-cel-formula"><code>${esc(formula || "—")}</code></div>
      <div class="shv-cel-descansos"><button type="button" data-acao="limpar-dados">${esc(loc("SHV.Cel.Limpar"))}</button>
        <button type="button" data-acao="rolar-dados" class="bom" ${formula ? "" : "disabled"}><i class="fa-solid fa-dice"></i> ${esc(loc("SHV.Cel.Rolar"))}</button></div>`;
  }

  formulaDados() {
    const d = this.dados;
    const partes = [];
    for (const f of [20, 100, 12, 10, 8, 6, 4]) {
      if (!d[f]) continue;
      if (f === 20 && d.modo && d[f] === 1) partes.push(d.modo > 0 ? "2d20kh" : "2d20kl");
      else partes.push(`${d[f]}d${f}`);
    }
    if (!partes.length) return "";
    return partes.join(" + ") + (d.mod ? ` ${d.mod > 0 ? "+" : "-"} ${Math.abs(d.mod)}` : "");
  }

  _htmlMapa() {
    const b = (acao, icone, extra = "") => `<button type="button" data-acao="${acao}" ${extra}><i class="fa-solid ${icone}"></i></button>`;
    return `<div class="shv-cel-mapa-linha">${b("zoom", "fa-magnifying-glass-minus", 'data-delta="-1"')}${b("centralizar", "fa-location-crosshairs")}${b("zoom", "fa-magnifying-glass-plus", 'data-delta="1"')}
        ${b("abrir", "fa-crosshairs", 'data-chave="mirar-mapa"')}</div>
      ${this.abertos.has("mirar-mapa") ? `<div class="shv-cel-chips todas">${this._tokensProximos().map(t => `<button type="button" class="chip ${t.alvo ? "ligado" : ""}" data-acao="mirar" data-token="${t.id}">${esc(t.name)} <small>${t.distancia}</small></button>`).join("")}</div>` : ""}
      <div class="shv-cel-dpad">
        ${b("mover", "fa-arrow-up-long", 'data-dx="-1" data-dy="-1" class="diag"')}${b("mover", "fa-arrow-up", 'data-dx="0" data-dy="-1"')}${b("mover", "fa-arrow-up-long", 'data-dx="1" data-dy="-1" class="diag"')}
        ${b("mover", "fa-arrow-left", 'data-dx="-1" data-dy="0"')}<span></span>${b("mover", "fa-arrow-right", 'data-dx="1" data-dy="0"')}
        ${b("mover", "fa-arrow-down-long", 'data-dx="-1" data-dy="1" class="diag"')}${b("mover", "fa-arrow-down", 'data-dx="0" data-dy="1"')}${b("mover", "fa-arrow-down-long", 'data-dx="1" data-dy="1" class="diag"')}
      </div>`;
  }

  /* ---------------- Chat ---------------- */

  async _renderChat() {
    if (!this.conteudo.querySelector(".shv-cel-chat")) {
      this.conteudo.innerHTML = `<ol class="shv-cel-chat"></ol>
        <div class="shv-cel-enviar"><textarea rows="1" data-campo="chat" placeholder="${esc(loc("SHV.Cel.Mensagem"))}"></textarea>
        <button type="button" data-acao="enviar" class="bom" aria-label="${esc(loc("SHV.Cel.Enviar"))}"><i class="fa-solid fa-paper-plane"></i></button></div>`;
      this.chatNos.clear();
    }
    const ol = this.conteudo.querySelector(".shv-cel-chat");
    const msgs = (game.messages?.contents ?? []).filter(m => m.visible !== false).slice(-MAX_CHAT);
    for (const m of msgs) if (!this.chatNos.has(m.id)) await this.adicionarMensagem(m, false);
    ol.lastElementChild?.scrollIntoView?.({ block: "end" });
  }

  async adicionarMensagem(msg, rolar = true) {
    const ol = this.conteudo?.querySelector(".shv-cel-chat");
    if (!ol || this.aba !== "chat") return;
    let no;
    try {
      // o HTML do próprio Foundry: os botões do dnd5e/MidiQOL continuam funcionando
      no = await msg.renderHTML?.() ?? null;
    } catch (err) {
      console.warn(`${MODULE_ID} | chat`, err);
    }
    if (!no) {
      no = document.createElement("li");
      no.className = "chat-message message";
      no.innerHTML = `<header><b>${esc(msg.alias ?? msg.speaker?.alias ?? "")}</b></header><div class="message-content">${msg.content ?? ""}</div>`;
    }
    const antigo = this.chatNos.get(msg.id);
    if (antigo?.isConnected) antigo.replaceWith(no);
    else ol.append(no);
    this.chatNos.set(msg.id, no);
    while (ol.children.length > MAX_CHAT) {
      const primeiro = ol.firstElementChild;
      for (const [k, v] of this.chatNos) if (v === primeiro) this.chatNos.delete(k);
      primeiro.remove();
    }
    if (rolar) no.scrollIntoView?.({ block: "end", behavior: "smooth" });
  }

  removerMensagem(id) {
    this.chatNos.get(id)?.remove();
    this.chatNos.delete(id);
  }

  /* ---------------- Eventos ---------------- */

  _mudanca(ev) {
    const campo = ev.target.dataset?.campo;
    if (!campo) return;
    if (campo === "todasMagias") this.todasMagias = ev.target.checked;
    else if (campo === "tipoItens") this.tipoItens = ev.target.value;
    else return;
    this.render(false);
  }

  _digitando(ev) {
    if (ev.target.dataset?.campo !== "filtroItens") return;
    this.filtroItens = ev.target.value;
    clearTimeout(this._busca);
    this._busca = setTimeout(() => {
      this.render(false);
      const inp = this.conteudo.querySelector("[data-campo=filtroItens]");
      inp?.focus();
      inp?.setSelectionRange?.(inp.value.length, inp.value.length);
    }, 180);
  }

  _tecla(ev) {
    if (ev.target.dataset?.campo === "chat" && ev.key === "Enter" && !ev.shiftKey) {
      ev.preventDefault();
      this._enviar();
    }
  }

  async _enviar() {
    const ta = this.conteudo.querySelector("[data-campo=chat]");
    const txt = ta?.value?.trim();
    if (!txt) return;
    ta.value = "";
    if (typeof ui.chat?.processMessage === "function") await ui.chat.processMessage(txt);
    else await ChatMessage.create({ content: esc(txt), speaker: ChatMessage.getSpeaker({ actor: this.actor }) });
  }

  async _clique(ev) {
    const btn = ev.target.closest("button[data-aba], button[data-acao]");
    if (!btn || btn.disabled) return;
    if (btn.dataset.aba) return this.trocarAba(btn.dataset.aba);
    const actor = this.actor;
    const ds = btn.dataset;
    const valorHP = () => Math.max(0, Number(this.conteudo.querySelector(".shv-cel-hp-valor")?.value) || 0);
    try {
      switch (ds.acao) {
        case "classico": return this.alternarClassico(true);
        case "trocar-ator": return this._trocarAtor();
        case "abrir":
          this.abertos.has(ds.chave) ? this.abertos.delete(ds.chave) : this.abertos.add(ds.chave);
          return this.render(false);
        case "teste": return actor.rollAbilityCheck({ ability: ds.atr });
        case "resist": return actor.rollSavingThrow({ ability: ds.atr });
        case "pericia": return actor.rollSkill({ skill: ds.pericia });
        case "morte": return actor.rollDeathSave();
        case "iniciativa": return actor.rollInitiativeDialog?.() ?? actor.rollInitiative?.({ createCombatants: true });
        case "curto": return actor.shortRest();
        case "longo": return actor.longRest();
        case "dano": { const v = valorHP(); if (v) await actor.applyDamage(v); return; }
        case "cura": { const v = valorHP(); if (v) await actor.applyDamage([{ value: v, type: "healing" }]); return; }
        case "temp": { const v = valorHP(); if (v) await actor.applyTempHP?.(v); return; }
        case "inspiracao": return actor.update({ "system.attributes.inspiration": !actor.system.attributes.inspiration });
        case "exaustao": {
          const n = Math.max(0, Math.min(6, Number(actor.system.attributes.exhaustion ?? 0) + Number(ds.delta)));
          return actor.update({ "system.attributes.exhaustion": n });
        }
        case "status": return actor.toggleStatusEffect(ds.status);
        case "usar": return this._usar(actor, ds.item, ds.ativ);
        case "enigma": return abrirEnigmaDoItem(actor.items.get(ds.item));
        case "grimorio": return abrirGrimorio(actor);
        case "filtro-acoes": this.filtroAcoes = ds.grupo; this.conteudo.scrollTop = 0; return this.render(false);
        case "preparar": {
          const sp = actor.items.get(ds.item);
          return sp?.update({ "system.prepared": Number(sp.system.prepared ?? 0) ? 0 : 1 });
        }
        case "equipar": {
          const it = actor.items.get(ds.item);
          return it?.update({ "system.equipped": !it.system.equipped });
        }
        case "qtd": {
          const it = actor.items.get(ds.item);
          return it?.update({ "system.quantity": Math.max(0, Number(it.system.quantity ?? 0) + Number(ds.delta)) });
        }
        case "fim-turno": return game.combat?.nextTurn();
        case "mirar": case "desmirar": {
          const t = canvas.tokens?.get(ds.token);
          if (t) t.setTarget(!t.isTargeted, { releaseOthers: false, groupSelection: true });
          return this.agendar();
        }
        case "dado": this.dados[ds.faces] = (this.dados[ds.faces] + 1) % 11; return this.render(false);
        case "mod": this.dados.mod = Math.max(-20, Math.min(20, this.dados.mod + Number(ds.delta))); return this.render(false);
        case "modo": this.dados.modo = Number(ds.modo); return this.render(false);
        case "limpar-dados": Object.assign(this.dados, { 4: 0, 6: 0, 8: 0, 10: 0, 12: 0, 20: 0, 100: 0, mod: 0, modo: 0 }); return this.render(false);
        case "rolar-dados": {
          const f = this.formulaDados();
          if (!f) return;
          const r = await new Roll(f).evaluate();
          return r.toMessage({ speaker: ChatMessage.getSpeaker({ actor }) });
        }
        case "enviar": return this._enviar();
        case "mover": return this._mover(Number(ds.dx), Number(ds.dy));
        case "centralizar": {
          const t = this._meuToken();
          if (t) { t.control?.({ releaseOthers: true }); return canvas.animatePan({ x: t.center.x, y: t.center.y, duration: 250 }); }
          return;
        }
        case "zoom": {
          const s = canvas.stage?.scale?.x ?? 1;
          return canvas.animatePan({ scale: Math.max(0.25, Math.min(3, s * (Number(ds.delta) > 0 ? 1.25 : 0.8))), duration: 150 });
        }
      }
    } catch (err) {
      console.error(`${MODULE_ID} | celular`, err);
      ui.notifications?.error(err.message ?? String(err));
    }
  }

  async _usar(actor, itemId, ativId) {
    const item = actor.items.get(itemId);
    if (!item) return;
    if (enigmaDoItem(item)) return abrirEnigmaDoItem(item);
    const activity = ativId ? item.system.activities?.get?.(ativId) : null;
    if (activity) return activity.use({}, {}, {});
    return item.use?.({}, {}, {}) ?? atividadesDe(item)[0]?.use({}, {}, {});
  }

  async _mover(dx, dy) {
    const t = this._meuToken();
    if (!t) return ui.notifications?.warn(loc("SHV.Cel.SemToken"));
    if (!t.controlled) t.control({ releaseOthers: true });
    const layer = canvas.tokens;
    if (typeof layer.moveMany === "function") return layer.moveMany({ dx, dy, ids: [t.id] });
    const g = canvas.grid.size;
    return t.document.update({ x: t.document.x + dx * g, y: t.document.y + dy * g });
  }

  async _trocarAtor() {
    const lista = atoresDoJogador();
    const atual = this.actor;
    const i = lista.findIndex(a => a.id === atual?.id);
    const prox = lista[(i + 1) % lista.length];
    if (!prox) return;
    await game.settings.set(MODULE_ID, "celularAtor", prox.id);
    this.render(true);
  }

  /* ---------------- Ganchos ---------------- */

  ligarGanchos() {
    const on = (h, f) => this._hooks.push([h, Hooks.on(h, f)]);
    const doAtor = doc => {
      const a = this.actor;
      return a && (doc === a || doc?.parent === a || doc?.actor === a);
    };
    on("updateActor", a => { if (doAtor(a)) this.agendar(true); });
    for (const h of ["createItem", "updateItem", "deleteItem", "createActiveEffect", "updateActiveEffect", "deleteActiveEffect"]) {
      on(h, d => { if (doAtor(d) || doAtor(d?.parent)) this.agendar(true); });
    }
    on("targetToken", user => { if (user === game.user && ["acoes", "magias", "mapa"].includes(this.aba)) this.agendar(); });
    on("controlToken", () => { if (this.aba === "mapa") this.agendar(); });
    for (const h of ["updateCombat", "deleteCombat", "createCombatant"]) on(h, () => { if (this.aba === "acoes") this.agendar(); });
    for (const h of ganchosSpellbook) on(h, () => { if (this.aba === "magias") this.agendar(true); });
    on("createChatMessage", m => this.adicionarMensagem(m));
    on("updateChatMessage", m => { if (this.chatNos.has(m.id)) this.adicionarMensagem(m, false); });
    on("deleteChatMessage", m => this.removerMensagem(m.id));
  }

  desmontar() {
    for (const [h, id] of this._hooks) Hooks.off(h, id);
    this._hooks = [];
    this.el?.remove();
    this.fab?.remove();
    document.body.classList.remove("shv-celular-painel", "shv-celular-classico", "shv-cel-mapa");
    mapaDesenhando(true);
  }
}

/* -------------------------------------------- */
/*  Registro                                    */
/* -------------------------------------------- */

let painel = null;

function metaViewport() {
  let m = document.querySelector("meta[name=viewport]");
  if (!m) {
    m = document.createElement("meta");
    m.name = "viewport";
    document.head.append(m);
  }
  m.content = "width=device-width, initial-scale=1, viewport-fit=cover, interactive-widget=resizes-content";
}

export function registrarCelular() {
  if (!celularAtivo()) {
    // modo desligado: devolve os ajustes do core que o modo tinha mudado neste aparelho
    Hooks.once("ready", () => restaurarAjustesCore());
    return false;
  }
  document.body.classList.add("shv-celular");
  aplicarVisual();
  metaViewport();
  Hooks.on("canvasConfig", configurarCanvas);
  Hooks.once("ready", async () => {
    await aplicarAjustesCore();
    painel = new PainelCelular();
    painel.montar();
    painel.ligarGanchos();
  });
  // ao entrar numa cena nova, o mapa só desenha se a aba Mapa (ou a interface completa) estiver aberta
  Hooks.on("canvasReady", () => {
    if (painel && !painel.classico) mapaDesenhando(painel.aba === "mapa");
  });
  return true;
}

export const apiCelular = {
  painel: () => painel,
  abrir: aba => painel?.trocarAba(aba),
  classico: ligar => painel?.alternarClassico(ligar),
  ativo: celularAtivo
};
