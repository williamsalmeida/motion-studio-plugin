---
name: review
description: Use antes de mostrar qualquer quadro, prévia ou vídeo de um filme do estúdio de motion ao usuário, ao montar a página de revisão de uma rodada, e ao fazer, verificar e entregar o render final.
---

# Revisão, render final e entrega

Nada chega ao usuário sem passar pelo ciclo abaixo. Ele vale para quadros de
estilo, animatic e render.

No Codex, use o caminho absoluto dos comandos `motion-*` em `../../bin/`,
relativo à pasta deste `SKILL.md`. Rode-os a partir do estúdio. Antes do
primeiro vídeo de revisão, confira `motion-production portao <id> previa`.
Só prossiga com código de saída 0.

## Ciclo de qualidade (antes de mostrar)

1. Rode `node --test films/<id>/tests/*.test.mjs` e
   `node films/<id>/render.mjs verify`. Os dois precisam passar.
2. A partir do animatic, rode `motion-check <id>`. Ele renderiza uma prévia
   de cada formato e mede: `video`, `vazios` e `final` bloqueiam;
   `movimento` e `slide` só apontam. O relatório de cada formato fica em
   `out/<id>/check/revisao-<fmt>.json`.
   - Bloqueante em falha: corrija e rode de novo.
   - Bloqueante que parece alarme falso: mostre ao usuário. Só com o ok dele,
     rode `motion-production liberar <id> --modo revisao --medicao <medicao> --nota "<palavras dele>"`
     (com `--formato <fmt>` quando o filme tem mais de um). Nunca libere por
     conta própria.
   - No estilo, o `motion-check` não roda (sai 2: ainda não há prévia).
   - O perfil da peça sai das decisões `objetivo` e `formato` e ajusta as
     bloqueantes. `filme` é o padrão. `banner`: `vazios` só aponta e `final`
     não se aplica. `loop` (loop ou vinheta): `final` vira a emenda do último
     quadro com o primeiro. Se o perfil saiu errado, corrija a decisão com
     `motion-production decidir`, não a medição.
3. Rode `node films/<id>/render.mjs sheet --tag vN` e **olhe** a folha
   com a ferramenta de imagens (`view_image` ou `Read`).
4. Peça uma revisão independente. Passe o id, a fase, o caminho da folha
   (no estilo, dos quadros A/B) e os relatórios do passo 2.
   - Claude Code: use o agente `motion-studio:frame-reviewer`.
   - Codex: se puder delegar, use um subagente sem histórico da produção.
     Passe os caminhos absolutos de `../../agents/frame-reviewer.md` e
     `../../bin/` a partir desta pasta. Peça que siga a rubrica do arquivo.
     Sem delegação, peça uma revisão em outra sessão com as mesmas instruções.
   - Aguarde os 20 pontos com evidência, a classificação dos achados de
     `movimento` e `slide` e os bugs bloqueantes. Não substitua a revisão
     independente pela sua própria nota.
5. Decida pela nota (de 20):
   - **17–20:** pode mostrar, se não houver bug bloqueante;
   - **13–16:** corrija os pontos que falharam e volte ao passo 1;
   - **12 ou menos:** reestruture (história, composição, cenas) antes de
     mexer em movimento, e volte ao passo 1.

   Um bug bloqueante (texto cortado, sobreposição, salto de um quadro, cena
   anterior sobrando) limita a nota a 14. Corrija-o sempre, qualquer que seja
   a nota.
6. Nos cortes, gere stills a ±0,1 s de cada corte
   (`render.mjs stills --at ...`). Nenhum quadro pode sair vazio ou com
   sobreposição.
7. Em movimento: `render.mjs preview --from A --to B` nos trechos com cursor,
   morph e whip. Quadro parado não prova o tempo.

Passar no `motion-check` é necessário, não suficiente. Pixels não veem uma
pausa sem nada para ler, o mesmo layout três batidas seguidas ou um filme sem
história. A rubrica continua obrigatória.

