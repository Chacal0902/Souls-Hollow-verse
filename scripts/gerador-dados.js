/**
 * Dados do gerador de NPC/criatura: tabela de estatísticas por ND (referência clássica de criação de
 * monstros), papéis de combate e moldes temáticos tirados do database (regras variantes, facções e
 * bestiário de cada universo).
 */

// nd: [proficiência, CA, PV mín, PV máx, bônus de ataque, dano/rodada mín, dano/rodada máx, CD]
export const TABELA_ND = {
  0: [2, 13, 1, 6, 3, 0, 1, 13],
  0.125: [2, 13, 7, 35, 3, 2, 3, 13],
  0.25: [2, 13, 36, 49, 3, 4, 5, 13],
  0.5: [2, 13, 50, 70, 3, 6, 8, 13],
  1: [2, 13, 71, 85, 3, 9, 14, 13],
  2: [2, 13, 86, 100, 3, 15, 20, 13],
  3: [2, 13, 101, 115, 4, 21, 26, 13],
  4: [2, 14, 116, 130, 5, 27, 32, 14],
  5: [3, 15, 131, 145, 6, 33, 38, 15],
  6: [3, 15, 146, 160, 6, 39, 44, 15],
  7: [3, 15, 161, 175, 6, 45, 50, 15],
  8: [3, 16, 176, 190, 7, 51, 56, 16],
  9: [4, 16, 191, 205, 7, 57, 62, 16],
  10: [4, 17, 206, 220, 7, 63, 68, 16],
  11: [4, 17, 221, 235, 8, 69, 74, 17],
  12: [4, 17, 236, 250, 8, 75, 80, 17],
  13: [5, 18, 251, 265, 8, 81, 86, 18],
  14: [5, 18, 266, 280, 8, 87, 92, 18],
  15: [5, 18, 281, 295, 8, 93, 98, 18],
  16: [5, 18, 296, 310, 9, 99, 104, 18],
  17: [6, 19, 311, 325, 10, 105, 110, 19],
  18: [6, 19, 326, 340, 10, 111, 116, 19],
  19: [6, 19, 341, 355, 10, 117, 122, 19],
  20: [6, 19, 356, 400, 10, 123, 140, 19],
  21: [7, 19, 401, 445, 11, 141, 158, 20],
  22: [7, 19, 446, 490, 11, 159, 176, 20],
  23: [7, 19, 491, 535, 11, 177, 194, 20],
  24: [7, 19, 536, 580, 12, 195, 212, 21],
  25: [8, 19, 581, 625, 12, 213, 230, 21],
  26: [8, 19, 626, 670, 12, 231, 248, 21],
  27: [8, 19, 671, 715, 13, 249, 266, 22],
  28: [8, 19, 716, 760, 13, 267, 284, 22],
  29: [9, 19, 761, 805, 13, 285, 302, 22],
  30: [9, 19, 806, 850, 14, 303, 320, 23]
};

export const NDS = Object.keys(TABELA_ND).map(Number).sort((a, b) => a - b);

export function estatisticas(nd) {
  const k = NDS.reduce((best, n) => (Math.abs(n - nd) < Math.abs(best - nd) ? n : best), 0);
  const [prof, ca, pvMin, pvMax, ataque, dprMin, dprMax, cd] = TABELA_ND[k];
  // monstros recentes têm menos PV que a tabela antiga: usamos 85% do meio da faixa
  const pv = Math.max(1, Math.round(((pvMin + pvMax) / 2) * 0.85));
  return { nd: k, prof, ca, pv, ataque, dpr: Math.round((dprMin + dprMax) / 2), cd };
}

export function rotuloND(nd) {
  return { 0.125: "1/8", 0.25: "1/4", 0.5: "1/2" }[nd] ?? String(nd);
}

