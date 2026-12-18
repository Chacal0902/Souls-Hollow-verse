/**
 * Fases de chefe.
 *
 * Cada ator pode carregar em flags["souls-hollow-verse"].fases uma lista de fases:
 *   { modo: "padrao"|"auto"|"confirmar"|"manual"|"desligado", lista: [Fase] }
 * Fase:
 *   { id, nome, desc, anuncio,
 *     gatilho: { tipo: "pv", pct } | { tipo: "zero" } | { tipo: "manual" },
 *     curar: "nenhum" | "total" | <número em %>,
 *     tipo: "alterar" | "substituir" | "ator",
 *     update: { "system.x.y": valor, ... }       // alterar: mudanças pontuais
 *     criar: [ItemData], remover: [nome], efeitos: [ActiveEffectData],
 *     dados: { name, img, system, items, effects } // substituir: ficha inteira guardada
 *     ator: "Compendium...Actor.id" | "Actor.id"   // ator: troca pela ficha de outro ator
 *     token: { img, escala, tamanho, nome } }
 *
 * O estado fica em flags["souls-hollow-verse"].faseEstado = { atual, pendente, ignoradas, historico }.
 * Só o mestre ativo detecta gatilhos e aplica as mudanças; os outros clientes não fazem nada.
 */
import { MODULE_ID, loc, setting } from "./constantes.js";

const F = "fases";
const E = "faseEstado";
const travas = new Set();
const esc = s => (foundry.utils.escapeHTML ?? (x => x))(String(s ?? ""));

const TAMANHO_GRADE = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };

/* -------------------------------------------- */
/*  Leitura                                     */
/* -------------------------------------------- */

export function dadosFases(actor) {
  const d = actor?.getFlag(MODULE_ID, F);
  return d && Array.isArray(d.lista) ? d : { modo: "padrao", lista: [] };
}

export function estadoFases(actor) {
  return foundry.utils.mergeObject({ atual: 0, pendente: null, ignoradas: [], historico: [] },
    actor?.getFlag(MODULE_ID, E) ?? {}, { inplace: false });
}

export function modoFases(actor) {
  const m = dadosFases(actor).modo;
  return !m || m === "padrao" ? (setting("fasesModo") ?? "confirmar") : m;
}

function pctPV(actor) {
  const hp = actor.system?.attributes?.hp;
  if (!hp?.max) return 100;
  return Math.max(0, (hp.value ?? 0) * 100 / hp.max);
}

function gatilhoAtingido(actor, fase) {
  const g = fase?.gatilho ?? {};
  const hp = actor.system?.attributes?.hp;
  if (!hp) return false;
  if (g.tipo === "zero") return (hp.value ?? 0) <= 0;
  if (g.tipo === "pv") return (hp.value ?? 0) > 0 ? pctPV(actor) <= Number(g.pct ?? 50) : true;
  return false;
}

/* -------------------------------------------- */
/*  Detecção                                    */
/* -------------------------------------------- */

async function verificar(actor) {
  if (!game.users.activeGM?.isSelf || !actor) return;
  const dados = dadosFases(actor);
  if (!dados.lista.length) return;
  const modo = modoFases(actor);
  if (modo === "desligado" || modo === "manual") return;
  const est = estadoFases(actor);
  const fase = dados.lista[est.atual];
  if (!fase) return;
  const chave = actor.uuid;
  if (travas.has(chave)) return;

  // Fase ignorada volta a valer quando o PV sobe acima do gatilho.
  if (est.ignoradas.includes(fase.id) && !gatilhoAtingido(actor, fase)) {
    await actor.setFlag(MODULE_ID, E, { ...est, ignoradas: est.ignoradas.filter(i => i !== fase.id) });
    return;
  }
  if (!gatilhoAtingido(actor, fase) || est.ignoradas.includes(fase.id)) return;
  if (est.pendente === fase.id) return;

  travas.add(chave);
  try {
    if (modo === "auto") await iniciarFase(actor, est.atual);
    else await pedirConfirmacao(actor, est.atual);
  } finally {
    travas.delete(chave);
  }
}

