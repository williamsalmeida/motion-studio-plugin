// Verificador de slide pelo motion-check (modo revisão), com os binários reais.
// A prévia vem de um render.mjs de mentira (ffmpeg); a página do filme é um
// index.html de exemplo, lido no Chromium do Playwright do estúdio.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decisoesDa } from '../scripts/lib/catalog.mjs'
import { aprovar, criarProducao, decidir, salvarProducao } from '../scripts/lib/state.mjs'
import { NODE_MODULES, semPlaywright } from './apoio/playwright.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin')
const run = (bin, args, cwd) => spawnSync(process.execPath, [path.join(BIN, bin), ...args], { cwd, encoding: 'utf8' })
const SEM_FFMPEG = spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0
const skip = SEM_FFMPEG && 'ffmpeg/ffprobe ausente'
const EM = '2026-12-06 10:00'

const responder = (e, fase) => decisoesDa(fase, false).reduce((x, d) => decidir(x, { chave: d.chave, valor: d.chave === 'narracao' ? 'sem narração' : `valor de ${d.chave}`, em: EM }), e)
function registro(dir) {
  const estado = ['briefing', 'roteiro', 'estilo'].reduce((e, fase) => aprovar(responder(e, fase), { fase, nota: 'ok', em: EM }), criarProducao({ id: 'demo', em: EM }))
  salvarProducao(dir, responder(estado, 'animatic'))
}

/** render.mjs de mentira: grava a prévia pedida com o ffmpeg (sem navegador). */
const RENDER = `import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const OUT = path.join(HERE, '..', '..', 'out', path.basename(HERE), 'previews')
const argv = process.argv.slice(2)
const opt = (k) => argv[argv.indexOf('--' + k) + 1]
fs.mkdirSync(OUT, { recursive: true })
const d = Number(opt('to')) - Number(opt('from'))
const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'testsrc2=s=320x180:r=30:d=' + d, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', path.join(OUT, opt('tag') + '-' + opt('fmt') + '.mp4')], { encoding: 'utf8' })
if (r.status !== 0) { console.error(r.stderr); process.exit(1) }
`

const TIMELINE = 'export const FPS = 60\nexport const BEAT = 0.5\nexport const DURATION = 3\nexport const FORMATS = { "16x9": { "W": 1920, "H": 1080 } }\n'

/**
 * Página de exemplo, 1920×1080, com window.seek(t) e window.__ready:
 * - "02 / 05" pequeno no canto de cima à esquerda, a partir de 1 s (rótulo de canto e contador);
 * - um título grande no centro (não aciona);
 * - "Passo 3" pequeno no canto de cima à direita, dentro de data-ui (isento);
 * - "01 / 09" pequeno na borda de baixo, numa legenda data-legenda (isento);
 * - "voando" pequeno na borda de baixo, andando 500 px/s (não é rótulo parado).
 */
const PAGINA = `<!doctype html>
<html><head><meta charset="utf-8"><style>
  body { margin: 0 } #stage { position: relative; width: 100vw; height: 100vh; overflow: hidden; background: #f4f1ea; font-family: sans-serif }
  #stage > * { position: absolute; margin: 0 }
</style></head>
<body><div id="stage">
  <div id="canto" style="left: 40px; top: 30px; font-size: 32px; display: none">02 / 05</div>
  <h1 style="left: 0; right: 0; top: 420px; text-align: center; font-size: 150px">Uma forma que muda</h1>
  <div data-ui style="right: 40px; top: 30px; font-size: 28px">Passo 3</div>
  <div data-legenda style="left: 860px; top: 1000px; font-size: 40px">01 / 09</div>
  <div id="voa" style="top: 1030px; font-size: 30px">voando</div>
</div>
<script>
  window.seek = (t) => {
    document.getElementById('canto').style.display = t >= 1 ? 'block' : 'none'
    document.getElementById('voa').style.left = (100 + t * 500) + 'px'
  }
  window.seek(0)
  window.__ready = true
</script></body></html>
`

