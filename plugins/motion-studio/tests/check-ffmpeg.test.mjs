// Leitura de quadros pelo ffmpeg (I/O do motion-check): o pipe entrega quadros
// inteiros e um erro do ffmpeg chega com a causa ou, sem ela, com o código.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { describe, test } from 'node:test'

import { lerQuadrosDoFfmpeg } from '../scripts/lib/check/ffmpeg.mjs'

const SEM_FFMPEG = spawnSync('ffmpeg', ['-version']).status !== 0
const skip = SEM_FFMPEG && 'ffmpeg ausente'

describe('lerQuadrosDoFfmpeg', { skip }, () => {
  test('entrega a saída em quadros inteiros do tamanho pedido', async () => {
    const tamanho = 8 * 4
    const vistos = []
    const args = ['-v', 'error', '-f', 'lavfi', '-i', 'color=c=gray:s=8x4:r=10:d=0.5', '-f', 'rawvideo', '-pix_fmt', 'gray', '-']
    const { quadros, sobra } = await lerQuadrosDoFfmpeg({ arquivo: 'cor sintética', args, tamanho, aoQuadro: (q) => vistos.push(Uint8Array.from(q)) })
    assert.equal(quadros, 5)
    assert.equal(sobra, 0)
    assert.equal(vistos.length, 5)
    assert.ok(vistos.every((q) => q.length === tamanho && q.every((v) => v === q[0])))
  })

  test('falha com a última linha do stderr', async () => {
    const args = ['-v', 'error', '-i', '/nao/existe.mp4', '-f', 'rawvideo', '-']
    await assert.rejects(lerQuadrosDoFfmpeg({ arquivo: '/nao/existe.mp4', args, tamanho: 1, aoQuadro: () => {} }), /o ffmpeg não decodificou \/nao\/existe\.mp4: .*No such file/)
  })

  test('falha com o código de saída quando o ffmpeg não diz nada', async () => {
    const args = ['-v', 'quiet', '-i', '/nao/existe.mp4', '-f', 'rawvideo', '-']
    await assert.rejects(lerQuadrosDoFfmpeg({ arquivo: '/nao/existe.mp4', args, tamanho: 1, aoQuadro: () => {} }), /o ffmpeg não decodificou \/nao\/existe\.mp4: saiu com o código \d+/)
  })
})