function aoAtualizarAtor(actor, mudanca, opcoes) {
  if (opcoes?.shvFase) return;
  if (!foundry.utils.hasProperty(mudanca, "system.attributes.hp")) return;
  verificar(actor);
}

function aoAtualizarToken(token, mudanca, opcoes) {
  if (opcoes?.shvFase || token.actorLink) return;
  if (!foundry.utils.hasProperty(mudanca, "delta.system.attributes.hp")) return;
  verificar(token.actor);
}

/* -------------------------------------------- */
/*  Pedido de confirmação ao mestre             */
/* -------------------------------------------- */

async function pedirConfirmacao(actor, idx) {
  const fase = dadosFases(actor).lista[idx];
  const est = estadoFases(actor);
  await actor.setFlag(MODULE_ID, E, { ...est, pendente: fase.id });
  const content = `
    <div class="shv-fase-pedido" data-actor="${actor.uuid}" data-idx="${idx}">
      <header><i class="fa-solid fa-skull"></i> <strong>${esc(actor.name)}</strong></header>
      <p>${loc("SHV.Fases.Pedido", { fase: esc(fase.nome), pv: Math.round(pctPV(actor)) })}</p>
      ${fase.desc ? `<p class="shv-fase-desc">${esc(fase.desc)}</p>` : ""}
      <div class="shv-fase-botoes">
        <button type="button" data-shv-fase="iniciar"><i class="fa-solid fa-play"></i> ${loc("SHV.Fases.Iniciar")}</button>
        <button type="button" data-shv-fase="ignorar"><i class="fa-solid fa-xmark"></i> ${loc("SHV.Fases.Ignorar")}</button>
      </div>
    </div>`;
  await ChatMessage.create({
    content, whisper: game.users.filter(u => u.isGM).map(u => u.id),
    speaker: { alias: loc("SHV.Fases.Titulo") }, flags: { [MODULE_ID]: { fasePedido: true } }
  });
  ui.notifications.info(loc("SHV.Fases.AvisoPedido", { nome: actor.name, fase: fase.nome }));
}

function aoRenderizarMensagem(msg, html) {
  const root = html instanceof HTMLElement ? html : html?.[0];
  const caixa = root?.querySelector(".shv-fase-pedido");
  if (!caixa) return;
  if (!game.user.isGM) {
    caixa.querySelector(".shv-fase-botoes")?.remove();
    return;
  }
  caixa.querySelectorAll("[data-shv-fase]").forEach(b => b.addEventListener("click", async ev => {
    ev.preventDefault();
    const actor = await fromUuid(caixa.dataset.actor);
    if (!actor) return ui.notifications.warn(loc("SHV.Fases.SemAtor"));
    const idx = Number(caixa.dataset.idx);
    const est = estadoFases(actor);
    if (est.atual !== idx) return ui.notifications.warn(loc("SHV.Fases.JaResolvida"));
    if (b.dataset.shvFase === "iniciar") await iniciarFase(actor, idx);
    else {
      const id = dadosFases(actor).lista[idx]?.id;
      await actor.setFlag(MODULE_ID, E, { ...est, pendente: null, ignoradas: [...new Set([...est.ignoradas, id])] });
    }
    caixa.querySelector(".shv-fase-botoes").innerHTML =
      `<em>${b.dataset.shvFase === "iniciar" ? loc("SHV.Fases.Iniciada") : loc("SHV.Fases.Ignorada")}</em>`;
    await msg.update({ content: caixa.outerHTML });
  }));
}

/* -------------------------------------------- */
/*  Aplicar e desfazer                          */
/* -------------------------------------------- */

function retrato(actor) {
  const t = actor.isToken ? actor.token : actor.prototypeToken;
  return {
    name: actor.name, img: actor.img,
    system: actor.toObject().system,
    items: actor.items.map(i => i.toObject()),
    effects: actor.effects.map(e => e.toObject()),
    token: { img: t?.texture?.src, escala: t?.texture?.scaleX ?? 1, w: t?.width, h: t?.height, nome: t?.name }
  };
}

