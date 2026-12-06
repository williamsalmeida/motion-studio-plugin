// Perfil da peça (filme, banner, loop) nas medições do motion-check: de onde
// ele sai e o que muda em cada medição. Funções puras, sem ffmpeg.
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { medirEmenda, tamanhoDaEmenda } from '../scripts/lib/check/emenda.mjs'
import { analisarQuadros, ALTURA, LARGURA } from '../scripts/lib/check/luma.mjs'
import { medirVideo } from '../scripts/lib/check/video.mjs'
import { aplicarPerfil, perfilDaPeca } from '../scripts/lib/check/perfil.mjs'
import { resultado } from '../scripts/lib/check/resultado.mjs'

const EM = '2026-12-06 10:00'
const decisao = (valor) => ({ valor, dono: 'usuario', em: EM })
const comDecisoes = (d) => ({ decisoes: Object.fromEntries(Object.entries(d).map(([k, v]) => [k, decisao(v)])) })

describe('perfilDaPeca', () => {
  const casos = [
    ['sem objetivo nem formato', {}, 'filme'],
    ['filme de landing page em 16:9', { objetivo: 'landing page', formato: '16:9 1920×1080' }, 'filme'],
    ['objetivo banner no site', { objetivo: 'banner no site', formato: '16:9 1920×1080' }, 'banner'],
    ['formato banner em GIF', { objetivo: 'redes sociais', formato: 'banner 728×90 em GIF' }, 'banner'],
    ['objetivo vinheta', { objetivo: 'vinheta/logo animado' }, 'loop'],
    ['formato loop sem emenda', { objetivo: 'redes sociais', formato: 'Loop sem emenda' }, 'loop'],
    ['banner e loop juntos: banner vence', { objetivo: 'banner no site', formato: 'loop sem emenda' }, 'banner'],
  ]
  for (const [nome, decisoes, esperado] of casos) {
    test(`${nome} → ${esperado}`, () => {
      assert.equal(perfilDaPeca(comDecisoes(decisoes)).perfil, esperado)
    })
  }

  test('diz de qual decisão o perfil saiu', () => {
    assert.match(perfilDaPeca(comDecisoes({ objetivo: 'landing page', formato: 'banner 728×90 em GIF' })).porque, /formato "banner 728×90 em GIF"/)
    assert.match(perfilDaPeca(comDecisoes({})).porque, /padrão/)
  })
})

describe('aplicarPerfil', () => {
  const video = resultado('ok', '3,00 s, sem áudio')
  const vazioFalha = resultado('falha', '1 trecho(s) chapado(s): 1,00–2,00 s', { onde: [{ de: 1, ate: 2 }], comoResolver: 'ponha conteúdo' })
  const finalFalha = resultado('falha', 'parado 2,00 s no fim', { comoResolver: 'encurte o fecho' })
  const medicoes = { video, vazios: vazioFalha, final: finalFalha }

  test('filme: nada muda', () => {
    assert.deepEqual(aplicarPerfil(medicoes, { perfil: 'filme' }), medicoes)
  })

  test('banner: palco vazio entre cartelas vira aviso, com onde, e final não se aplica', () => {
    const r = aplicarPerfil(medicoes, { perfil: 'banner' })
    assert.equal(r.video, video)
    assert.equal(r.vazios.estado, 'aviso')
    assert.match(r.vazios.resumo, /1,00–2,00 s/)
    assert.match(r.vazios.resumo, /banner/)
    assert.deepEqual(r.vazios.onde, [{ de: 1, ate: 2 }])
    assert.equal(r.final.estado, 'nao-se-aplica')
    assert.match(r.final.resumo, /banner/)
  })

  test('banner: vazios ok continua ok', () => {
    const ok = resultado('ok', 'nenhum trecho chapado')
    assert.equal(aplicarPerfil({ ...medicoes, vazios: ok }, { perfil: 'banner' }).vazios, ok)
  })

  test('nao-mediu continua nao-mediu em qualquer perfil (o arquivo não decodificou)', () => {
    const nm = resultado('nao-mediu', 'o arquivo não decodifica')
    const r = aplicarPerfil({ video, vazios: nm, final: nm }, { perfil: 'banner' })
    assert.equal(r.vazios.estado, 'nao-mediu')
  })

  test('loop: final vira a emenda; vazios continua bloqueando', () => {
    const emenda = resultado('falha', 'o loop não fecha')
    const r = aplicarPerfil(medicoes, { perfil: 'loop', emenda })
    assert.equal(r.final, emenda)
    assert.equal(r.vazios, vazioFalha)
  })

  test('loop sem a emenda medida: erro de programação', () => {
    assert.throws(() => aplicarPerfil(medicoes, { perfil: 'loop' }), /emenda/)
  })
})

