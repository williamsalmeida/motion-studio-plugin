// As demais regras do verificador de slide (C2, C4–C7, D1, P1, T1, V5) como
// funções puras sobre leituras sintéticas: para cada uma, um caso que aciona e
// outro que não, e as isenções de legenda e UI do produto.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { avaliarSlide } from '../scripts/lib/check/slide-regras.mjs'
import { amostra, bloco, da, forma, leitura } from './apoio/slide.mjs'

/** Achados de uma regra numa amostra parada com estes blocos (e formas). */
const em = (regra, blocos, opcoes) => da(regra, avaliarSlide([amostra(blocos, opcoes)]))

/** No meio do quadro, longe de canto e borda (não aciona C1). */
const meio = { x: 800, y: 500 }

describe('caixa-alta espaçada (C2)', () => {
  test('rótulo pequeno em caixa-alta com letras espaçadas aciona, com o espaçamento na nota', () => {
    const achados = avaliarSlide([amostra([bloco('NOVIDADE', { ...meio, caixaAlta: true, ls: 0.12 })])]).filter((a) => a.regra === 'C2')
    assert.deepEqual(da('C2', achados), ['C2 NOVIDADE'])
    assert.equal(achados[0].nome, 'caixa-alta espaçada')
    assert.match(achados[0].nota, /0,12 em/)
  })

  test('sem espaçamento, texto grande ou sem letras não aciona', () => {
    assert.deepEqual(em('C2', [bloco('NOVIDADE', { ...meio, caixaAlta: true, ls: 0.02 })]), [])
    assert.deepEqual(em('C2', [bloco('NOVIDADE', { ...meio, caixaAlta: true, ls: 0.12, px: 60 })]), [])
    assert.deepEqual(em('C2', [bloco('2026', { ...meio, caixaAlta: true, ls: 0.12 })]), [])
    assert.deepEqual(em('C2', [bloco('novidade', { ...meio, ls: 0.12 })]), [])
  })
})

describe('metadado de produção (C4)', () => {
  test('BPM, FPS, resolução, timecode, REC, versão e © acionam', () => {
    for (const texto of ['120 BPM', '60 FPS', 'FRAME 042', 'QUADRO 12', '1920×1080', 'T+1.6', '00:01:24:12', '0:03.250', 'REC', 'v1.2', '© 2026 Acme']) {
      assert.deepEqual(em('C4', [bloco(texto, meio)]), [`C4 ${texto}`], texto)
    }
  })

  test('frases comuns, horário solto em texto grande e versão grande não acionam', () => {
    for (const texto of ['uma forma que muda', 'ver mais', 'recado', 'fps baixo é ruim']) assert.deepEqual(em('C4', [bloco(texto, meio)]), [], texto)
    assert.deepEqual(em('C4', [bloco('00:01:24', { ...meio, px: 72 })]), [])
    assert.deepEqual(em('C4', [bloco('v2.0', { ...meio, px: 60 })]), [])
  })
})

describe('microtexto mono (C5)', () => {
  test('texto pequeno em fonte mono aciona', () => {
    assert.deepEqual(em('C5', [bloco('build 2f9c1', { ...meio, mono: true })]), ['C5 build 2f9c1'])
  })

  test('mono grande ou texto pequeno sem mono não aciona', () => {
    assert.deepEqual(em('C5', [bloco('npm i acme', { ...meio, mono: true, px: 64 })]), [])
    assert.deepEqual(em('C5', [bloco('build 2f9c1', meio)]), [])
  })
})

