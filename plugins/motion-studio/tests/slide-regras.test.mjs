// Regras do verificador de slide como funções puras, sobre leituras sintéticas
// da página (o formato que a extração no navegador devolve).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { avaliarSlide, REGRAS_DO_SLIDE } from '../scripts/lib/check/slide-regras.mjs'

const W = 1920
const H = 1080

/** Bloco de texto em pixels de um quadro 1920×1080 (a extração entrega frações). */
function bloco(texto, { x = 40, y = 30, w = 200, px = 32, ...resto } = {}) {
  return {
    id: resto.id ?? texto.length,
    texto,
    x0: x / W,
    y0: y / H,
    x1: (x + w) / W,
    y1: (y + px * 1.2) / H,
    fs: px / H,
    ls: 0,
    caixaAlta: false,
    mono: false,
    peso: 400,
    cor: [20, 20, 20, 1],
    alinhamento: 'left',
    linhas: 1,
    superficie: 0,
    capturada: false,
    marca: null,
    trecho: `<div> ${JSON.stringify(texto)}`,
    ...resto,
  }
}

const leitura = (blocos, formas = []) => ({ W, H, blocos, formas, superficies: [] })

/** Amostra parada: a segunda leitura (0,1 s depois) é igual à primeira. */
const amostra = (blocos, { t = 1.34, batida = 2, formas = [] } = {}) => ({ t, batida, leitura: leitura(blocos, formas), tSeguinte: t + 0.1, seguinte: leitura(blocos, formas) })

const regras = (achados) => achados.map((a) => `${a.regra} ${a.texto}`)

describe('rótulo de canto (C1)', () => {
  test('texto pequeno parado no canto aciona, com o instante, a batida e a posição', () => {
    const achados = avaliarSlide([amostra([bloco('Acme Studio', { x: 40, y: 30 })])])
    assert.deepEqual(regras(achados), ['C1 Acme Studio'])
    const [a] = achados
    assert.equal(a.nome, 'rótulo de canto')
    assert.deepEqual(a.instantes, [{ t: 1.34, batida: 2 }])
    assert.equal(a.posicao, 'no alto à esquerda')
    assert.deepEqual(a.caixa, { x0: 0.021, y0: 0.028, x1: 0.125, y1: 0.063 })
  })

  test('texto pequeno na borda de baixo, centrado, aciona', () => {
    const achados = avaliarSlide([amostra([bloco('role para ver mais', { x: 860, y: 1020, px: 28 })])])
    assert.deepEqual(regras(achados), ['C1 role para ver mais'])
    assert.equal(achados[0].posicao, 'embaixo no centro')
  })

  test('texto de 56 px ou mais no canto não é rótulo', () => {
    assert.deepEqual(avaliarSlide([amostra([bloco('Acme Studio', { px: 56 })])]), [])
    assert.deepEqual(regras(avaliarSlide([amostra([bloco('Acme Studio', { px: 55 })])])), ['C1 Acme Studio'])
  })

  test('texto pequeno no meio do quadro não aciona', () => {
    assert.deepEqual(avaliarSlide([amostra([bloco('uma forma que muda', { x: 800, y: 500 })])]), [])
  })

  test('texto que voa pelo canto (mudou de lugar 0,1 s depois) não aciona', () => {
    const a = amostra([bloco('Acme Studio', { x: 40, y: 30 })])
    const voando = { ...a, seguinte: leitura([bloco('Acme Studio', { x: 90, y: 30 })]) }
    assert.deepEqual(avaliarSlide([voando]), [])
  })

  test('o mesmo rótulo em várias amostras vira um achado com todos os instantes', () => {
    const b = bloco('Acme Studio')
    const achados = avaliarSlide([amostra([b], { t: 0.27, batida: 0 }), amostra([b], { t: 0.8, batida: 1 })])
    assert.equal(achados.length, 1)
    assert.deepEqual(achados[0].instantes, [{ t: 0.27, batida: 0 }, { t: 0.8, batida: 1 }])
  })

  test('num quadro vertical (1080×1920), pequeno é medido no lado curto', () => {
    const vertical = { W: 1080, H: 1920 }
    const b = { ...bloco('Acme Studio'), x0: 0.03, y0: 0.02, x1: 0.2, y1: 0.04, fs: 50 / 1920 }
    const a = { t: 1, batida: 1, leitura: { ...vertical, blocos: [b], formas: [], superficies: [] }, tSeguinte: 1.1, seguinte: { ...vertical, blocos: [b], formas: [], superficies: [] } }
    assert.deepEqual(regras(avaliarSlide([a])), ['C1 Acme Studio'])
  })
})

