// motion-check no modo revisão, de ponta a ponta, com os binários reais do
// plugin. Duas camadas:
// - um filme mínimo cujo render.mjs gera a prévia com o ffmpeg (rápido; cobre
//   o contrato do renderer sem navegador). Pula sem ffmpeg.
// - um filme criado pelo kit, renderizado pelo próprio render.mjs dele no
//   Chromium do Playwright do estúdio. Pula sem ffmpeg ou sem Playwright.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'

import { marcaDosFontes } from '../scripts/lib/check/marca.mjs'
import { aprovar, criarProducao, salvarProducao } from '../scripts/lib/state.mjs'
import { NODE_MODULES, semPlaywright } from './apoio/playwright.mjs'
import { PULAR_SEM_FFMPEG, producao, run } from './apoio/cli.mjs'
import { responder } from './apoio/producao.mjs'

const W = 320
const H = 180
const EM = '2026-12-06 10:00'
const NOTA = 'vi a prévia, o preto no meio é de propósito'

/** Registro do filme `demo` com as fases até `ate` aprovadas e as decisões do animatic respondidas. */
function registro(dir, ate = 'estilo') {
  const fases = ['briefing', 'roteiro', 'estilo'].slice(0, ['briefing', 'roteiro', 'estilo'].indexOf(ate) + 1)
  const estado = fases.reduce((e, fase) => aprovar(responder(e, fase, { em: EM }), { fase, nota: 'ok', em: EM }), criarProducao({ id: 'demo', em: EM }))
  salvarProducao(dir, responder(estado, 'animatic', { em: EM }))
}

/**
 * render.mjs de mentira: cumpre o contrato do modo preview (--from, --to, --tag,
 * --fmt → out/<id>/previews/<tag>-<fmt>.mp4) gerando o vídeo com o ffmpeg a
 * partir de um grafo lavfi (`{D}` = duração, `{S}` = tamanho). Anota cada
 * chamada em out/<id>/chamadas.txt. `nomes`: expressões JS com os nomes dos
 * arquivos gravados (renderers antigos usam outros nomes que `<tag>-<fmt>.mp4`).
 */
const renderFalso = ({ grafo = 'testsrc2=s={S}:r=30:d={D}', falha = false, nomes = ["opt('tag') + '-' + opt('fmt') + '.mp4'"] } = {}) => `import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
const HERE = path.dirname(fileURLToPath(import.meta.url))
const FILM = path.basename(HERE)
const OUT = path.join(HERE, '..', '..', 'out', FILM)
const argv = process.argv.slice(2)
const opt = (k) => argv[argv.indexOf('--' + k) + 1]
fs.mkdirSync(path.join(OUT, 'previews'), { recursive: true })
fs.appendFileSync(path.join(OUT, 'chamadas.txt'), JSON.stringify(argv) + '\\n')
if (${falha}) {
  console.error('ERRO: Filme falhou no setup (' + opt('fmt') + '): cena quebrada')
  process.exit(1)
}
const d = Number(opt('to')) - Number(opt('from'))
const grafo = ${JSON.stringify(grafo)}.replaceAll('{D}', String(d)).replaceAll('{S}', '${W}x${H}')
for (const nome of [${nomes.join(', ')}]) {
  const saida = path.join(OUT, 'previews', nome)
  const r = spawnSync('ffmpeg', ['-v', 'error', '-y', '-filter_complex', grafo + '[v]', '-map', '[v]', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-t', String(d), saida], { encoding: 'utf8' })
  if (r.status !== 0) { console.error(r.stderr); process.exit(1) }
}
`

const TIMELINE = (formatos = { '16x9': { W: 1920, H: 1080 } }) => `export const FPS = 60\nexport const DURATION = 3\nexport const FORMATS = ${JSON.stringify(formatos)}\n`

