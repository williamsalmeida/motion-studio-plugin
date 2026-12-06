# Origem e licenças do código das medições (`motion-check`)

As medições deste diretório são reescritas em Node de código aberto de
terceiros. Não há cópia literal: a técnica, as medidas e os limiares vêm das
fontes abaixo, e o código é novo. Os avisos de licença ficam aqui, junto do
código, como as licenças pedem.

## motionmaxxing (Apache-2.0)

- Projeto: motionmaxxing, <https://github.com/Tejashmakwana/motionmaxxing>,
  commit `8c8ec0f2a6f6c9a0da15cd24f7b1298ab298368c`.
- Licença: Apache License, Version 2.0. Texto completo em
  [`LICENSE-motionmaxxing`](LICENSE-motionmaxxing).
- Aviso do `NOTICE` do original (a parte que cobre o trabalho usado aqui):

  > motionmaxxing: looksmaxxing for motion graphics
  > Made by Tejas Makwana (x.com/makwanatejas170) · github.com/Tejashmakwana/motionmaxxing
  > Lives inside FinalMotion · finalmotion.video
  >
  > This product is licensed under the Apache License, Version 2.0 (see LICENSE).
  > That license covers the original work in this repository: SKILL.md, references/,
  > scripts/, templates/, examples/, taste/, library/, docs/, runtime/motion.js,
  > runtime/hero3d/hero3d.js, runtime/native-ui/ and the original images and films
  > in docs/media/ and studies/.

  Os componentes de terceiros que o `NOTICE` lista (GSAP, three.js,
  opentype.js, Inter e as marcas de exemplo) não foram usados aqui.

### O que veio de onde

| Arquivo daqui | Origem no motionmaxxing |
|---|---|
| `luma.mjs` | `scripts/look.py`, `analyse()` e `runs_below()`: luma 96×54 com `scale=…:flags=area,format=gray`, média, desvio, amplitude e diferença média por quadro |
| `video.mjs` | `scripts/look.py`, gate G0 (render existe) |
| `vazios.mjs` | `scripts/look.py`, gate G2 (sem quadro vazio) |
| `final.mjs` | `scripts/look.py`, gate G3 (tempo parado no fim) |
| `ffmpeg.mjs` | `scripts/look.py`, `probe()`, a decodificação por pipe e a leitura do `ebur128` |
| `slide-pagina.mjs` | `scripts/lint.mjs`, `window.__lintScan()`: blocos de texto, formas e superfícies lidos do DOM |
| `slide-regras.mjs` | `scripts/lint.mjs`, `evalSample()`, `evalTyping()` e a série de barras do `main`: as regras C1–C7, D1, P1, T1 e V5 (com os sinais de V1–V4), a leitura estável e a junção dos achados (`addHit`) |
| `slide.mjs` | `scripts/lint.mjs`, a amostragem com leitura dupla (t e t + 0,1 s) |
| `navegador.mjs` | o servidor estático do `render.mjs` do kit (do estúdio, não do motionmaxxing) |

### Notas de mudança (exigidas pela Apache-2.0, seção 4b)

Mudanças em relação ao `look.py` original, feitas para o estúdio:

- **Linguagem:** reescrito de Python para Node (ES modules, sem dependências).
  A decisão fica em funções puras sobre os quadros; o ffmpeg só decodifica.
- **Taxa de análise:** o vídeo é normalizado a 30 fps (`fps=30` antes do
  `scale`), inclusive o render final a 60 fps, para os limiares do original
  (pensados para 30 fps) continuarem valendo. O original analisa na taxa do
  arquivo.
- **Vazios (G2):** o limite "mais de 3 quadros seguidos" virou "mais de 0,1 s",
  igual a 3 quadros na taxa de análise. Mesmos limiares de quadro chapado
  (desvio < 1,5 e amplitude < 8).
- **Final (G3):** mantidos o limiar de mudança (0,35), o máximo de 1,4 s e a
  nota abaixo de 0,6 s (que aqui é o estado `aviso`). Deriva lenta continua
  contando como parada, de propósito. Saiu a regra da fatia do último plano
  (≤ 25 % do filme), fora do escopo do estúdio.
- **Vídeo (G0):** a duração esperada vem da timeline do filme (`DURATION`), e o
  áudio é exigido salvo com `--mudo`. A forma estrita do modo final soma o que
  o original não confere: tamanho do formato, taxa de quadros do filme,
  `yuv420p`, BT.709 (espaço, primárias e transferência) e loudness de
  −14 ± 0,5 LUFS integrado (o original só apontava loudness longe de −14).
- **Saída:** os estados (`ok`, `falha`, `aviso`, `nao-se-aplica`,
  `nao-mediu`), as mensagens em pt-BR com onde e como resolver, o relatório
  JSON por formato e o registro no `production.json` são do estúdio. Saíram a
  folha de contato, a detecção de cortes, os quadros antes do corte e a
  auditoria de áudio do original.