/** Papéis de combate: ajustam atributos, CA, PV, dado de dano e forma de ataque. */
export const PAPEIS = {
  bruto: {
    nome: "SHV.Gerador.Papel.Bruto", principal: "str", atributos: { str: 4, con: 3, dex: 0, wis: 0, int: -2, cha: -1 },
    ca: -1, pv: 1.15, dado: 12, ataque: "melee", alcance: 5
  },
  soldado: {
    nome: "SHV.Gerador.Papel.Soldado", principal: "str", atributos: { str: 3, con: 2, dex: 1, wis: 1, int: 0, cha: 0 },
    ca: 1, pv: 1, dado: 10, ataque: "melee", alcance: 5
  },
  agil: {
    nome: "SHV.Gerador.Papel.Agil", principal: "dex", atributos: { dex: 4, con: 1, str: 0, wis: 2, int: 0, cha: 0 },
    ca: 0, pv: 0.9, dado: 6, ataque: "melee", alcance: 5, finesse: true
  },
  atirador: {
    nome: "SHV.Gerador.Papel.Atirador", principal: "dex", atributos: { dex: 4, wis: 2, con: 1, str: 0, int: 0, cha: 0 },
    ca: -1, pv: 0.85, dado: 8, ataque: "ranged", alcance: 80
  },
  conjurador: {
    nome: "SHV.Gerador.Papel.Conjurador", principal: "int", atributos: { int: 4, wis: 2, con: 1, dex: 1, str: -1, cha: 1 },
    ca: -2, pv: 0.8, dado: 8, ataque: "spell", alcance: 120
  },
  chefe: {
    nome: "SHV.Gerador.Papel.Chefe", principal: "str", atributos: { str: 4, con: 4, dex: 2, wis: 2, int: 1, cha: 3 },
    ca: 1, pv: 1.3, dado: 10, ataque: "melee", alcance: 10, chefe: true
  }
};

export const TAMANHOS = { tiny: 0.5, sm: 1, med: 1, lg: 2, huge: 3, grg: 4 };
export const DADO_POR_TAMANHO = { tiny: 4, sm: 6, med: 8, lg: 10, huge: 12, grg: 20 };

/**
 * Moldes temáticos. Cada um muda tipo, defesas, dano extra, acúmulo e acrescenta traços/ações.
 * Os textos são resumos próprios das regras do database (regras variantes e lore de cada universo).
 */
