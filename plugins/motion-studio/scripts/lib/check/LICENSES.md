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

## cinetic (MIT)

- Projeto: cinetic, <https://github.com/Leonxlnx/cinetic>,
  commit `95252313ff821e8c450455e13bdf013acb557369`.
- Licença: MIT. Aviso de copyright e de permissão do original:

  ```
  MIT License

  Copyright (c) 2026 Leonxlnx

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
  ```

### O que veio de onde

| Arquivo daqui | Origem no cinetic |
|---|---|
| `movimento.mjs` | `skills/cinetic/kit/scripts/frames.mjs`, `measureMotion()` e seus auxiliares (`motionQuantile`, `motionGroups`, `motionPosition`): ruído e limiar de célula em movimento, cortes declarados e detectados, saltos, paradas secas, arrancadas do repouso, degraus e trechos parados |
| `movimento-ffmpeg.mjs` | `skills/cinetic/kit/scripts/frames.mjs`, `motionFrames()`: luma de 160 px de largura com `scale=…:flags=area,format=gray` por pipe, diferença média por célula da grade 8×8 |

### Notas de mudança

Mudanças em relação ao `frames.mjs` original, feitas para o estúdio:

- **Reescrita:** código novo em Node, separado em funções puras sobre os
  quadros (`movimento.mjs`) e I/O (`movimento-ffmpeg.mjs`); nomes, padrões e
  mensagens em pt-BR. Mantidos os limiares do original: ruído no quantil 0,2,
  célula em movimento em `max(0,35, min(3, 4·ruído + 0,2))`, grupos de 2+
  células, as janelas de 3, 4–6 e 10 quadros, trecho parado acima de 8
  quadros e o 1,5 s final fora dos trechos parados.
- **Taxa:** o vídeo é normalizado a 30 fps (`fps=30` antes do `scale`) e o
  instante de cada quadro é `quadro / 30`. O original lê na taxa e nos
  timestamps do arquivo; os limiares em quadros dele são pensados a 30 fps.
- **Cortes declarados:** vêm de `EV.cuts` da timeline (em batidas),
  convertidos em segundos pelo grid de `audio/beats.json` (ou pelo `BEAT`) e
  em quadros da prévia (`relogio.mjs`, código do estúdio). A supressão em
  volta de um corte declarado é a do original, mas a lista de cortes traz um
  só por declarado (o original listava cada quadro com mudança a até 2
  quadros dele).
- **O que saiu:** as caudas de movimento (`tails`, `medianTail`), as manchas
  pretas transitórias (`unpaintedRegions`), as estatísticas por ladrilho
  16×16, o trecho (`--range`) com contexto e a linha de resumo em inglês. A
  medição de vazios do estúdio (`vazios.mjs`) cobre os quadros chapados.
- **Saída:** a medição só aponta: `aviso` com os achados ou `ok`, nunca
  `falha`. Cada achado traz o tipo, os quadros, os segundos, as batidas, a
  posição na grade e o corte mais próximo; o relatório JSON por formato e o
  registro no `production.json` são do estúdio.
