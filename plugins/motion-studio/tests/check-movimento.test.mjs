// Medição de movimento (porta do measureMotion do cinetic) como funções puras
// sobre quadros sintéticos: cada quadro traz a diferença média por célula da
// grade 8×8 em relação ao anterior (0–255), como a decodificação entrega.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'

import { analisarMovimento, medirMovimento, sequenciaDeMovimento } from '../scripts/lib/check/movimento.mjs'
import { lerRelogio } from '../scripts/lib/check/filme.mjs'
import { quadrosDosCortes, relogioDoFilme } from '../scripts/lib/check/relogio.mjs'

const FPS = 30

/**
 * Filme sintético de `n` quadros a 30 fps. `celulas(i)` devolve as células que
 * mudam no quadro i ({ [célula]: valor }); as outras ficam em 0.
 */
function filme(n, celulas) {
  const quadros = Array.from({ length: n }, (_, i) => {
    if (i === 0) return { quadro: 0, t: 0, media: null, celulas: null }
    const mudam = celulas(i)
    const cel = Array.from({ length: 64 }, (_, k) => mudam[k] ?? 0)
    return { quadro: i, t: i / FPS, media: cel.reduce((s, v) => s + v, 0) / 64, celulas: cel }
  })
  return { fps: FPS, duracao: n / FPS, quadros }
}

/** As mesmas células com o mesmo valor. */
const em = (ks, v) => Object.fromEntries(ks.map((k) => [k, v]))

describe('analisarMovimento', () => {
  test('salto de 2 quadros: um elemento aparece por dois quadros e some', () => {
    const a = analisarMovimento(filme(60, (i) => (i === 20 || i === 21 ? em([0, 1], 20) : {})))
    assert.equal(a.saltos.length, 1)
    const [s] = a.saltos
    assert.equal(s.de, 20)
    assert.equal(s.ate, 21)
    assert.equal(s.padrao, 'salto de 2 quadros')
    assert.equal(s.posicao, 'esquerda, em cima')
  })

  test('corte declarado na timeline não vira salto', () => {
    // No quadro 30 um terço da imagem troca de uma vez: estreito demais para o
    // detector de cortes, então sem a declaração parece um salto de 1 quadro.
    const troca = filme(60, (i) => (i === 30 ? em(Array.from({ length: 20 }, (_, k) => k), 30) : {}))

    const sem = analisarMovimento(troca)
    assert.deepEqual(sem.saltos.map((s) => [s.de, s.padrao]), [[30, 'salto de 1 quadro']])

    const com = analisarMovimento(troca, [30])
    assert.deepEqual(com.saltos, [])
    assert.deepEqual(com.cortes.map((c) => [c.de, c.declarado]), [[30, true]])

    // O quadro arredondado da batida pode cair até 2 quadros ao lado.
    assert.deepEqual(analisarMovimento(troca, [32]).saltos, [])
  })

  test('com o fundo se mexendo, um corte declarado aparece uma vez só na lista', () => {
    const fundo = em(Array.from({ length: 24 }, (_, k) => k + 8), 4)
    const a = analisarMovimento(filme(60, (i) => ({ ...fundo, ...(i === 30 ? em(Array.from({ length: 20 }, (_, k) => k + 40), 30) : {}) })), [30])
    assert.deepEqual(a.cortes.map((c) => [c.de, c.declarado]), [[30, true]])
    assert.deepEqual(a.saltos, [])
  })

  test('parada seca: um elemento em movimento para de uma vez, sem desacelerar', () => {
    const a = analisarMovimento(filme(60, (i) => (i < 20 ? em([9, 10], 10) : {})))
    assert.deepEqual(a.paradasSecas.map((e) => [e.de, e.posicao]), [[20, 'esquerda, em cima']])
    assert.deepEqual(a.saltos, [])
  })

  test('parada com desaceleração não é parada seca', () => {
    const desacelera = (i) => (i < 20 ? 10 : Math.max(0, 10 - (i - 19) * 1.5))
    const a = analisarMovimento(filme(60, (i) => em([9, 10], desacelera(i))))
    assert.deepEqual(a.paradasSecas, [])
  })

  test('arrancada do repouso: um elemento parado sai já na velocidade máxima', () => {
    const a = analisarMovimento(filme(60, (i) => (i >= 20 ? em([45, 46], Math.max(0, 20 - (i - 20))) : {})))
    assert.deepEqual(a.arrancadas.map((e) => [e.de, e.posicao]), [[20, 'direita, embaixo']])
    assert.deepEqual(a.saltos, [])
  })

  test('degrau: o elemento anda um quadro e para o outro, em vez de deslizar', () => {
    const centro = [27, 28, 35, 36]
    const a = analisarMovimento(filme(60, (i) => (i >= 10 && i < 34 && i % 2 === 0 ? em(centro, 5) : {})))
    assert.equal(a.degraus.length, 1)
    const [d] = a.degraus
    assert.equal(d.padrao, 'alterna movimento e repouso')
    assert.ok(d.de >= 8 && d.de <= 10, `começa em ${d.de}`)
    assert.ok(d.ate >= 32, `termina em ${d.ate}`)
    assert.deepEqual(a.saltos, [])
  })

  test('movimento contínuo e suave não aponta nada', () => {
    // Metade do quadro anda sempre na mesma velocidade; a outra metade é cenário parado.
    const a = analisarMovimento(filme(150, () => em(Array.from({ length: 32 }, (_, k) => k), 2)))
    for (const lista of ['saltos', 'paradasSecas', 'arrancadas', 'degraus']) assert.deepEqual(a[lista], [], lista)
    assert.deepEqual(a.parados.trechos, [])
    assert.deepEqual(a.cortes, [])
  })

  test('trecho parado acima de 8 quadros, fora do 1,5 s final', () => {
    const todas = Array.from({ length: 64 }, (_, k) => k)
    // 150 quadros = 5 s. Parado de 40 a 55 (16 quadros) e de 70 a 77 (8, curto demais).
    const parado = (i) => (i >= 40 && i <= 55) || (i >= 70 && i <= 77) || i >= 120
    const a = analisarMovimento(filme(150, (i) => (parado(i) ? {} : em(todas, 2))))
    assert.deepEqual(a.parados.trechos.map((t) => [t.de, t.ate, t.quadros]), [[40, 55, 16]])
    assert.equal(a.parados.maisLongo.quadros, 16)
    // O fim parado (a partir de 3,5 s) é da medição `final`; aqui fica à parte.
    assert.deepEqual(a.parados.excluidos.map((t) => t.de), [120])
  })
})

