# Changelog

## 0.7.0

Correções no celular e integração com Argon Combat HUD, Story Flow, Spell Book e Forja de Enigmas.

- **Correção**: a aba Ações do modo celular mostrava "[object Object]" no dano e "CD undefined" nos testes de
  resistência. Agora mostra acerto, dano com o tipo (ex.: "2d6 + 4 Cortante") e "CD 15 FOR/DES".
- **Aba Ações refeita**: painéis coloridos por tipo de ação no estilo do Argon, cartas com ícone, rótulos e usos,
  cópias iguais juntas ("Lança +1 ×4"), filtro no topo, frascos e recursos soulslike a um toque, acúmulos em
  andamento e pontos de ação do turno (MidiQOL). Em tela larga o painel fica centralizado e em colunas.
- **Argon Combat HUD**: recursos soulslike e acúmulos no retrato, painel Souls (frascos, recursos, enigmas) e HUD
  atualizado quando eles mudam. O painel do celular usa as cores do tema do Argon.
- **Story Flow (Dungeons Lab)**: 5 nós novos (acúmulo, recurso, condição, fase de chefe e enigma da Forja) e campo
  de fluxo em cada fase de chefe, que roda um fluxo quando a fase começa.
- **Spell Book**: compêndio novo *SHV: Listas de Magias* (uma lista por classe, juntada às do SRD pelo dnd5e), botão
  do grimório na aba Magias do celular e atualização quando a preparação muda.
- **Forja de Enigmas**: itens de enigma no painel Souls do Argon, na aba Ações e na aba Itens do celular.
- Opções novas: Argon Combat HUD: integração, Argon Combat HUD: painel Souls, Listas de magias do módulo (mundo) e
  Modo celular: cores (por aparelho).

## 0.6.0

Automação quase completa e modo celular.

- **Motor de automação novo.** Cerca de 200 notas que pediam ação do Mestre viraram automação: custo em PV,
  empurrar e puxar com checagem de parede, condições e acúmulos no alvo (inclusive só no crítico), repetição de
  ataques por nível do espaço, janela de escolha de efeitos (runas, amuletos, relíquias, almas de lorde, escamas),
  dano e cura por turno, cura e recursos ao acertar, gatilhos ao cair a 0 PV e ao conjurar, recuperar espaço de
  magia, próxima magia sem espaço, mínimo e rerrolagem nos dados de dano, magias que ignoram resistência ou
  rebaixam imunidade, auras com raio que cresce no 18º nível e magias concedidas pela subclasse.
- **Cinzas de Guerra** (120) dividem os mesmos usos, num item que entra na ficha sozinho.
- **Selos e cajados** (23) só dão bônus quando o atributo mínimo é cumprido.
- **Correção importante**: habilidades que gastam Seda, Fôlego, Fúria, Foco, Pontos de Feitiçaria, Canalizar
  Divindade e outros recursos não estavam ligadas ao item do recurso. Agora estão.
- **Modo celular**: painel de tela cheia com abas (Ficha, Ações, Magias, Itens, Chat, Dados, Mapa), alvos por
  lista, setas para mover o token, janelas do Foundry em tela cheia e interface completa a um toque.
- **Desempenho no celular**: o mapa só desenha na aba Mapa, resolução e FPS reduzidos, sem animações e sombras
  caras, montagem só da aba visível e uma atualização por quadro.
- Opções novas: Motor de automação (mundo), Modo celular e Qualidade do mapa no celular (por aparelho).

## 0.5.0

Classes novas: o Mestre do Escudo. Inclui tudo da 0.4.0, que não chegou a ser lançada.

- **Compêndio novo: Classes Novas.** Um bloco do módulo para classes completas, com classe, caminhos, estilos de luta
  e equipamento próprio em pastas.
- **Mestre do Escudo**, adaptado para as regras 2024: d10, Força como atributo primário, Maestria em Armas, Estilo de
  Luta no 2º nível, caminho no 3º com características no 6º, 10º, 14º e 18º, Ataque Extra no 5º, Dádiva Épica no 19º
  e Mestre Diamante no 20º. Três caminhos: **Audaz**, **Imortal** e **Assolador de Magia**. Quatro estilos de luta
  (Defesa, Duelismo, Resguardo, Proteção) e sete escudos em três categorias (leve, médio, pesado), com reações próprias.
- **Automação com MidiQOL, DAE e Aura Effects**: ativação encadeada (Impacto do Escudo ao acertar a Pancada),
  reações com gatilho, bônus opcionais (Inquebrável, Dado Homérico, Proteção Superior), durações especiais do DAE,
  aura do Paredão. Tudo continua utilizável sem esses módulos.
- **Script do escudo**: calcula o dado da Pancada, liga e desliga efeitos que dependem do escudo, da armadura ou do
  nível, remove a penalidade do escudo pesado quando a classe permite, bloqueia características que exigem escudo e
  avisa sobre escudo pesado sem treino. Três opções novas nas configurações.
- **Condição nova**: Marcado sem Misericórdia.

## 0.4.0

