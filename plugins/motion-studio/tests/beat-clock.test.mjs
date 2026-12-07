// Relógio de batidas da timeline do kit (makeBeatClock), nos dois kits: base
// e narrado. O grid medido em audio/beats.json nunca começa exatamente em 0, e
// a batida 0 precisa ser o quadro 0 (a capa do filme nas redes).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath, pathToFileURL } from 'node:url'

const KIT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'kit')

/** Grid medido típico: a 1ª batida sai alguns ms depois de 0. */
const GRID = [0.002, 0.538, 1.073, 1.609, 2.145]

/**
 * Timeline narrada carregável fora de um filme: copia o timeline.js do kit para
 * uma pasta temporária com um audio/vo.json de mentira (uma palavra a cada 0,3 s
 * para cada bloco da narração de exemplo).
 */
async function timelineNarrada() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-relogio-'))
  fs.mkdirSync(path.join(dir, 'audio'))
  fs.copyFileSync(path.join(KIT, 'narrated', 'timeline.js'), path.join(dir, 'timeline.js'))
  const { BLOCKS } = await import(pathToFileURL(path.join(KIT, 'narrated', 'narration.js')).href)
  const blocks = BLOCKS.map(({ key, show }) => {
    const words = show.split(' ').map((text, i) => ({ text, start: 0.05 + i * 0.3, end: 0.3 + i * 0.3 }))
    return { key, file: `vo/${key}.wav`, audible: { start: words[0].start, end: words.at(-1).end }, words }
  })
  fs.writeFileSync(path.join(dir, 'audio', 'vo.json'), JSON.stringify({ blocks }))
  return import(pathToFileURL(path.join(dir, 'timeline.js')).href)
}

const KITS = [
  ['base', () => import(pathToFileURL(path.join(KIT, 'base', 'timeline.js')).href)],
  ['narrado', timelineNarrada],
]

for (const [nome, carregar] of KITS) {
  describe(`makeBeatClock do kit ${nome}`, () => {
    test('a batida 0 é o quadro 0 mesmo com o grid medido começando depois', async () => {
      const { makeBeatClock } = await carregar()
      assert.equal(makeBeatClock(GRID)(0), 0)
    })

    test('as outras batidas seguem o grid medido', async () => {
      const { makeBeatClock } = await carregar()
      const B = makeBeatClock(GRID)
      assert.equal(B(1), GRID[1])
      assert.equal(B(3), GRID[3])
      assert.ok(Math.abs(B(2.5) - (GRID[2] + GRID[3]) / 2) < 1e-9)
      // Depois do último ponto, segue o último intervalo.
      assert.ok(Math.abs(B(5) - (GRID[4] + (GRID[4] - GRID[3]))) < 1e-9)
    })

    test('sem grid medido, a batida vem do BPM', async () => {
      const { BEAT, makeBeatClock } = await carregar()
      const B = makeBeatClock(undefined)
      assert.equal(B(0), 0)
      assert.equal(B(4), 4 * BEAT)
    })
  })
}