function tokensDo(actor) {
  if (actor.isToken) return [actor.token];
  return actor.getActiveTokens(false, true);
}

async function trocarEmbutidos(actor, tipo, novos) {
  const atuais = (tipo === "Item" ? actor.items : actor.effects).map(d => d.id);
  if (atuais.length) await actor.deleteEmbeddedDocuments(tipo, atuais, { shvFase: true });
  if (novos?.length) await actor.createEmbeddedDocuments(tipo, novos, { keepId: true, shvFase: true });
}

async function aplicarFicha(actor, ficha) {
  // Diferença campo a campo: funciona igual para atores ligados e tokens não ligados.
  const upd = { system: foundry.utils.diffObject(actor.toObject().system, ficha.system ?? {}) };
  if (ficha.name) upd.name = ficha.name;
  if (ficha.img) upd.img = ficha.img;
  await actor.update(upd, { shvFase: true });
  await trocarEmbutidos(actor, "Item", ficha.items ?? []);
  await trocarEmbutidos(actor, "ActiveEffect", ficha.effects ?? []);
}

async function fichaDeAtor(uuid) {
  const fonte = await fromUuid(uuid);
  if (!fonte) throw new Error(loc("SHV.Fases.SemAtor"));
  const d = fonte.toObject();
  for (const i of d.items ?? []) delete i._stats;
  return { name: d.name, img: d.img, system: d.system, items: d.items ?? [], effects: d.effects ?? [],
    tokenImg: d.prototypeToken?.texture?.src, tokenTam: d.system?.traits?.size };
}

async function ajustarTokens(actor, fase, ficha) {
  const t = fase.token ?? {};
  const tam = t.tamanho ?? ficha?.tokenTam ?? fase.update?.["system.traits.size"];
  const img = t.img ?? ficha?.tokenImg;
  for (const tok of tokensDo(actor)) {
    const upd = {};
    if (img) upd["texture.src"] = img;
    if (t.escala) Object.assign(upd, { "texture.scaleX": t.escala, "texture.scaleY": t.escala });
    if (tam && TAMANHO_GRADE[tam]) Object.assign(upd, { width: TAMANHO_GRADE[tam], height: TAMANHO_GRADE[tam] });
    const nome = t.nome ?? fase.nome_ator ?? ficha?.name;
    if (nome) upd.name = nome;
    if (Object.keys(upd).length) await tok.update(upd, { shvFase: true });
  }
}

async function restaurarTokens(actor, r) {
  for (const tok of tokensDo(actor)) {
    const upd = {};
    if (r.token?.img) upd["texture.src"] = r.token.img;
    if (r.token?.escala) Object.assign(upd, { "texture.scaleX": r.token.escala, "texture.scaleY": r.token.escala });
    if (r.token?.w) Object.assign(upd, { width: r.token.w, height: r.token.h });
    if (r.token?.nome) upd.name = r.token.nome;
    if (Object.keys(upd).length) await tok.update(upd, { shvFase: true });
  }
}

async function curarPara(actor, curar, pctAntes, gatilho) {
  const hp = actor.system.attributes.hp;
  let valor = hp.value;
  if (curar === "total" || (curar === "nenhum" && gatilho === "zero")) valor = hp.max;
  else if (curar === "nenhum") valor = Math.round(hp.max * pctAntes);
  else if (typeof curar === "number" || /^\d+$/.test(String(curar))) valor = Math.ceil(hp.max * Number(curar) / 100);
  valor = Math.max(1, Math.min(hp.max, valor));
  await actor.update({ "system.attributes.hp.value": valor, "system.attributes.hp.temp": 0 }, { shvFase: true });
}

async function limparMorte(actor) {
  for (const s of ["dead", "unconscious", "incapacitated"]) {
    if (actor.statuses?.has(s)) await actor.toggleStatusEffect(s, { active: false });
  }
  for (const c of game.combats?.contents ?? []) {
    for (const cb of c.combatants) {
      if (cb.actor === actor && cb.defeated) await cb.update({ defeated: false });
    }
  }
}