Segunda fase de chefes, compêndios reorganizados, fichas refeitas e Elden Ring completo.

- **Segunda fase automatizada.** Chefes e inimigos com mais de uma fase guardam as fases na própria ficha. Quando o
  gatilho é atingido (porcentagem de PV, chegar a 0 PV ou manual), a criatura muda de ficha: altera atributos, CA,
  PV, resistências, ações e efeitos, ou troca pela ficha inteira de outro ator (ex.: Radagon vira a Fera Prístina).
  Quatro modos nas configurações: automático, com confirmação do mestre (cartão no chat com Iniciar/Ignorar),
  manual (botão no HUD do token, Shift+clique inicia) e desligado. Editor de fases no cabeçalho da ficha, desfazer e
  reiniciar fases, anúncio no chat. 174 criaturas já vêm com fases prontas (60 escritas à mão).
- **Compêndios reorganizados.** Novo compêndio *Armas, Escudos e Catalisadores*, com pastas por tipo de arma; itens
  em pastas por categoria (talismãs, armaduras, consumíveis, cinzas...). Magias de Elden Ring separadas em Feitiços e
  Encantamentos por escola; Dark Souls em Feitiçarias, Milagres, Piromancias e Maleficências por jogo. Bestiário em
  Chefes, Espíritos invocáveis, Personagens e Inimigos.
- **Fichas refeitas.** Criaturas vindas das wikis ganharam golpes reais da página (com nomes em português),
  ações bônus, reações, traços, magias embutidas para conjuradores, imunidade a acúmulos e lore própria.
- **Elden Ring completo.** Bestiário +311 (chefes, inimigos e PdMs, incluindo Shadow of the Erdtree) e +82 espíritos
  invocáveis. Itens +902: armas com dano elemental, acúmulo e habilidade automatizada, escudos, cajados e selos,
  talismãs, Cinzas de Guerra, 168 conjuntos de armadura (CA real no dnd5e), munições, potes, graxas, perfumes e
  outros consumíveis, 79 cinzas espirituais com atividade de invocação, grandes runas, lembranças e lágrimas de
  cristal. Magias +64 feitiços e encantamentos.
- **Atenção:** armas, escudos, catalisadores e munições mudaram para o compêndio novo; itens arrastados de versões
  anteriores continuam funcionando, mas links antigos para essas armas apontam para o compêndio de itens.

## 0.3.0

Extração completa das fontes enviadas pelo Renan e novo visual do gerador.

- Elden Ring, a partir da conversão 5e do Geoh (nomes e ideias de regra; texto reescrito em português e creditado em
  `data/FONTES.md`): 132 feitiçarias e encantamentos com automação, 79 talismãs, 134 armas e catalisadores,
  88 Cinzas de Guerra, 121 consumíveis (potes, graxas, aromáticos, bolos, carnes, munições, pedras e livros de
  receitas), 3 espécies novas (Jarro Vivo, Homem-Serpente, Númen), 9 linhagens novas e 9 páginas de regras de mundo
  (graça, runas, frascos, invocação, morte e renascimento, tipos de criatura, condições, perigos e montarias).
- Bloodborne, Dark Souls 1-3, Hollow Knight e Silksong, a partir das wikis: bestiário de 291 para 1.424 entradas
  (inimigos, chefes e PdMs), itens de 134 para 2.299, magias de 72 para 369, regiões de 93 para 296 e pactos.
  Fichas e textos próprios; das wikis vieram nomes, locais, PV relativo (para o ND), recompensas, fraquezas e
  resistências.
- Gerador de NPC: janela nova em duas colunas, universo em blocos, papel em chips, ND em controle deslizante,
  interruptor de chefe e prévia ao vivo em formato de bloco de estatísticas.

## 0.2.0

Expansão de conteúdo com base nas wikis de cada jogo.

- Bestiário: de 76 para 291 criaturas. Inimigos comuns e chefes que faltavam nos quatro universos, incluindo
  Shadow of the Erdtree, as DLCs de Dark Souls, The Old Hunters e os três atos de Silksong.
- Itens: de 48 para 134 (armas de truque, armas lendárias, talismãs, anéis, amuletos, ferramentas de Hornet e consumíveis).
- Magias: de 36 para 72. Talentos: de 20 para 40. Antecedentes: de 33 para 46.
- Lore: 93 regiões, 56 facções e 49 divindades no total.
- Bestiário agora lê `acoes_bonus` (ações bônus na ficha) e `pericias` (proficiência e especialização).

## 0.1.0

Primeira versão.

- Compêndios: 38 subclasses automatizadas, 44 espécies com linhagens, 33 antecedentes, 20 talentos, 36 magias,
  48 itens, 15 documentos de mecânicas, 76 criaturas e 14 diários de lore e regras.
- Script: acúmulos de status, condições Exposto e Retomada, ganho de Seda e ALMA, vínculos de consumo entre itens,
  efeitos durante a Fúria, integração opcional com MidiQOL.
- Gerador de NPC/criatura com base, ND, papel, moldes temáticos e pacote de chefe.
- Interface em português (Brasil) e inglês.
