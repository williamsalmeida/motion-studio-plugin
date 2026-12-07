// Medições do motion-check como funções puras sobre quadros sintéticos de luma
// 96×54 a 30 fps (o que o ffmpeg entregaria). Sem ffmpeg.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { ALTURA, analisarQuadros, LARGURA } from '../scripts/lib/check/luma.mjs'
import { medirFinal } from '../scripts/lib/check/final.mjs'
import { medirVazios } from '../scripts/lib/check/vazios.mjs'
import { medirVideo } from '../scripts/lib/check/video.mjs'
import { relogioDoFilme } from '../scripts/lib/check/relogio.mjs'

const N = LARGURA * ALTURA

/** Quadro de uma cor só. */
const chapado = (valor) => new Uint8Array(N).fill(valor)

/** Quadro com textura (faixas diagonais) deslocada `passo` pixels: tem conteúdo e, variando o passo, se move. */
function textura(passo = 0) {
  const q = new Uint8Array(N)
  for (let y = 0; y < ALTURA; y++) for (let x = 0; x < LARGURA; x++) q[y * LARGURA + x] = ((x + y + passo) % 16) * 12
  return q
}

/** `n` quadros de textura em movimento, a partir do passo `de`. */
const movendo = (n, de = 0) => Array.from({ length: n }, (_, i) => textura(de + i))

/** `n` cópias do mesmo quadro. */
const repete = (q, n) => Array.from({ length: n }, () => q)

describe('vazios', () => {
  test('passa sem trecho chapado', () => {
    const r = medirVazios(analisarQuadros(movendo(60)))
    assert.equal(r.estado, 'ok')
  })

  test('falha com 1 s de tela preta no meio e diz onde, em segundos', () => {
    const r = medirVazios(analisarQuadros([...movendo(30), ...repete(chapado(0), 30), ...movendo(30, 30)]))
    assert.equal(r.estado, 'falha')
    assert.deepEqual(r.onde, [{ de: 1, ate: 2 }])
    assert.match(r.resumo, /1,00–2,00 s/)
    assert.ok(r.comoResolver)
  })

  test('com o relógio do filme, diz onde também em batidas', () => {
    const r = medirVazios(analisarQuadros([...movendo(30), ...repete(chapado(0), 30), ...movendo(30, 30)]), relogioDoFilme({ BEAT: 0.5 }))
    assert.deepEqual(r.onde, [{ de: 1, ate: 2, batidas: [2, 4] }])
    assert.match(r.resumo, /1,00–2,00 s \(b2,0–b4,0\)/)
  })

  test('um mergulho de até 0,1 s (3 quadros a 30 fps) numa transição não conta', () => {
    const r = medirVazios(analisarQuadros([...movendo(30), ...repete(chapado(20), 3), ...movendo(30, 30)]))
    assert.equal(r.estado, 'ok')
  })

  test('4 quadros chapados (mais de 0,1 s) já falham', () => {
    const r = medirVazios(analisarQuadros([...movendo(30), ...repete(chapado(200), 4), ...movendo(30, 30)]))
    assert.equal(r.estado, 'falha')
  })

  test('quadro quase chapado, com ruído leve, conta como chapado', () => {
    const ruido = Uint8Array.from({ length: N }, (_, i) => 100 + (i % 3))
    const r = medirVazios(analisarQuadros([...movendo(30), ...repete(ruido, 10)]))
    assert.equal(r.estado, 'falha')
  })
})

