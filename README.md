# motion-studio

Um estúdio de motion design para Codex e Claude Code.

O motion-studio é o estúdio inteiro, com todas as funções de uma produção:
direção criativa, cenas, captura de telas, narração, trilha, revisão,
registro de produção e o equipamento de render. Você traz o pedido. O estúdio
conduz o filme do briefing à entrega e para em cada etapa em que a decisão é
sua.

O estúdio também sabe se montar. Numa máquina nova, ele instala o que
precisa e cria a pasta de trabalho onde os filmes ficam.

## Os departamentos

| Departamento | Skill | O que faz |
|---|---|---|
| Produção | `motion-studio:film` | conduz o filme pelas etapas, pergunta o que é seu e registra cada decisão |
| Direção | `motion-studio:direction` | conceito, morphs, cursor, câmera, ritmo musical, micro-interações |
| Cenas | `motion-studio:scenes` | contrato `seek(t)`, ritmo por tipo de peça, visual, kit de animação |
| Captura | `motion-studio:ui-capture` | telas reais do produto: lentes com alfa, dados fictícios, alvos medidos |
| Narração | `motion-studio:narration` | voz ElevenLabs: teste de vozes, cache por take, siglas, cota |
| Trilha | `motion-studio:soundtrack` | música e efeitos sintetizados, grid medido, -14 LUFS |
| Texto | `motion-studio:copywriting` e `motion-studio:writing` | mensagem que vende benefício, roteiro e textos claros |
| Revisão | `motion-studio:review`, o agente `frame-reviewer` e o `motion-check` | medições, rubrica de 20 pontos, página de revisão, render final e entrega |
| Infraestrutura | `motion-studio:setup` | prepara a máquina e a pasta de trabalho |

## Montar o estúdio numa máquina nova