/** Inicia a fase de índice idx (por padrão a próxima). */
export async function iniciarFase(actor, idx) {
  if (!actor) return;
  if (!game.user.isGM) return ui.notifications.warn(loc("SHV.Fases.SoMestre"));
  const dados = dadosFases(actor);
  const est = estadoFases(actor);
  idx ??= est.atual;
  const fase = dados.lista[idx];
  if (!fase) return ui.notifications.warn(loc("SHV.Fases.SemFase"));

  const r = retrato(actor);
  const hpAntes = actor.system.attributes.hp;
  const pctAntes = hpAntes.max ? hpAntes.value / hpAntes.max : 1;
  let ficha = null;

  if (fase.tipo === "ator" && fase.ator) {
    ficha = await fichaDeAtor(fase.ator);
    if (fase.nome_ator) ficha.name = fase.nome_ator;
    await aplicarFicha(actor, ficha);
  } else if (fase.tipo === "substituir" && fase.dados) {
    ficha = foundry.utils.deepClone(fase.dados);
    await aplicarFicha(actor, ficha);
  } else {
    const upd = foundry.utils.deepClone(fase.update ?? {});
    if (fase.nome_ator) upd.name = fase.nome_ator;
    if (fase.img) upd.img = fase.img;
    if (Object.keys(upd).length) await actor.update(upd, { shvFase: true });
    const remover = new Set((fase.remover ?? []).map(n => n.toLowerCase()));
    const apagar = actor.items.filter(i => remover.has(i.name.toLowerCase())).map(i => i.id);
    if (apagar.length) await actor.deleteEmbeddedDocuments("Item", apagar, { shvFase: true });
    const novos = (fase.criar ?? []).map(i => {
      const d = foundry.utils.deepClone(i);
      delete d._id;
      return d;
    });
    if (novos.length) await actor.createEmbeddedDocuments("Item", novos, { shvFase: true });
    const efs = (fase.efeitos ?? []).map(e => {
      const d = foundry.utils.deepClone(e);
      delete d._id;
      d.origin ??= actor.uuid;
      foundry.utils.setProperty(d, `flags.${MODULE_ID}.fase`, fase.id);
      return d;
    });
    if (efs.length) await actor.createEmbeddedDocuments("ActiveEffect", efs, { shvFase: true });
  }

  // PV: por padrão, troca de ficha cura por completo; alteração mantém a proporção.
  await curarPara(actor, fase.curar ?? (ficha ? "total" : "nenhum"), pctAntes, fase.gatilho?.tipo);

  // Resistências e ações lendárias voltam ao máximo.
  const res = actor.system.resources ?? {};
  const upRes = {};
  if (res.legact?.max) upRes["system.resources.legact.spent"] = 0;
  if (res.legres?.max && fase.restaurar_lendarias !== false) upRes["system.resources.legres.spent"] = 0;
  if (Object.keys(upRes).length) await actor.update(upRes, { shvFase: true });

  await limparMorte(actor);
  await ajustarTokens(actor, fase, ficha);

  const historico = [...est.historico, r].slice(-6);
  await actor.setFlag(MODULE_ID, E, { ...est, atual: idx + 1, pendente: null, historico });
  await anunciar(actor, fase);
  Hooks.callAll("shv.faseIniciada", actor, fase, idx);
  return fase;
}

/** Volta ao estado de antes da última fase. */
export async function desfazerFase(actor) {
  if (!game.user.isGM) return;
  const est = estadoFases(actor);
  const r = est.historico.at(-1);
  if (!r) return ui.notifications.warn(loc("SHV.Fases.NadaDesfazer"));
  await aplicarFicha(actor, r);
  await restaurarTokens(actor, r);
  await actor.setFlag(MODULE_ID, E, { ...est, atual: Math.max(0, est.atual - 1), pendente: null,
    historico: est.historico.slice(0, -1) });
  ui.notifications.info(loc("SHV.Fases.Desfeita", { nome: actor.name }));
}