Registre a pontuação e as medições na página de revisão. Elas são a prova do
ciclo.

## Página de revisão

1. Copie `review-template.html` (nesta pasta) para
   `out/<id>/review/index.html` e preencha os campos `{{…}}`. Apague os
   blocos que não são da fase; cada um diz a sua.
2. Guarde as mídias da rodada em `out/<id>/review/rN/`:
   - estilo: os quadros A/B de cada bloco-chave;
   - voz: as amostras do teste de vozes;
   - do animatic em diante: o animatic de cada formato
     (`render.mjs animatic --tag rN` grava `animatic-<fmt>.mp4`), as prévias,
     `mix.m4a` e a folha de contato.
3. A página abre com o bloco **Decidir nesta rodada**. Ele traz o portão
   (`motion-production status <id>`) e as perguntas numeradas.
4. As decisões vêm de `motion-production relatorio <id>`. Rodadas anteriores
   ficam no fim, com links.
5. A seção **Ciclo de qualidade** traz os 20 pontos do revisor com a
   evidência, a nota e o teto por bug. Abaixo, as medições de cada formato:
   o estado e o resumo de cada uma, os números (tempo parado no fim, fração
   parada, quantidade de achados), cada achado de `movimento` e `slide` com
   a classificação do revisor e as liberações da rodada
   (`motion-production status <id>`).
6. Entregue o caminho da página de revisão. No macOS, se permitido, abra-a
   com `open out/<id>/review/index.html`.

## Render final (depois de `aprovar <id> animatic`)

1. Rode `motion-production portao <id> final`. Só com saída 0, arquive o
   render anterior, se existir, em `out/<id>/archive/` com um nome descritivo.
2. Rode `node films/<id>/render.mjs video --workers 6`.
3. Rode `motion-check <id> --final`. Ele mede o arquivo entregue de cada
   formato na forma estrita: duração, tamanho, taxa de quadros, `yuv420p`,
   BT.709, áudio, −14 LUFS e pico de no máximo −1,5 dBTP, mais `vazios` e
   `final`. O relatório fica em `out/<id>/check/final-<fmt>.json`.
   - Entrega fora do padrão (o GIF de um banner): `motion-check <id> --final --fmt <fmt> --arquivo <caminho>`.
   - Filme sem áudio de propósito: `motion-check <id> --final --mudo`.
   - Falha: corrija e renderize de novo. Alarme falso só se libera com o ok do
     usuário: `motion-production liberar <id> --modo final --medicao <medicao> --nota "<palavras dele>"`.
4. O `motion-check` não confere as emendas dos segmentos dos workers. O
   quadro do MP4 na fronteira de cada segmento precisa bater com o still do
   mesmo t. Meça com PSNR: o quadro certo dá em torno de 40 dB; o vizinho cai
   bem abaixo onde há movimento.
5. Olhe de verdade um storyboard de 1 quadro por segundo.
6. Rode `motion-production concluir <id> render --nota "<arquivo, duração, LUFS, pico>"`.
   Ele recusa enquanto o modo final tiver falha sem liberação.

Se algo falhar, use `superpowers:systematic-debugging`. Um verify que
diverge numa região só costuma ser estado vazando. Veja
`motion-studio:scenes`.

Para achar a região, pinte o mesmo t nas duas ordens do verify e faça a
máscara de diferença:
`ffmpeg -i a.png -i b.png -filter_complex blend=all_mode=difference`.
Desvio de um nível de cor costuma ser transform quase zero ou escala
animada, não lógica.

## Entrega

1. Copie para o destino (decisão `destino`). Arte que substitui uma já
   publicada leva nome de arquivo novo, porque o cache do site pode prender a
   antiga.
2. Atualize a seção "Estado" do `films/<id>/README.md` e a memória do
   projeto: o que foi entregue, onde está e o que segue simulado.
3. Rode `motion-production concluir <id> entrega`.
4. Use `superpowers:verification-before-completion` antes de dizer que
   terminou.
