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