/** Volta para a ficha base (antes de qualquer fase) e zera o estado. */
export async function reiniciarFases(actor) {
  if (!game.user.isGM) return;
  const est = estadoFases(actor);
  const r = est.historico[0];
  if (r) {
    await aplicarFicha(actor, r);
    await restaurarTokens(actor, r);
  }
  await actor.unsetFlag(MODULE_ID, E);
}

async function anunciar(actor, fase) {
  if (setting("fasesAnuncio") === false) return;
  const tok = tokensDo(actor)[0];
  const img = tok?.texture?.src ?? actor.img;
  const content = `
    <div class="shv-fase-banner">
      <img src="${esc(img)}" alt="">
      <div>
        <span class="shv-fase-kicker">${loc("SHV.Fases.NovaFase")}</span>
        <h3>${esc(fase.nome)}</h3>
        ${fase.anuncio || fase.desc ? `<p>${esc(fase.anuncio || fase.desc)}</p>` : ""}
      </div>
    </div>`;
  await ChatMessage.create({ content, speaker: ChatMessage.getSpeaker({ actor, token: tok }) });
}

/* -------------------------------------------- */
/*  Editor de fases                             */
/* -------------------------------------------- */

const { ApplicationV2 } = foundry.applications.api;

export class EditorFases extends ApplicationV2 {
  static DEFAULT_OPTIONS = {
    classes: ["shv-fases-editor"],
    tag: "form",
    window: { title: "SHV.Fases.Titulo", icon: "fa-solid fa-skull", resizable: true },
    position: { width: 640, height: "auto" },
    form: { handler: EditorFases.#salvar, closeOnSubmit: false, submitOnChange: true },
    actions: {
      iniciar: EditorFases.#iniciar, remover: EditorFases.#remover, desfazer: EditorFases.#desfazer,
      reiniciar: EditorFases.#reiniciar, nova: EditorFases.#nova, capturar: EditorFases.#capturar,
      subir: EditorFases.#subir
    }
  };

  constructor(actor, options = {}) {
    super({ id: `shv-fases-${actor.uuid.replaceAll(".", "-")}`, ...options });
    this.actor = actor;
  }

  get title() {
    return `${loc("SHV.Fases.Titulo")}: ${this.actor.name}`;
  }

  async _prepareContext() {
    return { dados: dadosFases(this.actor), est: estadoFases(this.actor), modo: modoFases(this.actor) };
  }

  async _renderHTML({ dados, est }) {
    const opt = (v, l, s) => `<option value="${v}"${s ? " selected" : ""}>${esc(l)}</option>`;
    const modos = ["padrao", "auto", "confirmar", "manual", "desligado"];
    const curas = { nenhum: loc("SHV.Fases.CurarNenhum"), total: loc("SHV.Fases.CurarTotal") };
    const fluxo = !!game.modules.get("storyflow-dungeons-lab")?.active;
    const linhas = dados.lista.map((f, i) => {
      const g = f.gatilho ?? {};
      const gtipo = g.tipo ?? "pv";
      const curarSel = typeof f.curar === "number" || /^\d+$/.test(String(f.curar ?? "")) ? "pct" : (f.curar ?? "");
      const estado = i < est.atual ? "feita" : i === est.atual ? "proxima" : "futura";
      const tipoTxt = loc(`SHV.Fases.Tipo.${f.tipo ?? "alterar"}`);
      return `
      <li class="shv-fase ${estado}" data-idx="${i}">
        <div class="shv-fase-topo">
          <span class="shv-fase-num">${i + 1}</span>
          <input type="text" name="lista.${i}.nome" value="${esc(f.nome)}">
          <span class="shv-fase-tipo" data-tooltip="${esc(f.ator ?? "")}">${esc(tipoTxt)}</span>
          <a data-action="subir" data-idx="${i}" data-tooltip="${loc("SHV.Fases.Subir")}"><i class="fa-solid fa-arrow-up"></i></a>
          <a data-action="iniciar" data-idx="${i}" data-tooltip="${loc("SHV.Fases.IniciarAgora")}"><i class="fa-solid fa-play"></i></a>
          <a data-action="remover" data-idx="${i}" data-tooltip="${loc("SHV.Fases.Remover")}"><i class="fa-solid fa-trash"></i></a>
        </div>
        <div class="shv-fase-campos">
          <label>${loc("SHV.Fases.Gatilho")}
            <select name="lista.${i}.gatilho.tipo">
              ${opt("pv", loc("SHV.Fases.GatilhoPV"), gtipo === "pv")}
              ${opt("zero", loc("SHV.Fases.GatilhoZero"), gtipo === "zero")}
              ${opt("manual", loc("SHV.Fases.GatilhoManual"), gtipo === "manual")}
            </select>
          </label>
          <label class="shv-pct">% PV <input type="number" min="1" max="99" name="lista.${i}.gatilho.pct" value="${g.pct ?? 50}" ${gtipo !== "pv" ? "disabled" : ""}></label>
          <label>${loc("SHV.Fases.Curar")}
            <select name="lista.${i}.curarModo">
              ${opt("", loc("SHV.Fases.CurarPadrao"), curarSel === "")}
              ${Object.entries(curas).map(([k, v]) => opt(k, v, curarSel === k)).join("")}
              ${opt("pct", loc("SHV.Fases.CurarPct"), curarSel === "pct")}
            </select>
          </label>
          <label class="shv-pct">% <input type="number" min="1" max="100" name="lista.${i}.curarPct" value="${curarSel === "pct" ? f.curar : 100}" ${curarSel !== "pct" ? "disabled" : ""}></label>
        </div>
        <textarea name="lista.${i}.desc" rows="2" placeholder="${loc("SHV.Fases.Descricao")}">${esc(f.desc)}</textarea>
        ${fluxo ? `<label class="shv-fase-fluxo" data-tooltip="${loc("SHV.Fases.FluxoDica")}"><i class="fa-solid fa-diagram-project"></i>
          <input type="text" name="lista.${i}.fluxo" value="${esc(f.fluxo ?? "")}" placeholder="${loc("SHV.Fases.Fluxo")}"></label>` : ""}
        ${resumoFase(f)}
      </li>`;
    }).join("");
    const div = document.createElement("div");
    div.innerHTML = `
      <div class="shv-fases-cab">
        <label>${loc("SHV.Fases.Modo")}
          <select name="modo">${modos.map(m => opt(m, loc(`SHV.Fases.Modo_${m}`), (dados.modo ?? "padrao") === m)).join("")}</select>
        </label>
        <span class="shv-fases-estado">${loc("SHV.Fases.Estado", { atual: est.atual, total: dados.lista.length })}
          ${est.pendente ? `<em>${loc("SHV.Fases.Pendente")}</em>` : ""}</span>
      </div>
      <ol class="shv-fases-lista">${linhas || `<li class="shv-vazio">${loc("SHV.Fases.Vazio")}</li>`}</ol>
      <div class="shv-fases-drop"><i class="fa-solid fa-user-plus"></i> ${loc("SHV.Fases.Soltar")}</div>
      <footer class="shv-fases-acoes">
        <button type="button" data-action="nova"><i class="fa-solid fa-plus"></i> ${loc("SHV.Fases.Nova")}</button>
        <button type="button" data-action="capturar"><i class="fa-solid fa-camera"></i> ${loc("SHV.Fases.Capturar")}</button>
        <button type="button" data-action="desfazer" ${est.historico.length ? "" : "disabled"}><i class="fa-solid fa-rotate-left"></i> ${loc("SHV.Fases.Desfazer")}</button>
        <button type="button" data-action="reiniciar"><i class="fa-solid fa-backward-fast"></i> ${loc("SHV.Fases.Reiniciar")}</button>
      </footer>`;
    return div;
  }

  _replaceHTML(result, content) {
    content.replaceChildren(...result.children);
  }

  _onRender() {
    const drop = this.element.querySelector(".shv-fases-drop");
    drop?.addEventListener("dragover", ev => ev.preventDefault());
    drop?.addEventListener("drop", ev => this.#aoSoltar(ev));
    // soltar uma página do Story Flow no campo de fluxo preenche o UUID
    for (const inp of this.element.querySelectorAll(".shv-fase-fluxo input")) {
      inp.addEventListener("dragover", ev => ev.preventDefault());
      inp.addEventListener("drop", ev => {
        ev.preventDefault();
        ev.stopPropagation();
        try {
          const d = JSON.parse(ev.dataTransfer.getData("text/plain"));
          if (d?.uuid) {
            inp.value = d.uuid;
            inp.dispatchEvent(new Event("change", { bubbles: true }));
          }
        } catch { /* ignora */ }
      });
    }
  }

  async #aoSoltar(ev) {
    ev.preventDefault();
    let data;
    try {
      data = JSON.parse(ev.dataTransfer.getData("text/plain"));
    } catch {
      return;
    }
    if (data?.type === "JournalEntryPage" && data.uuid) return ui.notifications.info(loc("SHV.Fases.FluxoSoltar"));
    if (data?.type !== "Actor" || !data.uuid) return ui.notifications.warn(loc("SHV.Fases.SoAtores"));
    const fonte = await fromUuid(data.uuid);
    const dados = dadosFases(this.actor);
    dados.lista.push({ id: foundry.utils.randomID(), nome: fonte?.name ?? "Fase", desc: "", tipo: "ator",
      ator: data.uuid, gatilho: { tipo: "pv", pct: 50 }, curar: "total" });
    await this.actor.setFlag(MODULE_ID, F, dados);
    this.render();
  }

  static async #salvar(ev, form, formData) {
    const d = foundry.utils.expandObject(formData.object);
    const dados = dadosFases(this.actor);
    dados.modo = d.modo ?? dados.modo;
    for (const [i, f] of Object.entries(d.lista ?? {})) {
      const alvo = dados.lista[Number(i)];
      if (!alvo) continue;
      alvo.nome = f.nome ?? alvo.nome;
      alvo.desc = f.desc ?? alvo.desc;
      if (f.fluxo !== undefined) {
        const fl = String(f.fluxo ?? "").trim();
        if (fl) alvo.fluxo = fl;
        else delete alvo.fluxo;
      }
      const tipo = f.gatilho?.tipo ?? alvo.gatilho?.tipo ?? "pv";
      alvo.gatilho = tipo === "pv" ? { tipo, pct: Number(f.gatilho?.pct ?? alvo.gatilho?.pct ?? 50) } : { tipo };
      if (f.curarModo === "pct") alvo.curar = Number(f.curarPct ?? 100);
      else if (f.curarModo) alvo.curar = f.curarModo;
      else delete alvo.curar;
    }
    await this.actor.setFlag(MODULE_ID, F, dados);
    this.render();
  }