/** Estúdio com o filme mínimo `demo` (3 s) e o estilo aprovado. */
function estudio({ formatos, render = renderFalso(), timeline = TIMELINE(formatos), ate = 'estilo' } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-revisao-'))
  const film = path.join(dir, 'films', 'demo')
  fs.mkdirSync(path.join(film, 'scenes'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'films', 'package.json'), '{ "type": "module" }\n')
  fs.writeFileSync(path.join(film, 'timeline.js'), timeline)
  fs.writeFileSync(path.join(film, 'scenes', 'opening.js'), 'export const abre = 1\n')
  fs.writeFileSync(path.join(film, 'SCRIPT.md'), '# Roteiro\n')
  if (render) fs.writeFileSync(path.join(film, 'render.mjs'), render)
  registro(dir, ate)
  return dir
}

const chamadas = (dir) => {
  const f = path.join(dir, 'out', 'demo', 'chamadas.txt')
  return fs.existsSync(f) ? fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l)) : []
}
const check = (dir, ...args) => run('motion-check', ['demo', ...args], dir)
const aprovarAnimatic = (dir) => run('motion-production', ['aprovar', 'demo', 'animatic', '--nota', 'pode renderizar'], dir)
const PRETO_NO_MEIO = 'testsrc2=s={S}:r=30:d=1[a];color=black:s={S}:r=30:d=1[b];testsrc2=s={S}:r=30:d=1[c];[a][b][c]concat=n=3:v=1:a=0'