Use Node 22+ e um dos agentes abaixo. No macOS, o setup usa o
[Homebrew](https://brew.sh) para instalar o ffmpeg.

### Codex

Use o [Codex CLI](https://developers.openai.com/codex/cli/) com suporte a
`codex plugin`. Não precisa instalar o Claude Code.

```bash
codex plugin marketplace add williamsalmeida/motion-studio-plugin
codex plugin add motion-studio@motion-studio-plugins
```

1. Abra o Codex CLI. Em `/hooks`, revise e autorize `SessionStart` e
   `PreToolUse` do Motion Studio. [Os hooks só rodam depois da autorização](https://learn.chatgpt.com/docs/hooks).
2. Digite `$`, selecione `motion-studio:setup` e indique a pasta do estúdio,
   por exemplo `~/projects/motion-studio`. O setup cria `AGENTS.md`, instala
   as skills em `.agents/skills/` e usa o CLI `codex` para os plugins.
3. Abra uma nova sessão na pasta do estúdio. Selecione `motion-studio:film`
   com `$` e descreva o vídeo ou informe o id de um filme existente.

No terminal, se os comandos `motion-*` não estiverem no PATH, use o caminho
de `bin/` do plugin. Exemplo a partir da raiz deste repositório:

```bash
node plugins/motion-studio/bin/motion-setup verificar --agente codex --estudio ~/projects/motion-studio
```

### Claude Code

Instale o [Claude Code](https://code.claude.com) e rode:

```bash
claude plugin marketplace add williamsalmeida/motion-studio-plugin
claude plugin install motion-studio@motion-studio-plugins
```

Abra o Claude Code e rode `/motion-studio:setup`. Use `/reload-plugins` ou
abra uma nova sessão para carregar os plugins e as skills.

### Usar o mesmo estúdio nos dois agentes

Rode o setup de cada agente na mesma pasta. Ele preserva os filmes, o
`.env` e as regras existentes. Cada agente ganha seu arquivo de instruções:
`AGENTS.md` ou `CLAUDE.md`. Para conferir sem instalar, use
`motion-setup verificar --agente codex` ou `motion-setup verificar --agente claude`.
Fora de uma sessão do Codex, o padrão é Claude Code.

### Narração (só quando o filme for narrado)

A chave da ElevenLabs só é pedida quando um filme é narrado. O estúdio para e
pede que você preencha a linha `ELEVENLABS_API_KEY=` no `.env` da pasta de
trabalho, que fica fora do git. A chave nunca passa pelo chat.

`motion-setup voz` confere a chave e mostra a cota restante sem exibir o
valor. Enquanto a chave faltar, os scripts de voz são bloqueados.

## Trabalhar com o estúdio

No Codex, use o seletor de skills (`$`) ou peça, por exemplo,
“Use motion-studio:film para retomar reel-de-lancamento”. No Claude Code:

```text
/motion-studio:film vídeo de 30 s do produto para o Instagram
/motion-studio:film reel-de-lancamento      # retoma um filme na etapa em que parou
/motion-studio:setup                        # confere ou completa a máquina
```

Com os hooks ativos, ao abrir uma sessão na pasta de trabalho, o estúdio mostra:

- os filmes em produção;
- o que falta você decidir;
- se falta algo no equipamento.

## Como um filme é produzido

```text
briefing ─▶ roteiro ─▶ estilo ─▶ voz* ─▶ animatic ─▶ render ─▶ entrega
   ▲           ▲          ▲        ▲         ▲
   └── aprovações: você vê algo concreto e aprova  (* só filme narrado)
```

| Etapa | Você vê e aprova | Libera |
|---|---|---|
| briefing | resumo do briefing | o roteiro |
| roteiro | `SCRIPT.md` | os quadros de estilo |
| estilo | quadros A/B estáticos | a animação e os vídeos de revisão |
| voz | teste de 3–4 vozes, com o custo | a narração completa |
| animatic | página de revisão: animatic, prévias e notas do ciclo | o render final |

As aprovações são cobradas em três camadas:

1. **`motion-production`:** recusa aprovar fora de ordem, sem as suas
   decisões ou sem a sua frase de aprovação. Recusa também aprovar o
   animatic ou concluir o render enquanto uma medição que bloqueia falhar
   (veja [Verificações automáticas](#verificações-automáticas)).
2. **Hook antes de cada comando:**
   - nega `render.mjs video|gif` sem o animatic aprovado;
   - nega `render.mjs animatic|preview` sem o estilo aprovado;
   - nega os scripts de voz enquanto a chave faltar;
   - para `vo.mjs --force` ou um render sem filme identificado ou sem
     `production.json`, pede confirmação no Claude Code. No Codex, bloqueia
     o comando e deixa a execução manual a cargo do usuário.

   Ler ou buscar esses arquivos não aciona nada.
3. **Rodada de ajuste:** derruba as aprovações a partir da etapa afetada.

### Registro de produção

Cada filme tem um `films/<id>/production.json` com:

- as decisões, com o histórico de cada uma;
- as aprovações, com as suas palavras;
- as rodadas de ajuste.

As decisões que são suas aparecem em `motion-production catalogo`: objetivo,
público, formato, duração, narração, fonte das telas, dados, marca, mensagem,
fecho, restrições, abordagem, texto, pronúncias, estilo, voz, velocidade e
destino.

Cada decisão tem um dono:

- `usuario`: você respondeu.
- `delegado`: você mandou o estúdio decidir.
- `agente`: escolha criativa do estúdio, sempre com o motivo.

`motion-production relatorio <id>` separa as suas decisões das do estúdio,
que você pode trocar.

## Verificações automáticas

O `motion-check` mede o filme com números antes que você veja qualquer coisa.
O resultado vai para o registro de produção, e as medições que bloqueiam
travam a aprovação. A skill `review` roda o `motion-check` no ciclo de
qualidade e no render final; você não precisa chamá-lo.

| Comando | Quando | O que mede |
|---|---|---|
| `motion-check <id>` | a partir do animatic, antes de cada página de revisão | renderiza uma prévia nova de cada formato e mede nela |
| `motion-check <id> --final` | depois do render final | o arquivo entregue de cada formato, na forma estrita |

| Medição | Efeito | O que confere |
|---|---|---|
| `video` | bloqueia | o arquivo existe, tem a duração do filme e tem áudio quando o filme tem trilha. No modo final, também tamanho, taxa de quadros, `yuv420p`, BT.709, −14 LUFS e pico de no máximo −1,5 dBTP |
| `vazios` | bloqueia | nenhum quadro chapado por mais de 0,1 s |
| `final` | bloqueia | o filme termina em movimento: no máximo 1,4 s parado no fim |
| `movimento` | só aponta | saltos, paradas secas, arrancadas, degraus e trechos parados, com o corte mais próximo |
| `slide` | só aponta | 11 padrões de slide (rótulo de canto, contador de capítulo, layout de slide, cartão de UI genérico…), lidos da página do filme no Chromium |

Uma medição que bloqueia e não pôde ser feita (a prévia não renderizou, por
exemplo) também trava. `movimento` e `slide` só rodam no modo revisão. O
revisor `frame-reviewer` classifica cada achado como real ou alarme falso.
No Codex, um subagente sem histórico da produção ou uma sessão separada
segue a mesma rubrica de `agents/frame-reviewer.md`.
Os relatórios ficam em `out/<id>/check/revisao-<fmt>.json` e
`out/<id>/check/final-<fmt>.json`.

O `slide` não aponta rótulo nem layout na UI do produto recriada (`data-ui`)
nem na legenda (`data-legenda`, que o kit já põe). A UI real capturada
(`data-ui="captured"`) fica de fora também do cartão de UI genérico. A skill
`motion-studio:scenes` explica quando marcar.

O modo revisão guarda uma marca dos fontes do filme. Editar qualquer arquivo
dele, fora o Markdown e o `production.json`, pede medir de novo antes de
aprovar o animatic. No modo final, a marca é a do arquivo entregue.

**Perfil da peça.** Sai das decisões `objetivo` e `formato`, sem pergunta
nova:

- `filme`: o padrão, como na tabela.
- `banner` (o texto fala em banner): `vazios` só aponta, porque o palco vazio
  entre cartelas é intencional, e `final` não se aplica.
- `loop` (fala em loop ou vinheta): `final` vira a emenda. O último quadro
  precisa levar ao primeiro.

**Limite conhecido.** A medição `final` olha a imagem inteira. Um elemento
fino, como um fio de 10 px, se mexendo sozinho não conta como movimento.
Termine com um movimento maior junto dele; o kit sobe a marca com o fio.

**Alarme falso.** Uma medição que bloqueia só se libera com a sua palavra:

```bash
motion-production liberar <id> --modo revisao --medicao final --nota "<suas palavras>"
```

A liberação vale para a versão medida. Mudou o filme ou o arquivo, a medição
volta a valer. Com mais de um formato, diga qual com `--formato <fmt>`.

## O que o setup instala, e por quê

O critério: entra como cópia no repositório o que não tem de onde ser
instalado, ou o que precisa de versão fixa e adaptada. O resto é instalado da
fonte oficial e continua recebendo atualizações.

| Item | Origem e licença | Como chega | Por quê |
|---|---|---|---|
| `direction` (base: `product-launch-motion`) | AbubakrChan/product-launch-motion, MIT. Os vídeos de exemplo não são licenciados. | **cópia adaptada** em `skills/direction/`, com a técnica original e a `LICENSE` | O original traz as preferências do autor e manda não esperar aprovação, o que contradiz as aprovações do estúdio. A versão fica fixa. |
| `copywriting`, `writing` | skills do autor, sem fonte pública | **incluídas** em `skills/` | Não existem em outro lugar. |
| `claude-animation` | plugin MIT (buildwithhanif/claude-animation-skill) | **instalado** pelo setup | Plugin completo (rigs, scripts), com atualizações do autor. |
| `remotion-*` | remotion-dev/skills, sem licença declarada | **instalado** na pasta de trabalho (`npx skills add`, com a versão do CLI fixa) | Sem licença declarada, não dá para copiar. |
| `playwright-cli` | `@playwright/cli`, Apache-2.0; a skill vem dentro do pacote | **instalado** (npm global; skill no estúdio para Codex, global para Claude Code) | A skill precisa estar na mesma versão do binário. |
| `superpowers` | plugin oficial | **instalado** | Plugin com hooks próprios, no marketplace oficial. |
| `frontend-design` | plugin oficial | **instalado** se não houver uma skill pessoal com o mesmo nome | Evita duplicata. |
| `dataviz` | opcional | nada | Quando não estiver disponível, o estúdio desenha os gráficos com o kit. |
| ffmpeg, Playwright, Chromium | Homebrew e npm | **instalados** | São usados para renderizar. |

O campo `dependencies` do `plugin.json` não instala nada. Se uma dependência
falta, o plugin fica em erro, e numa máquina nova isso desligaria o próprio
setup. Por isso as dependências ficam no `motion-setup`.

## Estrutura

```text
.agents/plugins/marketplace.json    marketplace do Codex
.claude-plugin/marketplace.json     marketplace do Claude Code
plugins/motion-studio/
├── .codex-plugin/plugin.json       manifesto do Codex
├── .claude-plugin/plugin.json      manifesto do Claude Code
├── skills/                         film, setup, direction, scenes, ui-capture, narration, soundtrack, review, copywriting, writing
├── agents/frame-reviewer.md        revisor independente: rubrica de 20 pontos e achados das medições
├── hooks/                          codex.json e hooks.json: SessionStart e PreToolUse
├── bin/                            motion-setup, motion-production, motion-new-film, motion-check
├── kit/base, kit/narrated          filme sem narração e a sobreposição narrada
├── workspace/                      modelo da pasta de trabalho que o setup cria
├── scripts/lib/                    catálogo do fluxo, estado, setup, dependências, .env
├── scripts/lib/check/              medições do motion-check e os avisos de licença (LICENSES.md)
└── tests/                          node --test
```

## Atualizar

Na publicação, mantenha a mesma `version` em `plugins/motion-studio/.codex-plugin/plugin.json`
e `plugins/motion-studio/.claude-plugin/plugin.json`. Nas outras máquinas,
rode os comandos do agente usado:

```bash
# Codex
codex plugin marketplace upgrade motion-studio-plugins
codex plugin add motion-studio@motion-studio-plugins

# Claude Code
claude plugin marketplace update motion-studio-plugins
claude plugin update motion-studio@motion-studio-plugins
```

Abra uma nova sessão, revise os hooks alterados e rode a skill de setup.

## Licença

MIT. Veja `LICENSE`. O estúdio adapta material de três projetos abertos:

| Projeto | Licença | O que veio | Licença original e avisos |
|---|---|---|---|
| [product-launch-motion](https://github.com/AbubakrChan/product-launch-motion), © 2026 Abubakr Chan | MIT | a skill `direction` | `plugins/motion-studio/skills/direction/LICENSE` |
| [motionmaxxing](https://github.com/Tejashmakwana/motionmaxxing), de Tejas Makwana | Apache-2.0 | as medições `video`, `vazios`, `final` e `slide` | `plugins/motion-studio/scripts/lib/check/LICENSE-motionmaxxing` |
| [cinetic](https://github.com/Leonxlnx/cinetic), © 2026 Leonxlnx | MIT | as medições `movimento` e a emenda do `loop`, e a rubrica de 20 pontos do `frame-reviewer` | `plugins/motion-studio/scripts/lib/check/LICENSE-cinetic` |

O código das medições é reescrito em Node, sem cópia literal. O commit de
origem, o aviso do `NOTICE` do motionmaxxing, o que veio de cada arquivo e as
notas de mudança que a Apache-2.0 exige ficam em
`plugins/motion-studio/scripts/lib/check/LICENSES.md`.

## Desenvolvimento

```bash
cd plugins/motion-studio && npm test
claude plugin validate . --strict && claude plugin validate ../.. --strict
```

Os testes de integração usam o ffmpeg do PATH e o Playwright do estúdio de
trabalho: `MOTION_STUDIO_NODE_MODULES` aponta o node_modules exato,
`MOTION_STUDIO_DIR` aponta o estúdio, e sem nenhum dos dois vale
`~/projects/motion-studio`.

Para testar a instalação do clone sem trocar a origem de um marketplace já
cadastrado, rode na raiz do repositório:

```bash
(
  export CODEX_HOME="$(mktemp -d)"
  codex plugin marketplace add "$PWD"
  codex plugin add motion-studio@motion-studio-plugins
  codex plugin list --marketplace motion-studio-plugins
)
```

Com o repositório clonado, `claude --plugin-dir plugins/motion-studio`
carrega o estúdio sem instalar. Com o marketplace apontando para o clone
local, as edições valem na sessão seguinte ou depois de `/reload-plugins`.