describe('medirEmenda (loop)', () => {
  const W = 192
  const H = 108
  /** Quadro RGB com fundo escuro e um quadrado claro de 24 px em `x`. */
  function caixa(x) {
    const q = new Uint8Array(W * H * 3).fill(20)
    for (let y = 40; y < 64; y++) for (let i = x; i < x + 24; i++) q.set([230, 200, 40], (y * W + i) * 3)
    return q
  }

  test('o último quadro leva ao primeiro (difere dele como um passo do próprio filme): ok', () => {
    const r = medirEmenda({ largura: W, altura: H, primeiro: caixa(100), penultimo: caixa(92), ultimo: caixa(96) })
    assert.equal(r.estado, 'ok', r.resumo)
    assert.match(r.resumo, /emenda/)
    assert.ok(r.numeros.emenda.media > 0)
  })

  test('último quadro igual ao primeiro: ok', () => {
    assert.equal(medirEmenda({ largura: W, altura: H, primeiro: caixa(50), penultimo: caixa(48), ultimo: caixa(50) }).estado, 'ok')
  })

  test('o último quadro difere do primeiro além de um passo: falha, com como resolver', () => {
    const r = medirEmenda({ largura: W, altura: H, primeiro: caixa(10), penultimo: caixa(146), ultimo: caixa(150) })
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /não fecha/)
    assert.match(r.comoResolver, /quadro N/)
    assert.ok(r.numeros.emenda.celula > r.numeros.passo.celula)
  })

  test('um filme rápido é julgado contra o próprio passo: emenda tão grande quanto um passo passa', () => {
    const r = medirEmenda({ largura: W, altura: H, primeiro: caixa(100), penultimo: caixa(40), ultimo: caixa(70) })
    assert.equal(r.estado, 'ok', r.resumo)
  })

  test('lê a emenda no aspecto do vídeo, com o lado maior de 192 px', () => {
    assert.deepEqual(tamanhoDaEmenda(1920, 1080), { largura: 192, altura: 108 })
    assert.deepEqual(tamanhoDaEmenda(1080, 1920), { largura: 108, altura: 192 })
  })

  test('sem dois quadros para ler: falha dizendo que não leu a emenda', () => {
    const r = medirEmenda(null)
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /não deu para ler a emenda/)
  })
})

describe('video: taxa de quadros de um GIF (banner) na forma estrita', () => {
  const movendo = Array.from({ length: 90 }, (_, k) => {
    const q = new Uint8Array(LARGURA * ALTURA)
    for (let i = 0; i < q.length; i++) q[i] = ((i + k) % 16) * 12
    return q
  })
  const analise = analisarQuadros(movendo)
  const GIF = { valido: true, duracao: 3, largura: 728, altura: 90, pixFmt: 'bgra', cor: {}, temAudio: false, gif: true }
  const medir = (sonda) => medirVideo({ analise, sonda, lufs: null, esperado: { duracao: 3, largura: 728, altura: 90, fps: 30, audio: true }, estrito: true })

  test('GIF de um filme a 30 fps sai a 33,3 fps (atrasos de 3 e 4 centésimos): passa', () => {
    const r = medir({ ...GIF, fps: 100 / 3 })
    assert.equal(r.estado, 'ok', r.resumo)
    assert.match(r.resumo, /728×90, 33,33 fps/)
  })

  test('GIF a 25 fps (atraso de 4 centésimos) também é a 30 fps arredondado: passa', () => {
    assert.equal(medir({ ...GIF, fps: 25 }).estado, 'ok')
  })

  test('GIF a 15 fps não é o filme a 30 fps: falha', () => {
    const r = medir({ ...GIF, fps: 15 })
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /15 fps/)
  })

  test('um MP4 a 33,3 fps não ganha a tolerância do GIF', () => {
    const r = medir({ ...GIF, gif: false, pixFmt: 'yuv420p', cor: { espaco: 'bt709', primarias: 'bt709', transferencia: 'bt709' }, fps: 100 / 3 })
    assert.equal(r.estado, 'falha')
    assert.match(r.resumo, /33,33 fps/)
  })
})