Mudanças em relação ao `lint.mjs` original (gate G5, verificador de slide):

- **Linguagem e navegador:** a extração roda no Chromium do Playwright do
  estúdio, não por CDP direto. A página é a do filme (`films/<id>/index.html`),
  servida por um servidor local preso à raiz do estúdio, e o instante se
  escolhe com `window.seek(t)` mais dois quadros pintados (o protocolo do
  `render.mjs` do kit), em vez de `__seek`, `__timelines` ou GSAP.
- **Amostragem:** uma amostra por batida, no meio dela (`BEAT` da timeline),
  no máximo 48, espalhadas pelo filme inteiro. Sem `BEAT`, a do original
  (entre 12 e 36). A segunda leitura (0,1 s depois, ou antes no fim) é a do
  original.
- **Tamanho de texto:** "pequeno" é abaixo de 56 px num quadro de 1080 p,
  medido no lado curto (vale para 16:9 e 9:16), no lugar de 4 % da altura
  (C1, C5, C7 e a versão do C4) e de 4,5 % (C2 e a linha de rótulos do C6).
  O contador de capítulo e o metadado de produção mantêm o teto do original
  (6 % da altura de um quadro de 1080 p, 64,8 px), e o "01" solto exige texto
  pequeno. Título continua a partir de 5 % da altura (54 px em 1080 p).
- **Medidas em pixels:** as que o original fixava para 1920×1080 (o fio de
  até 4 px do C6, a largura do cursor do T1, a altura da barra do P1 e o
  tamanho do ponto de status) escalam pelo lado curto do quadro real.
- **Português:** o contador de capítulo também reconhece capítulo, cena, ato,
  passo, parte, etapa, episódio, filme, tomada, compasso e batida, e aceita
  letras acentuadas onde o original pedia `[A-Za-z]`. O metadado aceita
  "QUADRO n" além de "FRAME n"; a saudação aceita bom dia, boa tarde, boa
  noite, bem-vindo de volta e oi/olá com exclamação; a linha rótulo · valor
  aceita letras acentuadas e "R$".
- **V1–V4 como sinais:** saudação, rótulo · valor, ponto de status e cinza
  zinc não são achados próprios, só os sinais do cartão de UI genérico (V5),
  que aparece quando o mesmo cartão (ou a página) junta dois ou mais.
- **Severidade:** tudo é indicativo. No D1 ficou só o caso que o original
  reprova (título à esquerda com subtítulo, linha sobre ele, cartão ou mídia
  à direita, ou 2 linhas ou mais); o título solto numa linha só, que o
  original só avisava, não aponta. No T1 a nota diz se o texto cresceu letra a
  letra ou se só há cursor.
- **Isenções:** além do `data-ui` e dos cartões do original, a legenda
  (`data-legenda`, que o kit põe nas legendas) conta como superfície e fica
  fora das regras de rótulo e layout, inclusive das formas (barras, cursor,
  barra de progresso) e dos sinais do cartão de UI genérico.
- **Saída:** tudo é indicativo (estado `aviso`, nunca bloqueia); cada achado
  traz a regra, os instantes em segundos e batidas, o texto, a caixa e a
  posição no quadro em palavras, com a nota do original traduzida.

## cinetic (MIT)

- Projeto: cinetic, <https://github.com/Leonxlnx/cinetic>, commit
  `95252313ff821e8c450455e13bdf013acb557369`.
- Licença: MIT, `Copyright (c) 2026 Leonxlnx`. Texto completo em
  [`LICENSE-cinetic`](LICENSE-cinetic).

### O que veio de onde

| Arquivo daqui | Origem no cinetic |
|---|---|
| `emenda.mjs` (e `lerEmenda` em `ffmpeg.mjs`) | `skills/cinetic/kit/scripts/frames.mjs`, `loopSeam()` e a regra que reprova o loop no `check`: último quadro contra o primeiro e contra o penúltimo, em RGB com o lado maior de 192 px, células de 8×8 px |

### Notas de mudança

- **Limiares:** os do original. A emenda falha quando a média passa de
  max(1,2 %, 2 · passo + 0,4 %) ou a pior célula passa de
  max(10 %, 2 · passo + 3 %), sendo o passo a diferença entre o penúltimo e o
  último quadro do próprio filme.
- **Leitura:** o original lê o primeiro quadro e o último segundo (`-sseof -1`)
  em duas chamadas; aqui uma leitura só do arquivo inteiro, na taxa dele
  (`-fps_mode passthrough`), guarda o primeiro e os dois últimos quadros.
- **Saída:** no perfil `loop` do estúdio, a emenda ocupa o lugar da medição
  `final` (bloqueia), com o estado, o resumo em pt-BR e como resolver.