describe('relógio do filme (batidas ↔ segundos)', () => {
  test('pelo BEAT da timeline', () => {
    const r = relogioDoFilme({ BEAT: 0.5 })
    assert.equal(r.segundos(4), 2)
    assert.equal(r.batida(1.25), 2.5)
  })

  test('pelo grid medido em audio/beats.json, que vence o BEAT', () => {
    const r = relogioDoFilme({ BEAT: 0.5 }, [0, 0.5, 1.25, 1.75])
    assert.equal(r.segundos(1.5), 0.875)
    assert.equal(r.batida(0.875), 1.5)
    // Depois do último ponto, segue o último intervalo (como o makeBeatClock do kit).
    assert.equal(r.batida(2.25), 4)
  })

  test('um grid que não cresce (batidas repetidas ou fora de ordem) é ignorado: vale o BEAT', () => {
    assert.equal(relogioDoFilme({ BEAT: 0.5 }, [0, 0.5, 0.5, 1]).segundos(4), 2)
    assert.equal(relogioDoFilme({ BEAT: 0.5 }, [0, 1, 0.75]).segundos(4), 2)
  })

  test('lerRelogio usa o beats.json do filme; ilegível, cai no BEAT com um aviso (como o film.js do kit)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-relogio-'))
    const audio = path.join(dir, 'films', 'demo', 'audio')
    fs.mkdirSync(audio, { recursive: true })
    const timeline = { modulo: { BEAT: 0.5 } }
    assert.deepEqual(lerRelogio(dir, 'demo', timeline).aviso, null)
    assert.equal(lerRelogio(dir, 'demo', timeline).relogio.segundos(2), 1)
    fs.writeFileSync(path.join(audio, 'beats.json'), JSON.stringify({ beats: [0, 0.6, 1.2] }))
    assert.equal(lerRelogio(dir, 'demo', timeline).relogio.segundos(2), 1.2)
    fs.writeFileSync(path.join(audio, 'beats.json'), '{ quebrado')
    const { relogio, aviso } = lerRelogio(dir, 'demo', timeline)
    assert.equal(relogio.segundos(2), 1)
    assert.match(aviso, /films\/demo\/audio\/beats\.json ilegível .*BEAT da timeline/)
  })

  test('sem BEAT nem grid não há batidas', () => {
    assert.equal(relogioDoFilme({}), null)
    assert.equal(relogioDoFilme({ BEAT: 0.5 }, [1]).segundos(2), 1)
  })

  test('cortes declarados (EV.cuts, em batidas) viram quadros da prévia', () => {
    const r = relogioDoFilme({ BEAT: 60 / 112 })
    assert.deepEqual(quadrosDosCortes({ EV: { cuts: [16] } }, r, 30), [257])
    assert.deepEqual(quadrosDosCortes({ EV: {} }, r, 30), [])
    assert.deepEqual(quadrosDosCortes({}, r, 30), [])
    assert.deepEqual(quadrosDosCortes({ EV: { cuts: [16] } }, null, 30), [])
  })
})