function estudio({ comPlaywright }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-slide-'))
  const film = path.join(dir, 'films', 'demo')
  fs.mkdirSync(film, { recursive: true })
  fs.writeFileSync(path.join(dir, 'films', 'package.json'), '{ "type": "module" }\n')
  fs.writeFileSync(path.join(film, 'timeline.js'), TIMELINE)
  fs.writeFileSync(path.join(film, 'render.mjs'), RENDER)
  fs.writeFileSync(path.join(film, 'index.html'), PAGINA)
  if (comPlaywright) fs.symlinkSync(NODE_MODULES, path.join(dir, 'node_modules'))
  registro(dir)
  return dir
}

const producao = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'films', 'demo', 'production.json'), 'utf8'))
const relatorio = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'out', 'demo', 'check', 'revisao-16x9.json'), 'utf8'))

describe('motion-check (revisão): slide sem Playwright no estúdio', { skip }, () => {
  test('slide sai nao-mediu com o comando de instalação; vídeo, vazios e final medem; nada bloqueia', () => {
    const dir = estudio({ comPlaywright: false })
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /slide\s+nao-mediu\s+.*Playwright/)
    assert.match(r.stdout, /como resolver: .*npx playwright install chromium/)

    const m = producao(dir).verificacoes.revisao.formatos['16x9'].medicoes
    assert.equal(m.slide.estado, 'nao-mediu')
    for (const n of ['video', 'vazios', 'final']) assert.ok(['ok', 'aviso'].includes(m[n].estado), `${n}: ${m[n].resumo}`)

    const a = run('motion-production', ['aprovar', 'demo', 'animatic', '--nota', 'pode renderizar'], dir)
    assert.equal(a.status, 0, a.stderr)
  })
})

const skipPagina = skip || (await semPlaywright())

describe('motion-check (revisão): slide lê a página do filme', { skip: skipPagina, timeout: 120_000 }, () => {
  test('a extração na página alimenta as regras: rótulo de canto e contador acham; legenda, UI e o que voa não', () => {
    const dir = estudio({ comPlaywright: true })
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /slide\s+aviso\s+2 achados: C1 rótulo de canto "02 \/ 05" no alto à esquerda em 1,25 s \(b2\)/)

    const v = producao(dir).verificacoes.revisao.formatos['16x9']
    assert.equal(v.medicoes.slide.estado, 'aviso')
    const slide = relatorio(dir).medicoes.slide
    assert.equal(slide.numeros.amostras, 6)
    assert.deepEqual(
      slide.numeros.achados.map((a) => [a.regra, a.texto, a.instantes.map((i) => i.batida)]),
      [
        ['C1', '02 / 05', [2, 3, 4, 5]],
        ['C3', '02 / 05', [2, 3, 4, 5]],
      ],
    )
    const [c1] = slide.numeros.achados
    assert.ok(c1.caixa.x0 > 0.015 && c1.caixa.x0 < 0.03 && c1.caixa.y0 > 0.02 && c1.caixa.y0 < 0.04, JSON.stringify(c1.caixa))
    assert.deepEqual(slide.numeros.isentos, { legenda: 6, ui: 6 })

    // slide só aponta: o animatic aprova com o aviso.
    const a = run('motion-production', ['aprovar', 'demo', 'animatic', '--nota', 'pode renderizar'], dir)
    assert.equal(a.status, 0, a.stderr)
  })

  test('com audio/beats.json, as amostras seguem o grid medido (o relógio do filme)', () => {
    const dir = estudio({ comPlaywright: true })
    fs.mkdirSync(path.join(dir, 'films', 'demo', 'audio'))
    fs.writeFileSync(path.join(dir, 'films', 'demo', 'audio', 'beats.json'), JSON.stringify({ beats: [0, 0.6, 1.2, 1.8, 2.4] }))
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const [c1] = relatorio(dir).medicoes.slide.numeros.achados
    assert.deepEqual(c1.instantes.map((i) => [i.t, i.batida]), [[1.5, 2], [2.1, 3], [2.7, 4]])
  })

  test('imagem da página que não decodifica: o slide mede assim mesmo e o relatório diz qual', () => {
    const dir = estudio({ comPlaywright: true })
    const pagina = path.join(dir, 'films', 'demo', 'index.html')
    fs.writeFileSync(pagina, fs.readFileSync(pagina, 'utf8').replace('<div id="stage">', '<div id="stage"><img src="quebrada.png" style="left: 0; top: 0; width: 10px; height: 10px">'))
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const slide = relatorio(dir).medicoes.slide
    assert.equal(slide.estado, 'aviso')
    assert.equal(slide.numeros.imagensQuebradas.length, 1)
    assert.match(slide.numeros.imagensQuebradas[0], /films\/demo\/quebrada\.png$/)
    assert.match(slide.resumo, /1 imagem da página não decodificou/)
  })

  test('página que falha no setup: slide sai nao-mediu com o erro, e o resto mede', () => {
    const dir = estudio({ comPlaywright: true })
    fs.writeFileSync(path.join(dir, 'films', 'demo', 'index.html'), '<script>window.__error = "cena quebrada"</script>')
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const m = producao(dir).verificacoes.revisao.formatos['16x9'].medicoes
    assert.equal(m.slide.estado, 'nao-mediu')
    assert.match(m.slide.resumo, /cena quebrada/)
    assert.equal(m.video.estado, 'ok')
  })

  test('filme sem index.html: slide sai nao-mediu, fora do contrato', () => {
    const dir = estudio({ comPlaywright: true })
    fs.rmSync(path.join(dir, 'films', 'demo', 'index.html'))
    const r = run('motion-check', ['demo'], dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(producao(dir).verificacoes.revisao.formatos['16x9'].medicoes.slide.resumo, /index\.html não existe/)
  })
})

