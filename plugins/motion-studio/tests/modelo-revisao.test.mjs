// O modelo da página de revisão (skills/review/review-template.html) serve às
// três fases que mostram algo ao usuário: estilo (quadros A/B), voz (amostras)
// e animatic (vídeo por formato). E precisa caber num celular: a 390 px de
// largura, com textos e caminhos longos, nada estoura a página.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { abrirNavegador } from '../scripts/lib/check/navegador.mjs'
import { NODE_MODULES, semPlaywright } from './apoio/playwright.mjs'

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const MODELO = fs.readFileSync(path.join(RAIZ, 'skills', 'review', 'review-template.html'), 'utf8')

describe('modelo da página de revisão', () => {
  test('o animatic sai do formato, não de um 16x9 fixo', () => {
    assert.doesNotMatch(MODELO, /animatic-16x9/)
    assert.match(MODELO, /src="r\{\{N\}\}\/animatic-\{\{FORMATO\}\}\.mp4"/)
  })

  test('tem lugar para os quadros A/B do estilo e para as amostras do teste de vozes', () => {
    assert.match(MODELO, /Quadros A\/B/)
    assert.match(MODELO, /<img src="r\{\{N\}\}\/\{\{QUADRO_A\}\}"/)
    assert.match(MODELO, /<img src="r\{\{N\}\}\/\{\{QUADRO_B\}\}"/)
    assert.match(MODELO, /Teste de vozes/)
    assert.match(MODELO, /<audio controls preload="none" src="r\{\{N\}\}\/\{\{AMOSTRA_DA_VOZ\}\}"><\/audio>/)
  })
})

/** Texto de um achado real (o da rodada que estourou: a tabela ficava com 462 px). */
const FRASE = 'arrancada em duas regiões da tela na batida do carimbo, alarme falso: o selo entra com mola'
/** Um caminho que não tem onde quebrar. */
const CAMINHO = 'out/docfind-reel-teste/check/revisao-9x16.json#medicoes.movimento.numeros.achados'

/** Larguras do modelo preenchido, num celular de 390 px. */
async function medirA390(preencher) {
  const aberto = await abrirNavegador(path.join(NODE_MODULES, '..'))
  assert.ok(aberto.ok, aberto.ok ? '' : aberto.motivo)
  try {
    const pagina = await aberto.navegador.newPage({ viewport: { width: 390, height: 844 } })
    await pagina.setContent(MODELO.replaceAll(/\{\{[^}]+\}\}/g, preencher), { waitUntil: 'domcontentloaded' })
    return await pagina.evaluate(() => ({
      pagina: document.documentElement.scrollWidth,
      tabelas: [...document.querySelectorAll('table')].map((t) => Math.ceil(t.getBoundingClientRect().right)),
      letraALetra: [...document.querySelectorAll('th')].filter((th) => th.getBoundingClientRect().width < 40 && th.textContent.length > 3).map((th) => th.textContent),
    }))
  } finally {
    await aberto.navegador.close()
  }
}

describe('modelo da página de revisão num celular', { skip: await semPlaywright() }, () => {
  test('a 390 px, com frases de achados reais, as tabelas cabem na tela sem quebrar palavras letra a letra', async () => {
    const m = await medirA390(FRASE)
    assert.ok(m.pagina <= 390, `a página tem ${m.pagina} px de largura`)
    for (const direita of m.tabelas) assert.ok(direita <= 390, `uma tabela vai até ${direita} px`)
    assert.deepEqual(m.letraALetra, [])
  })

  test('a 390 px, com um caminho que não quebra, a página não passa da largura da tela (a tabela rola na própria caixa)', async () => {
    const m = await medirA390(`${FRASE} ${CAMINHO}`)
    assert.ok(m.pagina <= 390, `a página tem ${m.pagina} px de largura`)
  })
})
