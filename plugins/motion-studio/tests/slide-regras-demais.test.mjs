// As demais regras do verificador de slide (C2, C4–C7, D1, P1, T1, V5) como
// funções puras sobre leituras sintéticas: para cada uma, um caso que aciona e
// outro que não, e as isenções de legenda e UI do produto.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { avaliarSlide } from '../scripts/lib/check/slide-regras.mjs'
import { amostra, bloco, da } from './apoio/slide.mjs'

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