export const MOLDES = {
  nenhum: { nome: "SHV.Gerador.Molde.Nenhum", universo: "comum" },
  // Elden Ring
  enxertado: {
    nome: "Enxertado", universo: "elden-ring", tipo: "humanoid", pv: 1.1,
    tracos: [{ nome: "Membros Enxertados", desc: "Tem um braço extra: quando usa Ataques Múltiplos, faz um ataque adicional com metade do dano." }],
    multiataqueExtra: 1
  },
  podridao: {
    nome: "Tocado pela Podridão Escarlate", universo: "elden-ring", dr: ["poison"], ci: ["poisoned"],
    danoExtra: "poison", acumulo: "podridao:1",
    tracos: [{ nome: "Flor Escarlate", desc: "Quando cai a 0 PV, explode em esporos: criaturas a 10 pés fazem Constituição (CD do molde) ou ganham 2 pontos de Acúmulo de Podridão Escarlate." }]
  },
  dedosSangrentos: {
    nome: "Dedo Sangrento", universo: "elden-ring", acumulo: "sangramento:1",
    tracos: [{ nome: "Invasor", desc: "Ao entrar em combate, escolhe um alvo marcado; tem vantagem nos ataques contra ele enquanto estiver a 30 pés." }]
  },
  chamaFrenetica: {
    nome: "Portador da Chama Frenética", universo: "elden-ring", dr: ["fire"], danoExtra: "fire", acumulo: "loucura:1",
    acao: { nome: "Olhar Frenético", tipo: "save", atr: "con", dano: "fire", area: { type: "cone", size: "30" }, recarga: 5,
      desc: "Cone de 30 pés de chama amarela; Constituição: dano de fogo e 1 ponto de Acúmulo de Loucura. Metade em sucesso." }
  },
  // Dark Souls
  abissal: {
    nome: "Tocado pelo Abismo", universo: "dark-souls", dr: ["necrotic"], ci: ["frightened"], danoExtra: "necrotic",
    tracos: [{ nome: "Lodo do Abismo", desc: "Criaturas que terminam o turno a 5 pés dela sofrem 1d6 de dano necrótico." }]
  },
  esvaziado: {
    nome: "Esvaziado", universo: "dark-souls", tipo: "undead", ci: ["charmed", "frightened"], di: ["poison"],
    tracos: [{ nome: "Sem Propósito", desc: "Não pode ser encantado nem amedrontado. Se cair a 0 PV fora de um ponto de descanso, levanta de novo com 1 PV na próxima rodada (uma vez) a menos que o dano final seja radiante ou de fogo." }]
  },
  cristalino: {
    nome: "Cristalino", universo: "dark-souls", dr: ["cold", "piercing", "slashing"], dv: ["bludgeoning"],
    danoExtra: "cold", acumulo: "congelamento:1", ca: 2,
    tracos: [{ nome: "Corpo de Cristal", desc: "Resistente a perfurante e cortante, mas vulnerável a concussão." }]
  },
  // Bloodborne
  feraSanguinea: {
    nome: "Fera Sanguínea", universo: "bloodborne", tipo: "monstrosity", dv: ["fire"], acumulo: "sangramento:1", pv: 1.1,
    tracos: [{ nome: "Fúria da Fera", desc: "Abaixo de metade dos PV, os ataques corpo a corpo causam +1 dado de dano e ela não pode ser amedrontada." },
      { nome: "Medo do Fogo", desc: "Quando sofre dano de fogo, tem desvantagem no próximo ataque." }]
  },
  cosmico: {
    nome: "Cósmico (Grande Ser)", universo: "bloodborne", tipo: "aberration", dr: ["psychic"], danoExtra: "psychic",
    acumulo: "loucura:1",
    acao: { nome: "Chamado Além", tipo: "save", atr: "wis", dano: "psychic", area: { type: "radius", size: "20" }, recarga: 5,
      desc: "Explosão arcana de 20 pés; Sabedoria: dano psíquico e 1 ponto de Acúmulo de Loucura (Frenesi). Metade em sucesso." }
  },
  cacadorPerdido: {
    nome: "Caçador Perdido no Pesadelo", universo: "bloodborne", tipo: "humanoid",
    tracos: [{ nome: "Passo Rápido", desc: "Ação bônus: move 15 pés sem provocar ataques de oportunidade." }],
    acao: { nome: "Tiro de Interrupção", tipo: "attack", ativacao: "reaction", dano: "piercing", alcance: 30,
      desc: "Reação quando uma criatura a 30 pés ataca: ataque à distância; se acertar, o atacante fica Exposto." , exposto: true }
  },
  // Hollow Knight / Silksong
  infectado: {
    nome: "Infectado pela Radiância", universo: "hollow-knight", dr: ["radiant"], ci: ["charmed"], danoExtra: "radiant",
    tracos: [{ nome: "Bolhas Laranja", desc: "Quando cai a 0 PV, explode: criaturas a 5 pés fazem Destreza ou sofrem 2d6 de dano radiante." }]
  },
  vazio: {
    nome: "Recipiente do Vazio", universo: "hollow-knight", tipo: "construct", dr: ["necrotic"], ci: ["charmed", "frightened"],
    danoExtra: "necrotic",
    tracos: [{ nome: "Sem Mente, Sem Voz", desc: "Imune a encantado e amedrontado; não pode ser lido por telepatia." }]
  },
  seda: {
    nome: "Tecelão de Seda (Pharloom)", universo: "hollow-knight",
    acao: { nome: "Fios de Seda", tipo: "save", atr: "dex", area: { type: "radius", size: "10" }, recarga: 5, status: "restrained",
      dano: "slashing", desc: "Fios num raio de 10 pés; Destreza: dano cortante e impedido até o fim do próximo turno dela. Metade e livre em sucesso." }
  },
  // Comum
  duasFases: {
    nome: "Chefe de Duas Fases", universo: "comum", chefe: true,
    tracos: [{ nome: "Segunda Fase", desc: "Na primeira vez que cai abaixo de metade dos PV, recupera um uso de cada recarga, ganha +10 pés de deslocamento e seus ataques causam +1 dado de dano até o fim do combate." }]
  }
};

/** Pequenos geradores de nome por universo (sílabas próprias, sem nomes dos jogos). */
export const NOMES = {
  "elden-ring": [["Ga", "Mor", "Rha", "Os", "Vyk", "Gol", "Ale", "Ty"], ["dr", "g", "l", "th", "rr", "n"], ["ick", "ath", "on", "ara", "un", "eth"]],
  "dark-souls": [["Al", "Lo", "Gwy", "Fa", "Ni", "Sea", "Orn", "Yh"], ["d", "th", "r", "nn", "s", "v"], ["rich", "ane", "or", "ith", "an", "el"]],
  bloodborne: [["Mi", "Ama", "Lud", "Ger", "Ebri", "Mi", "Yha", "Ka"], ["c", "l", "w", "r", "b", "s"], ["olash", "elia", "wig", "man", "etas", "ova"]],
  "hollow-knight": [["Zo", "Qui", "Mar", "Hor", "Lu", "Pha", "Kar", "Sha"], ["t", "r", "l", "m", "v", "n"], ["ote", "rrel", "kos", "na", "ene", "ix"]],
  comum: [["Ar", "Be", "Cal", "Dur", "El", "Fen"], ["r", "n", "l", "d"], ["ak", "en", "ir", "os"]]
};

export function nomeAleatorio(universo) {
  const [a, b, c] = NOMES[universo] ?? NOMES.comum;
  const r = l => l[Math.floor(Math.random() * l.length)];
  return `${r(a)}${r(b)}${r(c)}`;
}
