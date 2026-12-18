# Souls-Hollow-verse
Repositório totalmente focado para expansões de conteúdo voltados para o sistema de D&amp;D 5.5e na plataforma do Foundry VTT. Todo o conteúdo é feito via estudos próprios e mesclas com vibe coding (estou em processo de aprendizado costante na programação, e gosto de usar a IA como uma boa ferramenta de consulta e auxílio básico)

## Conteúdo da versão 0.7.0

Módulo de Foundry VTT (v14, sistema dnd5e 6.x, regras 2024) com conteúdo inspirado em *Elden Ring*, *Dark Souls*,
*Bloodborne* e *Hollow Knight / Silksong*. Os nomes vêm dos jogos; regras e textos são escritos para o módulo.

| Compêndio | O que tem |
|---|---|
| Classes e Subclasses | 38 subclasses com 212 características automatizadas (atividades, efeitos, usos, escalas, magias concedidas) |
| Classes Novas | **Mestre do Escudo**: classe completa no formato 2024 (níveis 1 a 20), 3 caminhos (Audaz, Imortal, Assolador de Magia), 4 estilos de luta e 7 escudos, automatizada para MidiQOL, DAE e Aura Effects |
| Espécies e Antecedentes | 47 espécies com linhagens e traços (incluindo Jarro Vivo, Homem-Serpente e Númen), 46 antecedentes no formato 2024 |
| Talentos | 40 talentos |
| Magias | 433 magias (196 feitiços e encantamentos de Elden Ring, separados por escola; feitiçarias, milagres, piromancias e maleficências de Dark Souls 1-3, ferramentas de caçador, magias de alma e habilidades de seda) |
| Armas | Compêndio próprio com armas, escudos, catalisadores e munições, em pastas por tipo |
| Itens | 3.201 itens no total: armas, escudos, catalisadores, conjuntos de armadura, cinzas espirituais, grandes runas, lembranças, lágrimas de cristal, anéis, talismãs, Cinzas de Guerra, runas de Caryll, gemas de sangue, amuletos, ferramentas, brasões, trajes, consumíveis, munições e itens de missão |
| Mecânicas | Carretel de Seda, Reserva de ALMA, Discernimento, Frenesi, Esvaziamento, frascos, Usos das Cinzas de Guerra e Acúmulos de Status |
| Bestiário | 1.809 criaturas, chefes, PdMs e espíritos invocáveis com ataques, testes, áreas, recargas, ações bônus, reações, ações e resistências lendárias |
| Listas de Magias | Uma lista por classe com as magias do módulo, juntada às listas do SRD (avanço de nível, navegador de compêndios, Spell Book) |
| Lore e Regras | Guia do módulo, regras variantes (inclui 9 páginas de regras de mundo de Elden Ring) e lore de 296 regiões, 75 facções e 49 divindades |

### Automação do script

- **Acúmulos de status** (sangramento, veneno, toxina, Podridão Escarlate, congelamento, loucura, sono, Maldição de
  Morte, maldição): pontos no alvo, disparo automático no limite e decaimento no fim do turno.
- **Exposto** (vantagem e crítico no próximo golpe corpo a corpo) e **Retomada** (cura 1d6 por acerto).
- **Segunda fase de chefes**: ao atingir o gatilho (PV, 0 PV ou manual), a ficha muda ou é trocada por outra;
  modo automático, com confirmação do mestre, manual pelo HUD do token, ou desligado.
- **Seda e ALMA** recuperadas nos acertos corpo a corpo.
- **Vínculos de consumo**: habilidades que gastam Fúria, Canalizar Divindade, Foco, Pontos de Feitiçaria, Seda ou
  ALMA ficam ligadas ao item certo da ficha.
- **Efeitos durante a Fúria** ligados e desligados sozinhos.
- **Gerador de NPC/criatura**: base do bestiário ou do SRD 5.2 (ou do zero), reescala por ND, papel de combate,
  moldes temáticos dos quatro universos e pacote de chefe.
- **Escudo das classes novas**: categoria do escudo empunhado (leve, médio, pesado), dado da Pancada com Escudo,
  efeitos que dependem de escudo, armadura ou nível, auras com ou sem o Aura Effects.
- **Motor de automação**: custo em PV, empurrar e puxar, condições e acúmulos no alvo, repetição de ataques,
  escolha de efeitos, dano e cura por turno ou por acerto, gatilhos ao cair a 0 PV e ao conjurar, espaços de magia,
  mínimo e rerrolagem nos dados, resistências ignoradas, requisitos de atributo e usos compartilhados.
- **Modo celular**: painel para telefone (Ficha, Ações, Magias, Itens, Chat, Dados, Mapa) com o mapa desenhado só
  quando aberto, resolução e FPS reduzidos e janelas do Foundry em tela cheia; aba Ações em painéis no estilo do
  Argon Combat HUD.
- **Integrações** (ligam sozinhas se o outro módulo estiver ativo): **Argon Combat HUD** (recursos e acúmulos no
  retrato, painel Souls), **Story Flow (Dungeons Lab)** (5 nós próprios e fluxos nas fases de chefe), **Spell Book**
  (listas de magias por classe, grimório no celular) e **Forja de Enigmas** (itens de enigma no HUD e no celular).
- Funciona com e sem **MidiQOL**. Recomendados para as classes novas: **MidiQOL**, **DAE** e **Aura Effects**.

## Instalação

No Foundry, em *Instalar Módulo*, cole o Manifest URL:

```
https://github.com/Chacal0902/Souls-Hollow-verse/releases/latest/download/module.json
```

## Desenvolvimento

- `data/`: o database (texto das regras, um JSON por universo e categoria). Veja `data/SCHEMA.md`.
- `automacao/`: como cada coisa funciona no dnd5e (atividades, efeitos, usos). Veja `automacao/LEIAME.md`.
- `tools/build.py`: junta os dois e gera `src/packs/`. `tools/validate.py` confere tudo contra a estrutura real dos
  documentos do dnd5e (SRD 5.2), os ícones do Foundry e os links entre documentos.
- `npm run pack` compila os compêndios (LevelDB) em `packs/`; `npm run release` gera `dist/souls-hollow-verse.zip`.

Licença do código: MPL-2.0. Regras de base do SRD 5.2 (CC-BY-4.0).