describe('motion-check (revisão) com um renderer mínimo', { skip: PULAR_SEM_FFMPEG }, () => {
  test('sem o estilo aprovado: sai 2, diz o portão e não renderiza nem grava', () => {
    const dir = estudio({ ate: 'roteiro' })
    const antes = producao(dir)
    const r = check(dir)
    assert.equal(r.status, 2, r.stdout + r.stderr)
    assert.match(r.stderr, /"estilo"[\s\S]*motion-production aprovar demo estilo/)
    assert.deepEqual(producao(dir), antes)
    assert.deepEqual(chamadas(dir), [])
    assert.equal(fs.existsSync(path.join(dir, 'out', 'demo', 'check')), false)
  })

  test('filme bom: renderiza a prévia inteira, mede, grava com a marca dos fontes e o animatic aprova', async () => {
    const dir = estudio()
    const r = check(dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.deepEqual(chamadas(dir), [['preview', '--from', '0', '--to', '3', '--tag', 'check', '--fmt', '16x9']])
    assert.match(r.stdout, /revisão/)
    assert.match(r.stdout, /video\s+ok/)

    const v = producao(dir).verificacoes.revisao
    assert.equal(v.perfil, 'filme')
    const f = v.formatos['16x9']
    assert.equal(f.marca, await marcaDosFontes(dir, 'demo'))
    assert.equal(f.arquivo, 'out/demo/previews/check-16x9.mp4')
    assert.deepEqual(Object.keys(f.medicoes).sort(), ['final', 'movimento', 'slide', 'vazios', 'video'])
    assert.ok(['video', 'vazios', 'final', 'movimento'].map((n) => f.medicoes[n]).every((m) => ['ok', 'aviso'].includes(m.estado)), JSON.stringify(f.medicoes))
    assert.equal(f.relatorio, 'out/demo/check/revisao-16x9.json')
    const rel = JSON.parse(fs.readFileSync(path.join(dir, f.relatorio), 'utf8'))
    assert.equal(rel.modo, 'revisao')
    assert.equal(rel.marca, f.marca)
    assert.ok(Array.isArray(rel.medicoes.movimento.numeros.achados))
    assert.match(r.stdout, /movimento\s+(ok|aviso)/)

    const a = aprovarAnimatic(dir)
    assert.equal(a.status, 0, a.stderr)
    assert.match(a.stdout, /aprovado animatic/)

    const deNovo = check(dir)
    assert.equal(deNovo.status, 0, deNovo.stdout + deNovo.stderr)
    assert.match(deNovo.stdout, /nenhuma falha bloqueante\. O animatic já foi aprovado em /)
    assert.doesNotMatch(deNovo.stdout, /motion-production aprovar demo animatic/)
  })

  test('editar só Markdown ou o registro de produção não invalida a verificação', () => {
    const dir = estudio()
    assert.equal(check(dir).status, 0)
    fs.writeFileSync(path.join(dir, 'films', 'demo', 'SCRIPT.md'), '# Roteiro reescrito\n')
    assert.equal(run('motion-production', ['decidir', 'demo', 'nota-interna', 'qualquer', '--porque', 'teste'], dir).status, 0)
    const a = aprovarAnimatic(dir)
    assert.equal(a.status, 0, a.stderr)
  })

  test('editar um arquivo do filme depois da verificação: o animatic recusa até verificar de novo', () => {
    const dir = estudio()
    assert.equal(check(dir).status, 0)
    fs.writeFileSync(path.join(dir, 'films', 'demo', 'scenes', 'opening.js'), 'export const abre = 2\n')
    const a = aprovarAnimatic(dir)
    assert.equal(a.status, 1)
    assert.match(a.stderr, /16x9: os arquivos do filme mudaram depois da verificação/)
    assert.match(a.stderr, /motion-check demo/)
    assert.equal(check(dir).status, 0)
    assert.equal(aprovarAnimatic(dir).status, 0)
  })

  test('palco preto por 1 s: vazios falha, o animatic recusa com os dois caminhos, e a liberação do usuário destrava', () => {
    const dir = estudio({ render: renderFalso({ grafo: PRETO_NO_MEIO }) })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /vazios\s+falha.*1,00–2,00 s/)
    assert.match(r.stdout, /motion-production liberar demo --modo revisao --medicao vazios/)
    assert.equal(producao(dir).verificacoes.revisao.formatos['16x9'].medicoes.vazios.estado, 'falha')

    const a = aprovarAnimatic(dir)
    assert.equal(a.status, 1)
    assert.match(a.stderr, /16x9: vazios falha/)
    assert.match(a.stderr, /Corrija e verifique de novo: motion-check demo/)
    assert.match(a.stderr, /motion-production liberar demo --modo revisao/)

    const l = run('motion-production', ['liberar', 'demo', '--modo', 'revisao', '--medicao', 'vazios', '--nota', NOTA], dir)
    assert.equal(l.status, 0, l.stderr)
    assert.equal(aprovarAnimatic(dir).status, 0)
  })

  test('movimento só aponta: entra no registro e no relatório, com os cortes de EV.cuts em quadros e batidas, e não bloqueia', () => {
    // Cortes secos em 1 s (declarado: batida 2 a 0,5 s) e em 2 s (só detectado).
    const timeline = `${TIMELINE()}export const BEAT = 0.5\nexport const EV = { cuts: [2] }\n`
    const dir = estudio({ timeline, render: renderFalso({ grafo: PRETO_NO_MEIO }) })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /BLOQUEIA: 16x9 vazios\./)
    assert.doesNotMatch(r.stdout, /--medicao movimento/)
    const f = producao(dir).verificacoes.revisao.formatos['16x9']
    assert.ok(['ok', 'aviso'].includes(f.medicoes.movimento.estado), JSON.stringify(f.medicoes.movimento))
    const { numeros } = JSON.parse(fs.readFileSync(path.join(dir, f.relatorio), 'utf8')).medicoes.movimento
    const corte = (q) => numeros.cortes.find((c) => Math.abs(c.quadro - q) <= 2)
    assert.equal(corte(30)?.declarado, true, JSON.stringify(numeros.cortes))
    assert.equal(corte(30).batida.toFixed(1), '2.0', JSON.stringify(numeros.cortes))
    assert.equal(corte(60)?.declarado, false, JSON.stringify(numeros.cortes))
    // Os cortes não viram salto.
    assert.deepEqual(numeros.achados.filter((a) => a.tipo === 'salto'), [])
  })

  test('mede todos os formatos da timeline; com um só verificado, o animatic recusa nomeando o outro', () => {
    const dir = estudio({ formatos: { '16x9': { W: 1920, H: 1080 }, '9x16': { W: 1080, H: 1920 } } })
    assert.equal(check(dir, '--fmt', '16x9').status, 0)
    assert.deepEqual(chamadas(dir).map((c) => c.at(-1)), ['16x9'])
    const a = aprovarAnimatic(dir)
    assert.equal(a.status, 1)
    assert.match(a.stderr, /9x16: sem verificação de revisão/)

    assert.equal(check(dir).status, 0)
    assert.deepEqual(chamadas(dir).map((c) => c.at(-1)), ['16x9', '16x9', '9x16'])
    assert.deepEqual(Object.keys(producao(dir).verificacoes.revisao.formatos).sort(), ['16x9', '9x16'])
    assert.equal(aprovarAnimatic(dir).status, 0)
  })

  test('sem render.mjs (fora do contrato): as três saem nao-mediu com o motivo, e liberadas o animatic aprova', () => {
    const dir = estudio({ render: null })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    const medicoes = producao(dir).verificacoes.revisao.formatos['16x9'].medicoes
    for (const nome of ['video', 'vazios', 'final']) {
      assert.equal(medicoes[nome].estado, 'nao-mediu')
      assert.match(medicoes[nome].resumo, /render\.mjs não existe/)
    }
    assert.equal(aprovarAnimatic(dir).status, 1)
    for (const medicao of ['video', 'vazios', 'final']) {
      const l = run('motion-production', ['liberar', 'demo', '--modo', 'revisao', '--medicao', medicao, '--nota', 'filme antigo, vi e está bom'], dir)
      assert.equal(l.status, 0, l.stderr)
    }
    assert.equal(aprovarAnimatic(dir).status, 0)
  })

  test('timeline sem FPS (fora do contrato): nao-mediu com o motivo, sem renderizar', () => {
    const dir = estudio({ timeline: 'export const DURATION = 3\nexport const FORMATS = { "16x9": { "W": 1920, "H": 1080 } }\n' })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.deepEqual(chamadas(dir), [])
    const f = producao(dir).verificacoes.revisao.formatos
    assert.match(Object.values(f)[0].medicoes.vazios.resumo, /não exporta FPS/)
  })

  test('o render da prévia falha: nao-mediu com o erro do renderer, e uma prévia velha não é medida', () => {
    const dir = estudio({ render: renderFalso({ falha: true }) })
    const velha = path.join(dir, 'out', 'demo', 'previews', 'check-16x9.mp4')
    fs.mkdirSync(path.dirname(velha), { recursive: true })
    fs.writeFileSync(velha, 'prévia de antes')
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    const m = producao(dir).verificacoes.revisao.formatos['16x9'].medicoes
    assert.equal(m.video.estado, 'nao-mediu')
    assert.match(m.video.resumo, /render da prévia falhou[\s\S]*cena quebrada/)
    assert.equal(fs.existsSync(velha), false)
  })

  test('renderer antigo grava a prévia com outro nome (<tag>-<variante>.mp4): mede o arquivo novo com a etiqueta e o registra', () => {
    const dir = estudio({ render: renderFalso({ nomes: ["opt('tag') + '-30s-instagram.mp4'"] }) })
    const r = check(dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const f = producao(dir).verificacoes.revisao.formatos['16x9']
    assert.equal(f.arquivo, 'out/demo/previews/check-30s-instagram.mp4')
    assert.equal(f.medicoes.video.estado, 'ok', JSON.stringify(f.medicoes))
    assert.equal(aprovarAnimatic(dir).status, 0)
  })

  test('renderer antigo grava <tag>.mp4, sem o formato: também vale', () => {
    const dir = estudio({ render: renderFalso({ nomes: ["opt('tag') + '.mp4'"] }) })
    const r = check(dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.equal(producao(dir).verificacoes.revisao.formatos['16x9'].arquivo, 'out/demo/previews/check.mp4')
  })

  test('renderer grava duas prévias novas com a etiqueta: nao-mediu listando as duas, sem escolher', () => {
    const dir = estudio({ render: renderFalso({ nomes: ["opt('tag') + '-a.mp4'", "opt('tag') + '-b.mp4'"] }) })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    const m = producao(dir).verificacoes.revisao.formatos['16x9'].medicoes
    assert.equal(m.video.estado, 'nao-mediu')
    assert.match(m.video.resumo, /check-a\.mp4[\s\S]*check-b\.mp4/)
  })

  test('renderer não grava prévia com a etiqueta: uma prévia velha com a etiqueta não é medida', () => {
    const dir = estudio({ render: renderFalso({ nomes: ["'outra-coisa.mp4'"] }) })
    const velha = path.join(dir, 'out', 'demo', 'previews', 'check-30s-instagram.mp4')
    fs.mkdirSync(path.dirname(velha), { recursive: true })
    fs.writeFileSync(velha, 'prévia de antes')
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    const m = producao(dir).verificacoes.revisao.formatos['16x9'].medicoes
    assert.equal(m.video.estado, 'nao-mediu')
    assert.match(m.video.resumo, /terminou sem gravar/)
  })

  test('--arquivo e --mudo são do modo final', () => {
    const dir = estudio()
    const antes = producao(dir)
    for (const args of [['--arquivo', 'x.mp4'], ['--mudo']]) {
      const r = check(dir, ...args)
      assert.equal(r.status, 2, args.join(' '))
      assert.match(r.stderr, /--final/)
    }
    assert.deepEqual(producao(dir), antes)
    assert.deepEqual(chamadas(dir), [])
  })
})

// ---------------------------------------------------------------------------
// Filme criado pelo kit, renderizado no Chromium do Playwright do estúdio.

const skipKit = PULAR_SEM_FFMPEG || (await semPlaywright())

describe('motion-check (revisão) num filme criado pelo kit', { skip: skipKit, timeout: 600_000 }, () => {
  test('uma cena trocada por palco preto por 1 s: vazios falha e o animatic recusa', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-kit-'))
    fs.mkdirSync(path.join(dir, 'films'))
    fs.symlinkSync(NODE_MODULES, path.join(dir, 'node_modules'))
    const novo = run('motion-new-film', ['demo', '--titulo', 'Demo'], dir)
    assert.equal(novo.status, 0, novo.stderr)
    registro(dir)

    // A cena de abertura vira palco preto de 3 s a 4 s.
    const opening = path.join(dir, 'films', 'demo', 'scenes', 'opening.js')
    const codigo = fs.readFileSync(opening, 'utf8')
    assert.match(codigo, /update\(t\) \{/)
    fs.writeFileSync(
      opening,
      codigo.replace(
        /update\(t\) \{/,
        `update(t) {
      let preto = stage.querySelector('#preto')
      if (!preto) {
        preto = document.createElement('div')
        preto.id = 'preto'
        Object.assign(preto.style, { position: 'absolute', inset: '0', background: '#000', zIndex: '1000' })
        stage.appendChild(preto)
      }
      preto.style.display = t >= 3 && t < 4 ? 'block' : 'none'`,
      ),
    )

    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /vazios\s+falha/)
    const f = producao(dir).verificacoes.revisao.formatos['16x9']
    assert.equal(f.medicoes.video.estado, 'ok', f.medicoes.video.resumo)
    assert.equal(f.medicoes.vazios.estado, 'falha')
    assert.ok(fs.existsSync(path.join(dir, f.arquivo)))

    const a = aprovarAnimatic(dir)
    assert.equal(a.status, 1)
    assert.match(a.stderr, /16x9: vazios falha/)
  })
})
