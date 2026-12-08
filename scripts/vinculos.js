/**
 * Vínculos entre itens e efeitos "durante a Fúria".
 *
 * 1) Atividades que gastam usos de outro item (ex.: uma técnica que gasta Seda ou um uso de
 *    Canalizar Divindade) guardam o identificador do item em flags.<módulo>.links. O dnd5e precisa
 *    do id local do item no ator, então ao adicionar itens o script procura o item pelo identificador
 *    e preenche o alvo do consumo.
 * 2) Efeitos com flags.<módulo>.durante = "rage" ligam sozinhos quando a Fúria do bárbaro está ativa
 *    e desligam quando ela termina.
 */
import { MODULE_ID, setting } from "./constantes.js";

/* -------------------------------------------- */
/*  Consumo entre itens                         */
/* -------------------------------------------- */

export async function resolverVinculos(actor) {
  if (!actor?.isOwner) return 0;
  const porIdent = new Map();
  for (const i of actor.items) {
    const id = i.system.identifier;
    if (id && !porIdent.has(id)) porIdent.set(id, i);
  }
  const updates = [];
  for (const item of actor.items) {
    const links = item.getFlag(MODULE_ID, "links");
    if (!links?.length) continue;
    const upd = { _id: item.id };
    for (const ln of links) {
      const alvo = porIdent.get(ln.identifier);
      const act = item.system.activities?.get(ln.activity);
      if (!alvo || !act) continue;
      const targets = act.toObject().consumption.targets;
      const t = targets[ln.index];
      if (!t || t.target === alvo.id) continue;
      t.target = alvo.id;
      t.type ||= "itemUses";
      const path = `system.activities.${ln.activity}.consumption.targets`;
      upd[path] = upd[path] ? Object.assign(upd[path], { [ln.index]: t }) : targets;
    }
    if (Object.keys(upd).length > 1) updates.push(upd);
  }
  if (updates.length) await actor.updateEmbeddedDocuments("Item", updates);
  return updates.length;
}

/* -------------------------------------------- */
/*  Efeitos durante a Fúria                     */
/* -------------------------------------------- */

const NOMES_FURIA = /^(rage|fúria|furia)$/i;

function itemDoEfeito(effect) {
  if (effect.parent instanceof Item) return effect.parent;
  if (effect.origin) {
    try {
      const o = fromUuidSync(effect.origin);
      return o instanceof Item ? o : null;
    } catch {
      return null;
    }
  }
  return null;
}

export function emFuria(actor) {
  for (const e of actor.appliedEffects ?? []) {
    if (e.getFlag?.(MODULE_ID, "durante")) continue;
    if (e.statuses?.has("raging") || e.statuses?.has("rage")) return true;
    const it = itemDoEfeito(e);
    if (it?.system?.identifier === "rage" || NOMES_FURIA.test(e.name)) return true;
  }
  return false;
}

export async function sincronizarDurante(actor) {
  if (!actor?.isOwner || !setting("duranteFuria")) return;
  const furia = emFuria(actor);
  for (const item of actor.items) {
    const ups = [];
    for (const e of item.effects) {
      const quando = e.getFlag(MODULE_ID, "durante");
      if (quando !== "rage") continue;
      if (e.disabled === furia) ups.push({ _id: e.id, disabled: !furia });
    }
    if (ups.length) await item.updateEmbeddedDocuments("ActiveEffect", ups);
  }
}

function atorDe(doc) {
  const p = doc?.parent;
  if (p instanceof Actor) return p;
  if (p instanceof Item) return p.parent instanceof Actor ? p.parent : null;
  return null;
}

export function registrarVinculos() {
  Hooks.on("createItem", (item, options, userId) => {
    if (userId !== game.user.id || !(item.parent instanceof Actor)) return;
    if (setting("vinculosAutomaticos")) resolverVinculos(item.parent);
  });
  Hooks.on("createActor", (actor, options, userId) => {
    if (userId !== game.user.id || !setting("vinculosAutomaticos")) return;
    if (actor.items.some(i => i.getFlag(MODULE_ID, "links"))) resolverVinculos(actor);
  });
  const efeito = (effect, _a, _b, userId) => {
    const uid = typeof _b === "string" ? _b : userId;
    if (uid !== game.user.id || effect.getFlag(MODULE_ID, "durante")) return;
    const actor = atorDe(effect);
    if (actor) sincronizarDurante(actor);
  };
  Hooks.on("createActiveEffect", (e, o, uid) => efeito(e, o, uid));
  Hooks.on("deleteActiveEffect", (e, o, uid) => efeito(e, o, uid));
  Hooks.on("updateActiveEffect", (e, c, o, uid) => {
    if (!("disabled" in c) && !("statuses" in c)) return;
    efeito(e, c, uid);
  });
}
