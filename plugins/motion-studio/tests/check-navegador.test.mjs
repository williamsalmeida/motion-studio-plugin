// Servidor local do estúdio e o ciclo de vida do navegador no verificador de
// slide: falhas de ambiente viram erro (nada fica pendurado nem aberto).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import http from 'node:http'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { servirEstudio } from '../scripts/lib/check/navegador.mjs'
import { medirSlide } from '../scripts/lib/check/slide.mjs'

function estudio() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-nav-'))
  fs.mkdirSync(path.join(dir, 'films', 'demo'), { recursive: true })
  fs.writeFileSync(path.join(dir, 'films', 'demo', 'index.html'), '<!doctype html>')
  return dir
}

test('servirEstudio rejeita (não fica pendurado) quando a porta não abre', { timeout: 5_000 }, async () => {
  const ocupante = http.createServer()
  await new Promise((resolve) => ocupante.listen(0, '127.0.0.1', resolve))
  try {
    await assert.rejects(servirEstudio(estudio(), { porta: ocupante.address().port }), /não consegui servir o estúdio.*EADDRINUSE/)
  } finally {
    ocupante.close()
  }
})

test('servirEstudio serve arquivos do estúdio e fecha', async () => {
  const servidor = await servirEstudio(estudio())
  try {
    const r = await fetch(`${servidor.base}/films/demo/index.html`)
    assert.equal(r.status, 200)
    assert.equal(await r.text(), '<!doctype html>')
    assert.equal((await fetch(`${servidor.base}/../fora`)).status, 404)
  } finally {
    await servidor.fechar()
  }
})

test('medirSlide fecha o navegador quando o servidor do estúdio não sobe', async () => {
  let fechado = false
  const navegador = { newPage: async () => assert.fail('não deveria abrir página'), close: async () => void (fechado = true) }
  const ctx = { estudio: estudio(), id: 'demo', fmt: '16x9', timeline: { duracao: 2, formatos: { '16x9': { W: 640, H: 360 } }, modulo: { BEAT: 0.5 } } }
  await assert.rejects(
    medirSlide(ctx, {
      abrirNavegador: async () => ({ ok: true, navegador }),
      servirEstudio: async () => {
        throw new Error('porta ocupada')
      },
    }),
    /porta ocupada/,
  )
  assert.equal(fechado, true)
})