  static async #iniciar(ev, el) {
    await iniciarFase(this.actor, Number(el.dataset.idx));
    this.render();
  }

  static async #remover(ev, el) {
    const dados = dadosFases(this.actor);
    dados.lista.splice(Number(el.dataset.idx), 1);
    await this.actor.setFlag(MODULE_ID, F, dados);
    this.render();
  }

  static async #subir(ev, el) {
    const i = Number(el.dataset.idx);
    if (i < 1) return;
    const dados = dadosFases(this.actor);
    [dados.lista[i - 1], dados.lista[i]] = [dados.lista[i], dados.lista[i - 1]];
    await this.actor.setFlag(MODULE_ID, F, dados);
    this.render();
  }

  static async #nova() {
    const dados = dadosFases(this.actor);
    dados.lista.push({ id: foundry.utils.randomID(), nome: loc("SHV.Fases.NovaNome"), desc: "", tipo: "alterar",
      gatilho: { tipo: "pv", pct: 50 }, update: {}, criar: [], efeitos: [] });
    await this.actor.setFlag(MODULE_ID, F, dados);
    this.render();
  }

  static async #capturar() {
    const dados = dadosFases(this.actor);
    const r = retrato(this.actor);
    dados.lista.push({ id: foundry.utils.randomID(), nome: `${this.actor.name}`, desc: "", tipo: "substituir",
      gatilho: { tipo: "pv", pct: 50 }, curar: "total",
      dados: { name: r.name, img: r.img, system: r.system, items: r.items, effects: r.effects },
      token: { img: r.token.img } });
    await this.actor.setFlag(MODULE_ID, F, dados);
    ui.notifications.info(loc("SHV.Fases.Capturada"));
    this.render();
  }

  static async #desfazer() {
    await desfazerFase(this.actor);
    this.render();
  }

  static async #reiniciar() {
    await reiniciarFases(this.actor);
    this.render();
  }
}