describe('contador de capítulo (C3)', () => {
  const contador = (texto, px = 40) => regras(avaliarSlide([amostra([bloco(texto, { x: 860, y: 500, px })])]))

  test('"02 / 05", "01 — PRIMEIRO ATO", "Capítulo 3", "Chapter 3", "PASSO 2" e "01" acionam', () => {
    for (const texto of ['02 / 05', '01 — PRIMEIRO ATO', 'Capítulo 3', 'Chapter 3', 'PASSO 2', 'Cena 04', '01']) {
      assert.deepEqual(contador(texto), [`C3 ${texto}`], texto)
    }
  })

  test('"24/7", frases comuns e números grandes de título não acionam', () => {
    for (const texto of ['24/7', 'uma forma que muda', 'R$ 49 por mês', '3 passos simples']) assert.deepEqual(contador(texto), [], texto)
    assert.deepEqual(contador('02 / 05', 72), [])
  })

  test('"01" solto só é contador quando é pequeno', () => {
    assert.deepEqual(contador('01', 60), [])
  })

  test('contador no canto aciona as duas regras', () => {
    assert.deepEqual(regras(avaliarSlide([amostra([bloco('02 / 05')])])).sort(), ['C1 02 / 05', 'C3 02 / 05'])
  })
})

describe('isenções', () => {
  test('legenda no canto com contador não aciona nenhuma regra', () => {
    assert.deepEqual(avaliarSlide([amostra([bloco('02 / 05', { marca: 'legenda', superficie: 7 })])]), [])
  })

  test('texto dentro da UI do produto (data-ui) não aciona', () => {
    assert.deepEqual(avaliarSlide([amostra([bloco('Passo 3', { marca: 'ui', superficie: 9 })])]), [])
  })

  test('texto num cartão (superfície achada pela forma) também é isento, como no original', () => {
    assert.deepEqual(avaliarSlide([amostra([bloco('Passo 3', { superficie: 4 })])]), [])
  })
})

describe('registro de regras', () => {
  test('cada regra tem id, nome e avaliar; ids únicos', () => {
    assert.ok(REGRAS_DO_SLIDE.length >= 2)
    for (const r of REGRAS_DO_SLIDE) {
      assert.match(r.id, /^[A-Z]\d$/)
      assert.equal(typeof r.nome, 'string')
      assert.ok(typeof r.avaliar === 'function' || typeof r.avaliarFilme === 'function', r.id)
    }
    assert.equal(new Set(REGRAS_DO_SLIDE.map((r) => r.id)).size, REGRAS_DO_SLIDE.length)
  })

  test('uma regra nova entra só pelo registro, por amostra ou sobre o filme inteiro', () => {
    const extras = [
      { id: 'X1', nome: 'todo texto', avaliar: (a) => a.leitura.blocos.map((b) => ({ bloco: b })) },
      { id: 'X2', nome: 'série', avaliarFilme: (amostras) => [{ texto: `${amostras.length} amostras`, caixa: { x0: 0, y0: 0, x1: 1, y1: 1 }, instantes: amostras.map(({ t, batida }) => ({ t, batida })) }] },
    ]
    const achados = avaliarSlide([amostra([bloco('meio', { x: 800, y: 500 })])], extras)
    assert.deepEqual(regras(achados), ['X1 meio', 'X2 1 amostras'])
    assert.deepEqual(achados[1].instantes, [{ t: 1.34, batida: 2 }])
  })
})