describe('medirMovimento (o resultado da medição)', () => {
  const todas = Array.from({ length: 32 }, (_, k) => k)

  test('sem achado: ok', () => {
    const r = medirMovimento({ dados: filme(150, () => em(todas, 2)) })
    assert.equal(r.estado, 'ok')
    assert.match(r.resumo, /nenhum/)
    assert.equal(r.numeros.achados.length, 0)
  })

  test('com achados: aviso, nunca falha, com tipo, quadros, segundos, batidas, posição e o corte mais próximo', () => {
    // 150 quadros: corte declarado em 30, salto de 2 quadros em 60–61 no canto de cima à esquerda.
    const dados = filme(150, (i) => ({
      ...em(todas.slice(8), 2),
      ...(i === 30 ? em(Array.from({ length: 20 }, (_, k) => k + 40), 30) : {}),
      ...(i === 60 || i === 61 ? em([0, 1], 20) : {}),
    }))
    const r = medirMovimento({ dados, declarados: [30], relogio: relogioDoFilme({ BEAT: 0.5 }) })
    assert.equal(r.estado, 'aviso')
    assert.match(r.resumo, /1 salto/)
    assert.match(r.resumo, /2,00–2,07 s \(b4,0\)/)
    const salto = r.numeros.achados.find((a) => a.tipo === 'salto')
    assert.deepEqual(salto.quadros, [60, 61])
    assert.deepEqual(salto.segundos.map((s) => s.toFixed(3)), ['2.000', '2.067'])
    assert.deepEqual(salto.batidas.map((b) => b.toFixed(2)), ['4.00', '4.13'])
    assert.equal(salto.posicao, 'esquerda, em cima')
    assert.equal(salto.padrao, 'salto de 2 quadros')
    assert.deepEqual(salto.corteMaisProximo, { quadro: 30, segundos: 1, batida: 2, declarado: true, distancia: 30 })
    assert.deepEqual(r.onde[0], { de: 2, ate: salto.segundos[1] })
    assert.deepEqual(r.numeros.cortes, [{ quadro: 30, segundos: 1, batida: 2, declarado: true }])
    assert.ok(r.numeros.limiares.celulaEmMovimento >= 0.35)
    assert.ok(r.comoResolver)
  })

  test('o resumo mostra primeiro os saltos, paradas, arrancadas e degraus; o relatório segue a ordem do filme', () => {
    // Quatro paradas do fundo (cada uma seca, seguida de trecho parado) antes de um salto em 120–121.
    const parado = (i) => [10, 30, 50, 70].some((p) => i >= p && i < p + 12)
    const dados = filme(180, (i) => ({ ...(parado(i) ? {} : em(todas.slice(8), 2)), ...(i === 120 || i === 121 ? em([0, 1], 20) : {}) }))
    const r = medirMovimento({ dados })
    assert.match(r.resumo, /\. salto 4,00–4,07 s/)
    assert.match(r.resumo, /mais \d+ no relatório/)
    const inicios = r.numeros.achados.map((x) => x.quadros[0])
    assert.deepEqual(inicios, [...inicios].sort((x, y) => x - y))
    assert.ok(r.numeros.achados.findIndex((x) => x.tipo === 'salto') > 0)
  })

  test('sem relógio: os achados saem só em segundos', () => {
    const dados = filme(150, (i) => ({ ...em(todas.slice(8), 2), ...(i === 60 || i === 61 ? em([0, 1], 20) : {}) }))
    const r = medirMovimento({ dados })
    assert.equal(r.estado, 'aviso')
    const salto = r.numeros.achados.find((a) => a.tipo === 'salto')
    assert.equal(salto.batidas, null)
    assert.equal(salto.corteMaisProximo, null)
    assert.doesNotMatch(r.resumo, /\(b/)
  })
})

describe('sequenciaDeMovimento (luma → diferença por célula)', () => {
  test('mede a diferença média de cada célula da grade 8×8 em relação ao quadro anterior', () => {
    // Quadros 16×16: cada célula da grade 8×8 tem 2×2 pixels.
    const base = new Uint8Array(16 * 16).fill(100)
    const mexe = Uint8Array.from(base, (v, i) => (i === 0 || i === 1 || i === 16 || i === 17 ? 140 : v)) // célula 0 inteira
    const metade = Uint8Array.from(base, (v, i) => (i === 254 || i === 255 ? 60 : v)) // metade da célula 63
    const proximo = sequenciaDeMovimento(16, 16, 30)
    const d = { quadros: [base, mexe, metade].map((luma) => proximo(luma)) }
    assert.deepEqual(d.quadros[0], { quadro: 0, t: 0, media: null, celulas: null })
    assert.equal(d.quadros[1].t, 1 / 30)
    assert.equal(d.quadros[1].celulas[0], 40)
    assert.equal(d.quadros[1].celulas.filter((v) => v !== 0).length, 1)
    assert.equal(d.quadros[1].media, (4 * 40) / 256)
    // 2→3: a célula 0 volta (−40 em 4 px) e metade da 63 escurece (−40 em 2 de 4 px).
    assert.equal(d.quadros[2].celulas[0], 40)
    assert.equal(d.quadros[2].celulas[63], 20)
  })
})