function resumoFase(f) {
  const bits = [];
  const u = f.update ?? {};
  if (u["system.attributes.ac.flat"] != null) bits.push(`CA ${u["system.attributes.ac.flat"]}`);
  if (u["system.attributes.hp.max"] != null) bits.push(`PV máx ${u["system.attributes.hp.max"]}`);
  if (u["system.traits.size"]) bits.push(CONFIG.DND5E.actorSizes[u["system.traits.size"]]?.label ?? u["system.traits.size"]);
  if (f.criar?.length) bits.push(`+ ${f.criar.map(i => i.name).join(", ")}`);
  if (f.remover?.length) bits.push(`− ${f.remover.join(", ")}`);
  if (f.efeitos?.length) bits.push(f.efeitos.map(e => e.name).join(", "));
  if (f.tipo === "ator") bits.push(loc("SHV.Fases.ResumoAtor"));
  if (f.tipo === "substituir") bits.push(loc("SHV.Fases.ResumoFicha"));
  return bits.length ? `<p class="shv-fase-resumo">${esc(bits.join(" · "))}</p>` : "";
}

export function abrirEditorFases(actor) {
  if (!actor || !game.user.isGM) return;
  const id = `shv-fases-${actor.uuid.replaceAll(".", "-")}`;
  const aberto = foundry.applications.instances.get(id);
  if (aberto) return aberto.render({ force: true });
  return new EditorFases(actor).render({ force: true });
}

