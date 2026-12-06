// Perfil da peça no motion-check, de ponta a ponta: o perfil sai das decisões
// de objetivo e formato do registro, aparece na saída e na verificação gravada,
// e ajusta vazios e final. Vídeos gerados pelo ffmpeg; pula sem ele.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decisoesDa } from '../scripts/lib/catalog.mjs'
import { aprovar, criarProducao, decidir, salvarProducao } from '../scripts/lib/state.mjs'
import { aprovarFase } from './apoio/producao.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin')
const run = (bin, args, cwd) => spawnSync(process.execPath, [path.join(BIN, bin), ...args], { cwd, encoding: 'utf8' })
const SEM_FFMPEG = spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0
const skip = SEM_FFMPEG && 'ffmpeg/ffprobe ausente'

const EM = '2026-12-06 10:00'
const FPS = 30
const DUR = 3

/**
 * Estúdio com o filme `demo` e as decisões de objetivo e formato dadas.
 * @param {{ objetivo: string, formato: string, formatos: Record<string, { W: number, H: number }>, ate?: 'estilo'|'animatic', render?: string }} o
 */
function estudio({ objetivo, formato, formatos, ate = 'animatic', render }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-perfil-'))
  const film = path.join(dir, 'films', 'demo')
  fs.mkdirSync(film, { recursive: true })
  fs.writeFileSync(path.join(dir, 'films', 'package.json'), '{ "type": "module" }\n')
  fs.writeFileSync(path.join(film, 'timeline.js'), `export const FPS = ${FPS}\nexport const DURATION = ${DUR}\nexport const FORMATS = ${JSON.stringify(formatos)}\n`)
  if (render) fs.writeFileSync(path.join(film, 'render.mjs'), render)
  const valores = { objetivo, formato, narracao: 'sem narração' }
  const responder = (e, fase) => decisoesDa(fase, false).reduce((x, d) => decidir(x, { chave: d.chave, valor: valores[d.chave] ?? `valor de ${d.chave}`, em: EM }), e)
  const fases = ate === 'animatic' ? ['briefing', 'roteiro', 'estilo', 'animatic'] : ['briefing', 'roteiro', 'estilo']
  const estado = fases.reduce((e, fase) => aprovarFase(responder(e, fase), { fase, nota: 'ok', em: EM, formatos: Object.keys(formatos) }), criarProducao({ id: 'demo', em: EM }))
  salvarProducao(dir, ate === 'animatic' ? estado : responder(estado, 'animatic'))
  fs.mkdirSync(path.join(dir, 'out', 'demo'), { recursive: true })
  return dir
}

const producao = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'films', 'demo', 'production.json'), 'utf8'))
const BT709 = 'setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709'

/** Gera um vídeo a partir de um grafo lavfi que termina num stream de vídeo. */
function gerar(arquivo, grafo) {
  const gif = arquivo.endsWith('.gif')
  const cor = gif ? '' : `,scale=out_color_matrix=bt709:out_range=tv,${BT709}`
  const saida = gif ? ['-loop', '0'] : ['-c:v', 'libx264', '-pix_fmt', 'yuv420p']
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', `${grafo}${cor}[v]`, '-map', '[v]', ...saida, '-t', String(DUR), arquivo], { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return arquivo
}

