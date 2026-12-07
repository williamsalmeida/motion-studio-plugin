// A marca da verificação de revisão: o sha1 dos fontes do filme
// (films/<id>/ e assets/<id>/), sem o registro de produção, os textos em
// Markdown e as dependências instaladas.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'

import { marcaDosFontes } from '../scripts/lib/check/marca.mjs'

/** Estúdio com o filme `demo`: fontes, Markdown, registro, assets e uma dependência instalada. */
function estudio() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-marca-'))
  const film = path.join(dir, 'films', 'demo')
  const arquivos = {
    'films/demo/timeline.js': 'export const FPS = 60\n',
    'films/demo/scenes/opening.js': 'export const abre = 1\n',
    'films/demo/README.md': '# Demo\n',
    'films/demo/production.json': '{}\n',
    'films/demo/node_modules/pacote/index.js': 'module.exports = 1\n',
    'assets/demo/captura.png': 'png',
    'films/outro/timeline.js': 'export const FPS = 30\n',
    'out/demo/previews/check-16x9.mp4': 'mp4',
  }
  for (const [rel, conteudo] of Object.entries(arquivos)) {
    fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
    fs.writeFileSync(path.join(dir, rel), conteudo)
  }
  fs.mkdirSync(film, { recursive: true })
  return dir
}

const escrever = (dir, rel, conteudo) => {
  fs.mkdirSync(path.dirname(path.join(dir, rel)), { recursive: true })
  fs.writeFileSync(path.join(dir, rel), conteudo)
}

describe('marcaDosFontes', () => {
  test('é um sha1 estável: os mesmos arquivos dão a mesma marca', async () => {
    const dir = estudio()
    const marca = await marcaDosFontes(dir, 'demo')
    assert.match(marca, /^[0-9a-f]{40}$/)
    assert.equal(await marcaDosFontes(dir, 'demo'), marca)
  })

  test('editar um fonte, um asset, criar ou renomear um arquivo muda a marca', async () => {
    const mudancas = [
      (dir) => escrever(dir, 'films/demo/scenes/opening.js', 'export const abre = 2\n'),
      (dir) => escrever(dir, 'assets/demo/captura.png', 'outro png'),
      (dir) => escrever(dir, 'films/demo/scenes/closing.js', 'export const fecha = 1\n'),
      (dir) => fs.renameSync(path.join(dir, 'films/demo/scenes/opening.js'), path.join(dir, 'films/demo/scenes/abertura.js')),
    ]
    for (const mudar of mudancas) {
      const dir = estudio()
      const antes = await marcaDosFontes(dir, 'demo')
      mudar(dir)
      assert.notEqual(await marcaDosFontes(dir, 'demo'), antes, String(mudar))
    }
  })

  test('editar Markdown, o registro de produção, dependências, outro filme ou out/ não muda a marca', async () => {
    const dir = estudio()
    const antes = await marcaDosFontes(dir, 'demo')
    escrever(dir, 'films/demo/README.md', '# Demo editado\n')
    escrever(dir, 'films/demo/SCRIPT.md', 'roteiro novo\n')
    escrever(dir, 'films/demo/production.json', '{ "mudou": true }\n')
    escrever(dir, 'films/demo/node_modules/pacote/index.js', 'module.exports = 2\n')
    escrever(dir, 'films/outro/timeline.js', 'export const FPS = 24\n')
    escrever(dir, 'out/demo/previews/check-16x9.mp4', 'outro mp4')
    escrever(dir, 'films/demo/.DS_Store', 'finder')
    assert.equal(await marcaDosFontes(dir, 'demo'), antes)
  })

  test('um filme sem assets/<id>/ também tem marca', async () => {
    const dir = estudio()
    fs.rmSync(path.join(dir, 'assets'), { recursive: true })
    assert.match(await marcaDosFontes(dir, 'demo'), /^[0-9a-f]{40}$/)
  })
})