describe('barra de cabeçalho ou rodapé (C6)', () => {
  /** Achados de C6 numa amostra só com formas. */
  const barras = (formas) => avaliarSlide([amostra([], { formas })]).filter((a) => a.regra === 'C6')

  test('faixa preenchida de largura cheia no alto aciona, com a posição e a nota', () => {
    const achados = barras([forma({ x: 0, y: 0, w: 1920, h: 90, alfa: 0.9 })])
    assert.equal(achados.length, 1)
    assert.equal(achados[0].posicao, 'no alto no centro')
    assert.match(achados[0].nota, /faixa .* no alto \(preenchida\)/)
    assert.match(achados[0].texto, /^<div#f\d+>$/)
  })

  test('fio fino de meia largura embaixo aciona', () => {
    const achados = barras([forma({ x: 200, y: 1000, w: 1100, h: 2, alfa: 0.8 })])
    assert.equal(achados.length, 1)
    assert.match(achados[0].nota, /fio .* embaixo/)
  })

  test('rótulos pequenos à esquerda e à direita na mesma linha do rodapé acionam', () => {
    const achados = avaliarSlide([amostra([bloco('Acme', { x: 300, y: 1010 }), bloco('Lançamento', { x: 1400, y: 1012 })])]).filter((a) => a.regra === 'C6')
    assert.deepEqual(da('C6', achados), ['C6 Acme | Lançamento'])
    assert.match(achados[0].nota, /esquerda e à direita/)
  })

  test('faixa no meio, faixa estreita, fundo cheio, mídia e cartão não acionam', () => {
    assert.deepEqual(barras([forma({ x: 0, y: 480, w: 1920, h: 90 })]), [])
    assert.deepEqual(barras([forma({ x: 0, y: 0, w: 600, h: 90 })]), [])
    assert.deepEqual(barras([forma({ x: 0, y: 0, w: 1920, h: 1080 })]), [])
    assert.deepEqual(barras([forma({ x: 0, y: 0, w: 1920, h: 90, midia: true })]), [])
    assert.deepEqual(barras([forma({ x: 0, y: 0, w: 1920, h: 90, propriaSuperficie: true })]), [])
    assert.deepEqual(barras([forma({ x: 0, y: 0, w: 1920, h: 90, alfa: 0.05 })]), [])
  })

  test('rótulos do rodapé que não estão parados não acionam a linha', () => {
    const blocos = [bloco('Acme', { x: 300, y: 1010 }), bloco('Lançamento', { x: 1400, y: 1012 })]
    const seguinte = leitura([bloco('Acme', { x: 380, y: 1010 }), bloco('Lançamento', { x: 1400, y: 1012 })])
    assert.deepEqual(da('C6', avaliarSlide([amostra(blocos, { seguinte })])), [])
  })
})

describe('linha pequena sobre título (C7)', () => {
  const kicker = (resto = {}) => bloco('NOVO RECURSO', { x: 300, y: 400, px: 30, ...resto })
  const titulo = (resto = {}) => bloco('Uma forma que muda', { x: 300, y: 450, w: 1200, px: 96, ...resto })

  test('texto pequeno logo acima de um título, alinhado à esquerda, aciona com o título na nota', () => {
    const achados = avaliarSlide([amostra([kicker(), titulo()])]).filter((a) => a.regra === 'C7')
    assert.deepEqual(da('C7', achados), ['C7 NOVO RECURSO'])
    assert.match(achados[0].nota, /sobre o título "Uma forma que muda"/)
    assert.ok(achados[0].caixa.y1 > 0.5, JSON.stringify(achados[0].caixa))
  })

  test('centrados um sobre o outro também aciona', () => {
    assert.deepEqual(em('C7', [kicker({ x: 860 }), titulo({ x: 360 })]), ['C7 NOVO RECURSO'])
  })

  test('longe do título, desalinhado, título pequeno ou rótulo grande não aciona', () => {
    assert.deepEqual(em('C7', [kicker({ y: 200 }), titulo()]), [])
    assert.deepEqual(em('C7', [kicker({ x: 900 }), titulo()]), [])
    assert.deepEqual(em('C7', [kicker(), titulo({ px: 50 })]), [])
    assert.deepEqual(em('C7', [kicker({ px: 60 }), titulo({ px: 130 })]), [])
  })

  test('linha sobre título em movimento não aciona', () => {
    const seguinte = leitura([kicker({ y: 380 }), titulo()])
    assert.deepEqual(da('C7', avaliarSlide([amostra([kicker(), titulo()], { seguinte })])), [])
  })
})

describe('layout de slide (D1)', () => {
  const titulo = (resto = {}) => bloco('Menos cliques, mais vendas', { x: 120, y: 420, w: 900, px: 96, ...resto })
  const d1 = (blocos, opcoes) => avaliarSlide([amostra(blocos, opcoes)]).filter((a) => a.regra === 'D1')

  test('título à esquerda com cartão à direita aciona, com a evidência na nota', () => {
    const cartao = forma({ x: 1150, y: 300, w: 650, h: 480, propriaSuperficie: true, raioPct: 4 })
    const achados = d1([titulo()], { formas: [cartao] })
    assert.deepEqual(da('D1', achados), ['D1 Menos cliques, mais vendas'])
    assert.match(achados[0].nota, /título à esquerda com .*à direita/)
    assert.equal(achados[0].posicao, 'no meio à esquerda')
  })

  test('subtítulo, linha sobre o título ou duas linhas também são evidência', () => {
    assert.match(d1([titulo(), bloco('Checkout em um passo.', { x: 120, y: 550, w: 600, px: 40 })])[0].nota, /subtítulo "Checkout em um passo\."/)
    assert.match(d1([bloco('NOVO', { x: 120, y: 370, px: 30 }), titulo()])[0].nota, /linha sobre o título "NOVO"/)
    assert.match(d1([titulo({ linhas: 2 })])[0].nota, /2 linhas/)
  })

  test('título à esquerda sozinho, numa linha, também aponta, com a ressalva', () => {
    assert.match(d1([titulo()])[0].nota, /numa linha só/)
  })

  test('título centrado, pequeno, menor que outro texto da tela ou em movimento não aciona', () => {
    assert.deepEqual(d1([titulo({ alinhamento: 'center' })]), [])
    assert.deepEqual(d1([titulo({ x: 510 })]), [])
    assert.deepEqual(d1([titulo({ px: 48 })]), [])
    assert.deepEqual(d1([titulo(), bloco('2x', { x: 1300, y: 300, w: 400, px: 200 })]), [])
    assert.deepEqual(d1([titulo()], { seguinte: leitura([titulo({ x: 160 })]) }), [])
  })
})

describe('título digitado letra a letra (T1)', () => {
  const titulo = (texto, resto = {}) => bloco(texto, { id: 7, x: 600, y: 480, w: 700, px: 96, alinhamento: 'center', ...resto })
  /** O título lido em t e 0,1 s depois. */
  const digitando = (antes, depois, opcoes = {}) => avaliarSlide([amostra([titulo(antes)], { ...opcoes, seguinte: leitura([titulo(depois)]) })]).filter((a) => a.regra === 'T1')

  test('título que cresce no meio de uma palavra em 0,1 s aciona', () => {
    const achados = digitando('Uma for', 'Uma forma')
    assert.equal(achados.length, 1)
    assert.equal(achados[0].texto, 'Uma for → Uma forma')
    assert.match(achados[0].nota, /cresceu letra a letra \(7 → 9 caracteres em 0,1 s\)/)
    assert.deepEqual(achados[0].instantes, [{ t: 1.34, batida: 2 }])
  })

  test('no fim do filme a segunda leitura vem antes, e a ordem se inverte', () => {
    const a = { t: 2.9, batida: 5, leitura: leitura([titulo('Uma forma')]), tSeguinte: 2.8, seguinte: leitura([titulo('Uma for')]) }
    assert.equal(avaliarSlide([a]).filter((x) => x.regra === 'T1').length, 1)
  })

  test('cursor ao lado do título aciona, como forma fina ou caractere no fim', () => {
    const cursor = forma({ x: 1305, y: 485, w: 6, h: 100 })
    const [comForma] = avaliarSlide([amostra([titulo('Uma forma')], { formas: [cursor] })]).filter((a) => a.regra === 'T1')
    assert.match(comForma.nota, /cursor/)
    assert.equal(avaliarSlide([amostra([titulo('Uma forma|')])]).filter((a) => a.regra === 'T1').length, 1)
  })

  test('palavra inteira que entra, título parado e texto pequeno crescendo não acionam', () => {
    assert.deepEqual(digitando('Uma forma', 'Uma forma que'), [])
    assert.deepEqual(digitando('Uma forma', 'Uma forma'), [])
    const pequeno = (texto) => bloco(texto, { id: 8, ...meio })
    assert.deepEqual(da('T1', avaliarSlide([amostra([pequeno('Uma for')], { seguinte: leitura([pequeno('Uma forma')]) })])), [])
  })
})

describe('barra de progresso (P1)', () => {
  /** A mesma barra fina (id 50) em amostras seguidas, com estas larguras em px. */
  const serie = (larguras, resto = {}) =>
    larguras.map((w, i) => amostra([], { t: 0.25 + i * 0.5, batida: i, formas: [forma({ id: 50, x: 0, y: 1060, w, h: 8, ...resto })] }))
  const p1 = (amostras) => avaliarSlide(amostras).filter((a) => a.regra === 'P1')

  test('barra fina que cresce ao longo do filme aciona, com todos os instantes', () => {
    const achados = p1(serie([200, 500, 900, 1300]))
    assert.equal(achados.length, 1)
    assert.equal(achados[0].texto, '<div#f50>')
    assert.deepEqual(
      achados[0].instantes.map((i) => i.batida),
      [0, 1, 2, 3],
    )
    assert.match(achados[0].nota, /cresce de 10 % a 68 % da largura entre 0,25 s e 1,75 s/)
    assert.equal(achados[0].posicao, 'embaixo no centro')
  })

  test('barra parada, que vai e volta, em menos de 3 amostras, grossa ou num cartão não aciona', () => {
    assert.deepEqual(p1(serie([900, 900, 900, 900])), [])
    assert.deepEqual(p1(serie([200, 900, 200, 900, 200])), [])
    assert.deepEqual(p1(serie([200, 1300])), [])
    assert.deepEqual(p1(serie([200, 500, 900, 1300], { h: 40 })), [])
    assert.deepEqual(p1(serie([200, 500, 900, 1300], { superficie: 3 })), [])
    assert.deepEqual(p1(serie([200, 500, 900, 1300], { marca: 'ui' })), [])
  })
})