/* -------------------------------------------- */
/*  Botões                                      */
/* -------------------------------------------- */

function botaoCabecalho(app, controles) {
  const actor = app.document ?? app.actor;
  if (!game.user.isGM || actor?.documentName !== "Actor" || actor.type !== "npc") return;
  app.options.actions.shvFases ??= () => abrirEditorFases(app.document ?? app.actor);
  controles.push({ icon: "fa-solid fa-skull", label: "SHV.Fases.Titulo", action: "shvFases" });
}

function botaoHUD(hud, html) {
  if (!game.user.isGM) return;
  const actor = hud.object?.actor;
  if (!actor || !dadosFases(actor).lista.length) return;
  const root = html instanceof HTMLElement ? html : html[0];
  const col = root.querySelector(".col.right");
  if (!col || col.querySelector(".shv-hud-fase")) return;
  const est = estadoFases(actor);
  const b = document.createElement("button");
  b.type = "button";
  b.className = "control-icon shv-hud-fase";
  b.dataset.tooltip = loc("SHV.Fases.HUD", { atual: est.atual, total: dadosFases(actor).lista.length });
  b.innerHTML = `<i class="fa-solid fa-skull"></i>`;
  b.addEventListener("click", ev => {
    ev.preventDefault();
    if (ev.shiftKey) iniciarFase(actor);
    else abrirEditorFases(actor);
  });
  col.append(b);
}

export function registrarFases() {
  Hooks.on("updateActor", aoAtualizarAtor);
  Hooks.on("updateToken", aoAtualizarToken);
  Hooks.on("renderChatMessageHTML", aoRenderizarMensagem);
  Hooks.on("getHeaderControlsApplicationV2", botaoCabecalho);
  Hooks.on("renderTokenHUD", botaoHUD);
}

export const apiFases = {
  iniciar: iniciarFase, desfazer: desfazerFase, reiniciar: reiniciarFases, editor: abrirEditorFases,
  verificar, dados: dadosFases, estado: estadoFases
};
