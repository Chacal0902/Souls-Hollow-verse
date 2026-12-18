# Camada de automação

O texto de regras vem de `data/` (o database). Esta pasta diz **como** cada
característica funciona dentro do dnd5e: atividades, efeitos, usos, escalas e
concessões. O `tools/build.py` junta as duas coisas e gera os compêndios.

Um arquivo YAML por documento:

- `subclasses/<id-da-subclasse>.yaml`
- `racas/<id-da-raca>.yaml` (opcional; sem ele o build usa detecção automática)
- `talentos.yaml`, `magias.yaml`, `itens.yaml` (uma chave por id)

## Subclasse

```yaml
img: icons/...                    # ícone da subclasse
escalas:                          # ScaleValue (@scale.<classe>.<id>)
  - {id: dado-cinza, nome: Dado de Cinza, tipo: dice, valores: {3: d8, 10: d10}}
concede: {3: [mec-carretel-seda]} # itens de mecânica (pack shv-mecanicas) por nível
caracteristicas:
  Nome Exato da Característica:   # igual ao campo "nome" no database
    id: identificador             # padrão: nome em slug
    img: icons/...
    usos: {max: "@prof", rec: [sr, lr]}     # rec: lr, sr, dawn, "lr:loseAll", "sr:1"
    atividades:
      - tipo: save                # attack save damage heal utility cast check enchant teleport
        nome: Nome do botão
        ativacao: bonus           # acao bonus reacao especial nenhuma ou {tipo, valor, condicao}
        consome: [1, "@rage"]     # 1 uso deste item; "@ident" = usos de outro item (ex.: @channel-divinity-cleric)
        alcance: 30               # número em pés, self, toque, qualquer
        area: {cone: 15}          # esfera raio cone linha cubo cilindro emanacao
        alvo: {tipo: criatura, qtd: 3}
        duracao: {unidade: minuto, valor: 1, concentracao: false}
        save: {atr: sab, cd: spellcasting, sucesso: metade}   # cd: spellcasting | atributo | fórmula
        ataque: {atr: car, tipo: melee, classe: spell}
        dano: ["2d10 + @classes.cleric.levels radiant"]
        cura: "2d8 + @classes.cleric.levels"
        magia: {uuid: Compendium..., nivel: 3}
        efeitos: [Nome do efeito]   # "Nome!" também aplica em sucesso
    efeitos:
      - nome: Nome
        passivo: true             # transfer: vale enquanto o item estiver na ficha
        durante: rage             # ligado/desligado sozinho pelo script quando a Fúria começa/termina
        desativado: false
        mudancas: [[system.traits.dr.value, necrotic, add]]
        status: [frightened]      # inclui as condições do módulo: shvExposto, shvRetomada...
        duracao: [minuto, 1]      # rodada turno minuto hora dia
    nota: Texto curto sobre o que fica a cargo do Mestre.
```

O identificador de outro item (`@seda`, `@rage`, `@monks-focus`...) é
resolvido na ficha pelo script do módulo quando o item é adicionado, porque o
dnd5e guarda o consumo entre itens pelo id local de cada ator.

## Classes novas

Classe completa: o texto fica em `data/classes-novas/<identificador>.json` (traços, características por nível,
subclasses, estilos de luta e escudos) e a automação em `classes-novas/<identificador>.yaml`:

```yaml
img: icons/...
cor: "#6b7f8e"                     # cor da pasta no compêndio
escalas: [{id: quebra-guarda, nome: Quebra-Guarda, tipo: number, valores: {13: 2}}]   # @scale.<classe>.<id>
caracteristicas:                   # mesmo formato das subclasses, mais:
  Nome:
    exige_escudo: true             # o módulo bloqueia o uso sem escudo empunhado
    maestria: {1: 2, 4: 1}         # Trait de Maestria em Armas por nível
    escolha_estilo: true           # ItemChoice de Estilo de Luta (os estilos da classe + qualquer talento do tipo)
    resistencias: {3: 1}           # Trait de resistência a um tipo de dano mágico por nível
    imunidades: {18: 1}            # idem, imunidade
subclasses:
  <id da subclasse>: {img, escalas, caracteristicas}   # escalas: @scale.<identificador da subclasse>.<id>
estilos: {Nome: {...}}             # talentos de Estilo de Luta
escudos: {Nome: {img, cobertura: meia|total, bloqueio, aparar, fincar}}
```

