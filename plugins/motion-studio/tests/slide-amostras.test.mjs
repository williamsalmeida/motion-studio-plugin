// Amostragem e resultado do verificador de slide (puros).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { relogioDoFilme } from '../scripts/lib/check/relogio.mjs'
import { instantesDoSlide, MAX_AMOSTRAS, resultadoDoSlide } from '../scripts/lib/check/slide.mjs'

/** Relógio pelo BEAT teórico. */
const pelaBatida = (BEAT) => relogioDoFilme({ BEAT })

describe('instantes do slide', () => {
  test('um por batida, no meio dela, e a segunda leitura 0,1 s depois', () => {
    const r = instantesDoSlide({ duracao: 2, relogio: pelaBatida(0.5) })
    assert.deepEqual(r, [
      { t: 0.25, batida: 0, tSeguinte: 0.35 },
      { t: 0.75, batida: 1, tSeguinte: 0.85 },
      { t: 1.25, batida: 2, tSeguinte: 1.35 },
      { t: 1.75, batida: 3, tSeguinte: 1.85 },
    ])
  })

  test('com o grid medido (audio/beats.json), no meio de cada batida do grid: o mesmo relógio do movimento', () => {
    const relogio = relogioDoFilme({ BEAT: 0.5 }, [0, 0.4, 1, 1.4])
    assert.deepEqual(instantesDoSlide({ duracao: 1.5, relogio }), [
      { t: 0.2, batida: 0, tSeguinte: 0.3 },
      { t: 0.7, batida: 1, tSeguinte: 0.8 },
      { t: 1.2, batida: 2, tSeguinte: 1.3 },
    ])
  })

  test('perto do fim, a segunda leitura vem 0,1 s antes', () => {
    const r = instantesDoSlide({ duracao: 1.8, relogio: pelaBatida(0.6) })
    assert.deepEqual(r.at(-1), { t: 1.5, batida: 2, tSeguinte: 1.6 })
    const curto = instantesDoSlide({ duracao: 1.3, relogio: pelaBatida(1) })
    assert.deepEqual(curto, [{ t: 0.5, batida: 0, tSeguinte: 0.6 }])
    const justo = instantesDoSlide({ duracao: 0.55, relogio: pelaBatida(1) })
    assert.deepEqual(justo, [{ t: 0.5, batida: 0, tSeguinte: 0.4 }])
  })

  test(`filme longo: no máximo ${48} amostras, espalhadas pelo filme inteiro`, () => {
    assert.equal(MAX_AMOSTRAS, 48)
    const r = instantesDoSlide({ duracao: 120, relogio: pelaBatida(0.5) })
    assert.equal(r.length, 48)
    assert.equal(r[0].batida, 2)
    assert.equal(r.at(-1).batida, 237)
    assert.ok(r.every((a, i) => i === 0 || a.batida > r[i - 1].batida))
  })

  test('sem BEAT na timeline: amostras espalhadas como no original, sem batida', () => {
    const r = instantesDoSlide({ duracao: 10, relogio: null })
    assert.equal(r.length, 15)
    assert.deepEqual(r[0], { t: 0.33, batida: null, tSeguinte: 0.43 })
    assert.ok(r.every((a) => a.t < 10))
  })
})

describe('resultado do slide', () => {
  const achado = (regra, nome, texto, t, batida) => ({ regra, nome, texto, caixa: { x0: 0.02, y0: 0.03, x1: 0.12, y1: 0.06 }, posicao: 'no alto à esquerda', instantes: [{ t, batida }] })

  test('sem achados: ok, com o número de amostras', () => {
    const r = resultadoDoSlide({ achados: [], amostras: 24, isentos: { legenda: 3, ui: 0 } })
    assert.equal(r.estado, 'ok')
    assert.match(r.resumo, /nada com cara de slide em 24 amostras/)
    assert.deepEqual(r.numeros, { amostras: 24, achados: [], isentos: { legenda: 3, ui: 0 }, imagensQuebradas: [] })
  })

  test('imagens da página que não decodificaram ficam no resumo e no relatório (o texto sobre elas pode ter sido lido sem elas)', () => {
    const r = resultadoDoSlide({ achados: [], amostras: 24, isentos: { legenda: 0, ui: 0 }, imagensQuebradas: ['http://127.0.0.1/films/demo/a.png'] })
    assert.equal(r.estado, 'ok')
    assert.match(r.resumo, /nada com cara de slide em 24 amostras; 1 imagem da página não decodificou \(ver o relatório\)/)
    assert.deepEqual(r.numeros.imagensQuebradas, ['http://127.0.0.1/films/demo/a.png'])
  })

  test('com achados: aviso (só aponta), cada um com regra, instante em s e batida, texto e posição', () => {
    const achados = [achado('C1', 'rótulo de canto', '02 / 05', 1.34, 2), achado('C3', 'contador de capítulo', '02 / 05', 1.34, 2)]
    const r = resultadoDoSlide({ achados, amostras: 24, isentos: { legenda: 0, ui: 0 } })
    assert.equal(r.estado, 'aviso')
    assert.match(r.resumo, /^2 achados: C1 rótulo de canto "02 \/ 05" no alto à esquerda em 1,34 s \(b2\); C3 contador de capítulo "02 \/ 05"/)
    assert.deepEqual(r.numeros.achados, achados)
    assert.equal(r.onde, undefined)
    assert.match(r.comoResolver, /indicativ/)
  })

  test('muitos achados: o resumo cita três e conta o resto; vários instantes mostram o primeiro e quantos mais', () => {
    const muitos = [1, 2, 3, 4, 5].map((i) => achado('C1', 'rótulo de canto', `r${i}`, i, i * 2))
    muitos[0] = { ...muitos[0], instantes: [{ t: 1, batida: 2 }, { t: 2, batida: 4 }, { t: 3, batida: 6 }] }
    const r = resultadoDoSlide({ achados: muitos, amostras: 10, isentos: { legenda: 0, ui: 0 } })
    assert.match(r.resumo, /^5 achados: C1 rótulo de canto "r1" no alto à esquerda em 1,00 s \(b2\) e mais 2 instantes;/)
    assert.match(r.resumo, /e mais 2 achados \(ver o relatório\)$/)
  })
})