describe('motion-check: perfil banner', { skip }, () => {
  const BANNER = { W: 728, H: 90 }
  const S = `${BANNER.W}x${BANNER.H}`
  // duas cartelas com o palco vazio (branco) entre elas
  const CARTELAS = `testsrc2=s=${S}:r=${FPS}:d=1[a];color=white:s=${S}:r=${FPS}:d=1[b];testsrc2=s=${S}:r=${FPS}:d=1[c];[a][b][c]concat=n=3:v=1:a=0`
  const banner = () => estudio({ objetivo: 'banner no site', formato: 'banner 728×90 em GIF', formatos: { banner: BANNER } })

  test('final com --arquivo: mede o GIF sem cor, áudio e loudness; palco vazio é aviso e final não se aplica', () => {
    const dir = banner()
    gerar(path.join(dir, 'out', 'demo', 'banner.gif'), CARTELAS)
    const r = run('motion-check', ['demo', '--final', '--arquivo', 'out/demo/banner.gif'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /perfil banner \(objetivo "banner no site"\)/)
    assert.match(r.stdout, /video\s+ok\s+3,00 s, 728×90, 33,33 fps, sem áudio/)
    assert.match(r.stdout, /vazios\s+aviso\s+.*1,00–2,00 s.*banner/)
    assert.match(r.stdout, /final\s+nao-se-aplica/)

    const v = producao(dir).verificacoes.final
    assert.equal(v.perfil, 'banner')
    assert.equal(v.formatos.banner.arquivo, 'out/demo/banner.gif')
    assert.deepEqual(
      Object.fromEntries(Object.entries(v.formatos.banner.medicoes).map(([n, m]) => [n, m.estado])),
      { video: 'ok', vazios: 'aviso', final: 'nao-se-aplica' },
    )
    const rel = JSON.parse(fs.readFileSync(path.join(dir, v.formatos.banner.relatorio), 'utf8'))
    assert.equal(rel.perfil, 'banner')

    const c = run('motion-production', ['concluir', 'demo', 'render'], dir)
    assert.equal(c.status, 0, c.stderr)
  })

  test('revisão: o palco vazio na prévia é aviso e o animatic aprova', () => {
    // render.mjs de mentira: grava a prévia com o ffmpeg (contrato do modo preview)
    const render = `import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const argv = process.argv.slice(2)
const opt = (k) => argv[argv.indexOf('--' + k) + 1]
const saida = path.join(HERE, '..', '..', 'out', 'demo', 'previews', opt('tag') + '-' + opt('fmt') + '.mp4')
fs.mkdirSync(path.dirname(saida), { recursive: true })
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', ${JSON.stringify(`${CARTELAS}[v]`)}, '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', saida])
process.exit(r.status)
`
    const dir = estudio({ objetivo: 'redes sociais', formato: 'banner 728×90 em GIF', formatos: { banner: BANNER }, ate: 'estilo', render })
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /revisão · perfil banner \(formato "banner 728×90 em GIF"\)/)
    assert.match(r.stdout, /vazios\s+aviso/)
    assert.match(r.stdout, /final\s+nao-se-aplica/)
    assert.equal(producao(dir).verificacoes.revisao.perfil, 'banner')
    const a = run('motion-production', ['aprovar', 'demo', 'animatic', '--nota', 'pode renderizar'], dir)
    assert.equal(a.status, 0, a.stderr)
  })
})

describe('motion-check: perfil loop', { skip }, () => {
  const W = 320
  const H = 180
  const fundo = `color=c=navy:s=${W}x${H}:r=${FPS}:d=${DUR}[bg];color=c=white:s=40x40:r=${FPS}:d=${DUR}[box]`
  // a caixa vai e volta num ciclo de 3 s: o quadro depois do último seria o primeiro
  const EMENDA = `${fundo};[bg][box]overlay=x='140+100*sin(2*PI*t/${DUR})':y=70`
  // a caixa atravessa a tela uma vez e não volta
  const SEM_EMENDA = `${fundo};[bg][box]overlay=x='20+t*80':y=70`
  const loop = () => estudio({ objetivo: 'vinheta/logo animado', formato: 'loop sem emenda', formatos: { '16x9': { W, H } } })
  const mp4 = (dir) => path.join(dir, 'out', 'demo', 'demo-16x9.mp4')

  test('o último quadro emenda no primeiro: final (emenda) ok', () => {
    const dir = loop()
    gerar(mp4(dir), EMENDA)
    const r = run('motion-check', ['demo', '--final', '--mudo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /perfil loop/)
    assert.match(r.stdout, /final\s+ok\s+o loop emenda/)
    const v = producao(dir).verificacoes.final
    assert.equal(v.perfil, 'loop')
    assert.equal(v.formatos['16x9'].medicoes.final.estado, 'ok')
  })

  test('o último quadro não emenda no primeiro: final falha, bloqueia e diz como resolver', () => {
    const dir = loop()
    gerar(mp4(dir), SEM_EMENDA)
    const r = run('motion-check', ['demo', '--final', '--mudo'], dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /final\s+falha\s+o loop não fecha/)
    assert.match(r.stdout, /como resolver: .*quadro N/)
    assert.match(r.stdout, /BLOQUEIA: 16x9 final/)
    assert.equal(producao(dir).verificacoes.final.formatos['16x9'].medicoes.final.estado, 'falha')
    const c = run('motion-production', ['concluir', 'demo', 'render'], dir)
    assert.equal(c.status, 1)
  })
})