Extensões de efeito (valem em qualquer arquivo):

```yaml
efeitos:
  - nome: Pele Blindada
    passivo: true
    requer: {escudo: qualquer}     # qualquer|leve|medio|pesado; armadura: true; nivel: 12 (da classe)
    dae: [isAttacked, turnStartSource]   # flags.dae.specialDuration
    proprio: true                  # flags.dae.selfTarget: aplica em quem usou
    origem: true                   # @ resolvido com a ficha de quem aplicou (o DAE faz; o script cobre sem DAE)
    aura: {raio: 5, disposicao: aliado}  # vira aura do Aura Effects (ou aura do script sem o módulo)
```

Extensões de atividade (MidiQOL):

```yaml
midi:
  condicao: 'reaction === "isHit"'     # useCondition: gatilho de reação; "false" = só uso manual
  dispara: Impacto do Escudo           # atividade do mesmo item disparada depois desta
  dispara_alvos: hitTargets
  dispara_condicao: '...'
  escolher_efeitos: true
```

## Motor de automação (0.6.0)

Chaves novas, lidas por `scripts/automacao.js`:

- Na atividade, `auto:` com `custoPV`, `definirPV`, `exaustao`, `acumuloProprio`, `acumuloAlvo` ("tipo:n"),
  `recurso` ({item, qtd, alvo: self|alvos}), `quantidade`, `escolher` ({grupo, max}), `repetir` (fórmula com
  `@nivelAcima` e `@nivelMagia`), `porAlvo`, `empurrar` (pés; negativo puxa), `aoCritico` ({status, acumulo}),
  `removerStatus`, `statusAlvo`, `alvosUso` ({status, remover, empurrar}), `drenar` (fração), `recuperarEspaco`
  (círculo máximo), `proximaMagiaGratis`, `ignoraResistencia` (lista de tipos; vira `midiProperties.ignoreTraits`).
- No efeito: `escolha` (grupo da janela; começa desligado salvo `escolha_ligado`), `por_turno` ({dano|cura, tipo,
  momento: inicio|fim}), `ganho` ({item, qtd, quando: acerto|acertoCorpo|critico|iniciativa, durante: rage}),
  `cura_acerto` ({formula, quando}), `escala_quantidade` ({divisor, valor, mudanca}), `por_usos` ({min}) e
  `requer.atributo` ({wis: 18, cha: 18}; qualquer um basta, `todos: true` exige todos, `tambem` soma outros).
  Mudanças em `flags.souls-hollow-verse.danoMinimo.<tipo>`, `rerrolar.<tipo>`, `ignoraResistencia.<tipo>` e
  `rebaixaImunidade.<tipo>` ("magia" ou "tudo") valem para quem tem o efeito. Em `aura`, `raio` aceita fórmula.
- Na característica ou item: `ao_receber` ({recurso: {item, qtd}, recuperacao: {item, rec}}), `ao_zerar_pv`
  ({atividade}), `ao_conjurar` ({atividade, escola, nivelMin, cura, tipoDano}), `magias_concedidas` (lista de
  nomes; vira concessão da subclasse, sempre preparada), `acumulo_critico` (arma) e `recurso_compartilhado` +
  `recurso_ident` (item de usos que entra na ficha junto).
- Consumo `"@identificador"` ou `"@identificador=N"` gasta usos de outro item da ficha (vínculo resolvido pelo script).
