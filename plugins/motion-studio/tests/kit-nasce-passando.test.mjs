// Teste de aceite do kit: um filme novo, criado pelo motion-new-film e sem
// nenhum ajuste, passa nas três medições que bloqueiam do motion-check (vídeo,
// vazios e final), com folga no final. Renderiza de verdade no Chromium do
// Playwright do estúdio; pula sem ffmpeg ou sem Playwright.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { decisoesDa } from '../scripts/lib/catalog.mjs'
import { FINAL_MAX_S } from '../scripts/lib/check/final.mjs'
import { aprovar, criarProducao, decidir, salvarProducao } from '../scripts/lib/state.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin')
const run = (bin, args, cwd) => spawnSync(process.execPath, [path.join(BIN, bin), ...args], { cwd, encoding: 'utf8' })
const EM = '2026-12-06 10:00'
/** Folga mínima do final parado em relação ao máximo da medição (s). */
const FOLGA_S = 0.2

/** node_modules do estúdio de trabalho (de onde vem o Playwright). */
const NODE_MODULES = process.env.MOTION_STUDIO_NODE_MODULES ?? path.join(os.homedir(), 'projects', 'motion-studio', 'node_modules')

async function motivoParaPular() {
  if (spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0) return 'ffmpeg/ffprobe ausente'
  try {
    const resolvido = createRequire(path.join(NODE_MODULES, '..', 'package.json')).resolve('playwright')
    const mod = await import(pathToFileURL(resolvido).href)
    const browser = await (mod.chromium ?? mod.default.chromium).launch({ timeout: 30_000 })
    await browser.close()
    return false
  } catch (error) {
    return `Playwright do estúdio indisponível (${NODE_MODULES}): ${error instanceof Error ? error.message.split('\n')[0] : error}`
  }
}
const skip = await motivoParaPular()

/** Registro do filme `demo` com briefing, roteiro e estilo aprovados (o portão da prévia). */
function registrarAteEstilo(dir, narrado) {
  const responder = (e, fase) =>
    decisoesDa(fase, narrado).reduce(
      (x, d) => decidir(x, { chave: d.chave, valor: d.chave === 'narracao' ? (narrado ? 'narrado' : 'sem narração') : `valor de ${d.chave}`, em: EM }),
      e,
    )
  const estado = ['briefing', 'roteiro', 'estilo'].reduce(
    (e, fase) => aprovar(responder(e, fase), { fase, nota: 'ok', em: EM }),
    criarProducao({ id: 'demo', narrado, em: EM }),
  )
  salvarProducao(dir, estado)
}

/**
 * audio/vo.json de mentira para a narração de exemplo do kit (narration.js),
 * no ritmo de uma voz real (~150 palavras/min, pausa maior na pontuação), para
 * o filme narrado carregar sem chamar a ElevenLabs.
 */
async function voDeMentira(filme) {
  const { BLOCKS } = await import(pathToFileURL(path.join(filme, 'narration.js')).href)
  const blocks = BLOCKS.map(({ key, show }) => {
    let t = 0.05
    const words = show.split(' ').map((text) => {
      const palavra = { text, start: Number(t.toFixed(3)), end: Number((t + 0.3).toFixed(3)) }
      t += 0.35 + (/[.,:;!?]$/.test(text) ? 0.15 : 0)
      return palavra
    })
    return { key, file: `vo/${key}.wav`, audible: { start: words[0].start, end: words.at(-1).end }, words }
  })
  fs.writeFileSync(path.join(filme, 'audio', 'vo.json'), JSON.stringify({ blocks }, null, 2))
}

/** Estúdio novo com o filme `demo` recém-criado pelo kit e o estilo aprovado. */
async function filmeNovo({ narrado }) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-kit-novo-'))
  fs.mkdirSync(path.join(dir, 'films'))
  fs.symlinkSync(NODE_MODULES, path.join(dir, 'node_modules'))
  const novo = run('motion-new-film', ['demo', '--titulo', 'Demo', ...(narrado ? ['--narrado'] : [])], dir)
  assert.equal(novo.status, 0, novo.stderr)
  if (narrado) await voDeMentira(path.join(dir, 'films', 'demo'))
  registrarAteEstilo(dir, narrado)
  return dir
}

function confereQuePassa(dir) {
  const r = run('motion-check', ['demo'], dir)
  const registro = JSON.parse(fs.readFileSync(path.join(dir, 'films', 'demo', 'production.json'), 'utf8'))
  const f = registro.verificacoes?.revisao?.formatos?.['16x9']
  assert.ok(f, `sem verificação gravada:\n${r.stdout}${r.stderr}`)
  for (const nome of ['video', 'vazios', 'final']) {
    assert.ok(['ok', 'aviso'].includes(f.medicoes[nome].estado), `${nome} ${f.medicoes[nome].estado}: ${f.medicoes[nome].resumo}\n${r.stdout}${r.stderr}`)
  }
  assert.equal(r.status, 0, r.stdout + r.stderr)

  const { parado } = JSON.parse(fs.readFileSync(path.join(dir, f.relatorio), 'utf8')).medicoes.final.numeros
  assert.ok(parado <= FINAL_MAX_S - FOLGA_S, `parado ${parado.toFixed(2)} s no fim: precisa de ${FOLGA_S} s de folga sob ${FINAL_MAX_S} s`)
}

describe('um filme novo do kit passa no motion-check sem ajuste', { skip, timeout: 600_000 }, () => {
  test('sem narração', async () => {
    confereQuePassa(await filmeNovo({ narrado: false }))
  })

  test('narrado', async () => {
    confereQuePassa(await filmeNovo({ narrado: true }))
  })
})