// ---------------------------------------------------------------------------
// Filme narrado criado pelo kit: as legendas (marcadas com data-legenda) não
// acionam as regras. A primeira legenda, "Passo 1:", seria um contador de
// capítulo se fosse texto solto.

/** audio/vo.json de mentira (sem ElevenLabs): uma palavra a cada 0,3 s. */
function voDeTeste() {
  const bloco = (key, show) => ({
    key,
    file: `vo/${key}.wav`,
    words: show.split(' ').map((text, i) => ({ text, start: 0.05 + i * 0.3, end: 0.3 + i * 0.3 })),
  })
  const blocks = [
    bloco('opening', 'Passo 1: Este é o kit do estúdio: uma forma que muda, sem corte, por mola. Troque pelo roteiro.'),
    bloco('closing', 'Feito no estúdio de motion.'),
  ]
  return { blocks: blocks.map((b) => ({ ...b, audible: { start: b.words[0].start, end: b.words.at(-1).end } })) }
}

describe('motion-check (revisão): legendas de um filme narrado do kit', { skip: skipPagina, timeout: 600_000 }, () => {
  test('as legendas são lidas, ficam isentas e não acionam nenhuma regra', async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-narrado-'))
    fs.mkdirSync(path.join(dir, 'films'))
    fs.symlinkSync(NODE_MODULES, path.join(dir, 'node_modules'))
    const novo = run('motion-new-film', ['demo', '--titulo', 'Demo', '--narrado'], dir)
    assert.equal(novo.status, 0, novo.stderr)
    fs.writeFileSync(path.join(dir, 'films', 'demo', 'audio', 'vo.json'), JSON.stringify(voDeTeste()))
    registro(dir)

    const { SUBTITLES } = await import(`${path.join(dir, 'films', 'demo', 'timeline.js')}?t=${Date.now()}`)
    assert.equal(SUBTITLES[0].text, 'Passo 1:')

    const r = run('motion-check', ['demo'], dir)
    const slide = relatorio(dir).medicoes.slide
    assert.notEqual(slide.estado, 'nao-mediu', `${slide.resumo}\n${r.stdout}${r.stderr}`)
    assert.ok(slide.numeros.isentos.legenda > 0, JSON.stringify(slide.numeros))
    const legendas = new Set(SUBTITLES.map((s) => s.text))
    assert.deepEqual(slide.numeros.achados.filter((a) => legendas.has(a.texto)), [])
  })
})