describe('final', () => {
  test('passa com o final parado entre 0,6 e 1,4 s', () => {
    const fim = textura(29)
    const r = medirFinal(analisarQuadros([...movendo(30), ...repete(fim, 30)]))
    assert.equal(r.estado, 'ok')
  })

  test('falha com mais de 1,4 s parado no fim e diz desde quando', () => {
    // 1 s em movimento, depois 2 s da mesma imagem: parada a partir de ~1,03 s.
    const r = medirFinal(analisarQuadros([...movendo(30), ...repete(textura(30), 60)]))
    assert.equal(r.estado, 'falha')
    assert.equal(r.onde.length, 1)
    assert.ok(Math.abs(r.onde[0].ate - 3) < 1e-9)
    assert.ok(Math.abs(r.onde[0].ate - r.onde[0].de - 2) < 0.05, `parado ${r.onde[0].ate - r.onde[0].de} s`)
    assert.match(r.resumo, /parado/)
    assert.ok(r.comoResolver)
  })

  test('com o relógio do filme, diz desde que batida está parado', () => {
    const r = medirFinal(analisarQuadros([...movendo(30), ...repete(textura(30), 60)]), relogioDoFilme({ BEAT: 0.5 }))
    assert.equal(r.estado, 'falha')
    assert.deepEqual(r.onde[0].batidas.map((b) => Math.round(b * 10) / 10), [2.1, 6])
    assert.match(r.resumo, /de 1,0\d s \(b2,1\) até o fim/)
  })

  test('só avisa quando termina em movimento (parado < 0,6 s), dizendo o que fazer se não for de propósito', () => {
    const r = medirFinal(analisarQuadros(movendo(60)))
    assert.equal(r.estado, 'aviso')
    assert.match(r.resumo, /^parado só 0,0\d s no fim \(menos de 0,6 s\): o filme corta ainda em movimento\. Se não for de propósito, segure o último plano por 0,6–1,4 s$/)
    assert.doesNotMatch(r.resumo, /termina em movimento \(certo/)
  })

  test('deriva lenta conta como parada, de propósito', () => {
    // A cada quadro, 1 pixel em 5 clareia 1 nível: diferença média de 0,2, abaixo do limiar de 0,35.
    const base = textura(0)
    const deriva = Array.from({ length: 60 }, (_, i) => base.map((v, p) => (p % 5 === 0 ? Math.min(255, v + i) : v)))
    const r = medirFinal(analisarQuadros([...movendo(30, 1), ...deriva]))
    assert.equal(r.estado, 'falha')
  })
})

describe('video', () => {
  /** O que o ffprobe diria de um render final bom do kit (normalizado por ffmpeg.mjs). */
  const SONDA = {
    valido: true,
    duracao: 2,
    largura: 1920,
    altura: 1080,
    fps: 60,
    pixFmt: 'yuv420p',
    cor: { espaco: 'bt709', primarias: 'bt709', transferencia: 'bt709' },
    temAudio: true,
    gif: false,
  }
  const ESPERADO = { duracao: 2, largura: 1920, altura: 1080, fps: 60, audio: true }
  const bom = analisarQuadros(movendo(60))
  const medir = (mudanca = {}) => medirVideo({ analise: bom, sonda: SONDA, lufs: -14.1, pico: -2.3, esperado: ESPERADO, estrito: true, ...mudanca })

  test('passa um render bom na forma estrita', () => {
    const r = medir()
    assert.equal(r.estado, 'ok', r.resumo)
    assert.match(r.resumo, /-14,1 LUFS, pico -2,3 dBTP/)
    assert.equal(r.numeros.pico, -2.3)
  })

  test('os números dizem que os quadros contados são amostras a 30 fps, não os quadros do arquivo', () => {
    const r = medir()
    assert.equal(r.numeros.quadros, undefined)
    assert.deepEqual(r.numeros.amostras, { fps: 30, quadros: 60, comConteudo: 60, comMudanca: 59 })
    assert.equal(r.numeros.fps, 60)
  })

  test('vídeo parado diz que conta amostras a 30 fps', () => {
    const r = medir({ analise: analisarQuadros(repete(textura(3), 60)) })
    assert.match(r.resumo, /só 0 de 59 amostras mudam \(vídeo amostrado a 30 fps\)/)
  })

  test('pico de −1,5 dBTP exato ainda passa', () => {
    assert.equal(medir({ pico: -1.5 }).estado, 'ok')
  })

  test('arquivo que não decodifica falha', () => {
    const r = medir({ sonda: { valido: false, erro: 'moov atom not found' }, analise: analisarQuadros([]) })
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /não é um vídeo válido/)
  })

  test('vídeo todo chapado falha por falta de conteúdo', () => {
    const r = medir({ analise: analisarQuadros(repete(chapado(0), 60)) })
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /sem conteúdo/)
  })

  test('imagem que não se move falha', () => {
    const r = medir({ analise: analisarQuadros(repete(textura(3), 60)) })
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /não se move/)
  })

  const falhas = [
    ['duração fora de ±0,15 s', { sonda: { ...SONDA, duracao: 2.2 } }, /duração 2,20 s.*esperado 2,00 s/],
    ['sem áudio quando deve ter', { sonda: { ...SONDA, temAudio: false } }, /sem áudio/],
    ['tamanho diferente do formato', { sonda: { ...SONDA, largura: 1280, altura: 720 } }, /1280×720.*1920×1080/],
    ['taxa de quadros diferente do filme', { sonda: { ...SONDA, fps: 30 } }, /30 fps.*60/],
    ['pixel diferente de yuv420p', { sonda: { ...SONDA, pixFmt: 'yuv444p' } }, /yuv444p/],
    ['cor fora de bt709', { sonda: { ...SONDA, cor: { espaco: 'bt470bg', primarias: 'bt470bg', transferencia: 'smpte170m' } } }, /bt709/],
    ['cor sem marcação', { sonda: { ...SONDA, cor: {} } }, /bt709/],
    ['loudness fora de −14 ± 0,5 LUFS', { lufs: -16 }, /-16,0 LUFS/],
    ['pico acima de −1,5 dBTP', { pico: -0.8 }, /pico -0,8 dBTP \(máximo -1,5 dBTP\)/],
    ['pico não medido', { pico: null }, /pico não medido/],
  ]
  for (const [nome, mudanca, mensagem] of falhas) {
    test(`falha com ${nome}`, () => {
      const r = medir(mudanca)
      assert.equal(r.estado, 'falha')
      assert.match(r.resumo, mensagem)
      assert.ok(r.comoResolver, 'diz como resolver')
    })
  }

  test('duração dentro de ±0,15 s passa', () => {
    assert.equal(medir({ sonda: { ...SONDA, duracao: 2.14 } }).estado, 'ok')
  })

  test('mudo de propósito: sem áudio esperado, não exige áudio nem loudness', () => {
    const r = medir({ sonda: { ...SONDA, temAudio: false }, lufs: null, pico: null, esperado: { ...ESPERADO, audio: false } })
    assert.equal(r.estado, 'ok', r.resumo)
  })

  test('fora da forma estrita, não confere tamanho, cor nem loudness', () => {
    const r = medir({ estrito: false, sonda: { ...SONDA, largura: 960, altura: 540, fps: 30, cor: {} }, lufs: -20, pico: 0 })
    assert.equal(r.estado, 'ok', r.resumo)
  })

  test('num GIF, a forma estrita pula cor, áudio, loudness e pico', () => {
    const gif = { ...SONDA, gif: true, pixFmt: 'bgra', cor: {}, temAudio: false }
    const r = medir({ sonda: gif, lufs: null, pico: null })
    assert.equal(r.estado, 'ok', r.resumo)
  })
})
