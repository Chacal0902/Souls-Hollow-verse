/**
 * Magias do Souls-Hollow-verse no dnd5e e no Spell Book.
 *
 * - Listas de magias por classe (compêndio "SHV: Listas de Magias"): registradas no dnd5e, que junta cada
 *   uma com a lista da classe no SRD pelo identificador (wizard, cleric...). Assim as magias soulslike
 *   aparecem para a classe certa no avanço de nível, no navegador de compêndios e no Spell Book, que lê
 *   as mesmas listas. Dá para desligar na configuração "Listas de magias do módulo".
 * - Spell Book: botão no painel do celular (aba Magias) e API para abrir o grimório do personagem;
 *   o painel se atualiza quando o Spell Book salva a preparação ou aplica um conjunto (loadout).
 */
import { MODULE_ID, setting } from "../constantes.js";
import { LISTAS_MAGIAS } from "../dados/listas-magias.js";
import { SPELLBOOK, apiDe, moduloAtivo } from "./comum.js";

export const spellbookAtivo = () => moduloAtivo(SPELLBOOK);

export function registrarListasMagias() {
  if (setting("listasMagias") === false) return 0;
  const reg = globalThis.dnd5e?.registry?.spellLists;
  if (!reg?.register) return 0;
  for (const uuid of LISTAS_MAGIAS) {
    try {
      reg.register(uuid);
    } catch (err) {
      console.warn(`${MODULE_ID} | lista de magias ${uuid}`, err);
    }
  }
  return LISTAS_MAGIAS.length;
}

/** Abre o grimório do Spell Book para o ator (ou a ficha, se o Spell Book não estiver ativo). */
export async function abrirGrimorio(actor) {
  if (!actor) return null;
  const api = apiDe(SPELLBOOK) ?? globalThis.SPELLBOOK?.api;
  if (api?.openSpellBookForActor) return api.openSpellBookForActor(actor);
  return actor.sheet?.render(true);
}

export const ganchosSpellbook = ["spell-book.preparationSaved", "spell-book.loadoutApplied", "spell-book.spellLearned",
  "spell-book.spellCopied"];

export function registrarSpellbook() {
  // o registro de listas espera o "ready" sozinho (dnd5e.registry adia até lá)
  Hooks.once("setup", () => registrarListasMagias());
  return spellbookAtivo();
}

export const apiSpellbook = { ativo: spellbookAtivo, abrir: abrirGrimorio, listas: () => [...LISTAS_MAGIAS] };
