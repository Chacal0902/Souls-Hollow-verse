# Schema dos dados

Arquivo: `data/<universo>/<categoria>.json`

```json
{ "universo": "elden-ring", "categoria": "racas", "entradas": [ { ... } ] }
```

Universos: `elden-ring`, `dark-souls`, `bloodborne`, `hollow-knight`, `comum`.

## Campos comuns (todas as entradas)

| Campo | Tipo | Obrig. | Descrição |
|---|---|---|---|
| `id` | string | sim | Único no database. Prefixo do universo: `er-`, `ds-`, `bb-`, `hk-`, `cm-` |
| `nome` | string | sim | Nome pt-BR |
| `nome_original` | string | não | Nome em inglês do jogo |
| `jogo` | string | não | Jogo de origem (`ER`, `SotE`, `Nightreign`, `DS1`, `DS2`, `DS3`, `BB`, `TOH`, `HK`, `SS`) |
| `tags` | string[] | sim | Palavras-chave para filtro |
| `resumo` | string | sim | Uma ou duas frases |
| `lore` | string | não | Contexto narrativo em palavras próprias |
| `citacao` | string | não | Epígrafe em voz de personagem do mundo (inventada) |
| `ganchos` | string[] | não | Ganchos de aventura |
| `relacoes` | string[] | não | `id`s de outras entradas ligadas |
| `foundry` | objeto | sim | `{ "tipo": "race" | "background" | "class" | "subclass" | "feat" | "npc" | "weapon" | "equipment" | "consumable" | "spell" | "journal", ... }` |

## racas (`foundry.tipo = "race"`)

`atributos` (ex.: `{"for":2,"con":1}` ou `"escolha": "+2 e +1 à escolha"`), `idade`, `tendencia`, `tamanho`, `deslocamento` (`{"caminhada":30,"voo":0,...}`), `tipo_criatura`, `idiomas`, `sentidos`, `tracos` (`[{nome, desc}]`), `subracas` (`[{nome, atributos, tracos}]`), `nomes` (exemplos), `restricao` (opcional).

## origens (`background`)

`proficiencias` (perícias), `ferramentas`, `idiomas`, `equipamento`, `caracteristica` `{nome, desc}` (2014), `atributos_2024` (3 atributos), `talento_2024` (id de talento ou talento do LdJ), `tracos_sugeridos` `{personalidade[], ideal[], vinculo[], defeito[]}`.

## faccoes (`journal`)

`lema`, `simbolo`, `lideranca`, `sede`, `objetivos[]`, `recursos[]`, `alinhamento`, `aliados[]`, `inimigos[]`, `postos` `[{nome, requisito, beneficio}]`.

## classes (`class` ou `subclass`)

Subclasse: `classe_base`, `niveis` `{ "3": [{nome, desc}], "6": [...], ... }`, `magias_expandidas` (opcional, `{ "3": [...] }`).
Classe nova completa: `dado_vida`, `proficiencias`, `tabela`, `niveis`.

## regioes (`journal`)

`tipo` (reino, cidade, masmorra, plano), `governante`, `ambiente`, `nd_sugerido` (faixa de nível), `locais[]` `{nome, desc}`, `habitantes[]` (ids), `tesouros[]`, `perigos[]`.

## divindades (`journal`)

`categoria` (Deus Exterior, Grande Ser, Ser Superior, Lorde, Semideus...), `alinhamento`, `dominios` (domínios de clérigo sugeridos), `patrono` (bruxo, sim/não), `simbolo`, `dogma[]`, `seguidores`, `bencao` (dádiva opcional `{nome, desc}`), `estado` (ativo, morto, adormecido, selado).

## bestiario (`npc`)

Stat block 5e: `tamanho`, `tipo`, `alinhamento`, `ca`, `pv` (`"178 (17d10+85)"`), `deslocamento`, `atributos` `{for,des,con,int,sab,car}`, `salvaguardas`, `pericias`, `resistencias`, `imunidades`, `imunidades_condicao`, `sentidos`, `idiomas`, `nd`, `tracos[]`, `acoes[]`, `acoes_bonus[]`, `reacoes[]`, `acoes_lendarias[]`, `fases[]` (chefes com segunda fase), `covil` (opcional), `recompensa` (moeda temática/itens).

## itens (`weapon` | `equipment` | `consumable` | `loot`)

`categoria_item` (arma, armadura, anel, talismã, consumível, cinza de guerra, amuleto...), `raridade`, `sintonia` (bool ou requisito), `base` (ex.: "espada longa"), `propriedades[]`, `dano`, `desc`, `cargas`.

## magias (`spell`)

`nivel` (0 = truque), `escola`, `tempo`, `alcance`, `componentes`, `duracao`, `concentracao`, `ritual`, `classes[]`, `desc`, `niveis_superiores`, `tradicao` (Feitiçaria, Encantamento, Piromancia, Milagre, Hex, Rito Arcano, Arte do Tecelão...).

## talentos (`feat`)

`prerequisito`, `tipo_talento` (origem, geral, épico), `desc` ou `beneficios[]`.

## regras-variantes (`journal`)

`regras[]` `{nome, desc}`, `opcional` (bool).
