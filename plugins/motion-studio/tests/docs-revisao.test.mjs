// As skills e o revisor independente são Markdown lido por agentes: um comando,
// uma opção ou um caminho errado ali vira um passo que falha no meio do ciclo.
// Estes testes conferem o que as docs citam contra o código e a ajuda dos CLIs.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { caminhoDoRelatorio } from '../scripts/lib/check/filme.mjs'
import { MEDICOES_DA_REVISAO } from '../scripts/lib/check/revisao.mjs'
import { REGRAS_DO_SLIDE } from '../scripts/lib/check/slide-regras.mjs'

const RAIZ = path.join(path.dirname(fileURLToPath(import.meta.url)), '..')
const ler = (rel) => fs.readFileSync(path.join(RAIZ, rel), 'utf8')
const ajuda = (bin) => spawnSync(process.execPath, [path.join(RAIZ, 'bin', bin), '--help'], { encoding: 'utf8' }).stdout

/** Todos os Markdown que os agentes leem: skills e agentes do plugin. */
function docs() {
  const lista = []
  const andar = (dir) => {
    for (const e of fs.readdirSync(path.join(RAIZ, dir), { withFileTypes: true })) {
      const rel = path.join(dir, e.name)
      if (e.isDirectory()) andar(rel)
      else if (e.name.endsWith('.md') && !e.name.startsWith('LICENSE')) lista.push(rel)
    }
  }
  andar('skills')
  andar('agents')
  return lista.map((rel) => ({ rel, texto: ler(rel) }))
}

/** Trechos de código em crase que começam pelo comando dado. */
const trechos = (texto, comando) => [...texto.matchAll(/`([^`\n]+)`/g)].map((m) => m[1]).filter((t) => t.startsWith(comando))
const opcoes = (trecho) => [...trecho.matchAll(/(?:^|\s)(--[a-z-]+)/g)].map((m) => m[1])

const REVISOR = ler('agents/frame-reviewer.md')
const REVIEW = ler('skills/review/SKILL.md')
const FILM = ler('skills/film/SKILL.md')
const SCENES = ler('skills/scenes/SKILL.md')
const MODELO = ler('skills/review/review-template.html')

/** Linhas da tabela da rubrica no revisor: `| N | **nome** | quando passa |`. */
const pontosDoRevisor = () => [...REVISOR.matchAll(/^\| (\d+) \| \*\*([^*]+)\*\* \|/gm)].map((m) => ({ n: Number(m[1]), nome: m[2] }))

describe('comandos citados nas skills e no revisor', () => {
  test('cada subcomando de motion-production existe, com as opções que a ajuda lista', () => {
    const texto = ajuda('motion-production')
    const subcomandos = new Set([...texto.matchAll(/^ {2}([a-z]+) /gm)].map((m) => m[1]))
    let citados = 0
    for (const { rel, texto: doc } of docs()) {
      for (const trecho of trechos(doc, 'motion-production ')) {
        citados++
        const sub = trecho.split(/\s+/)[1]
        assert.ok(subcomandos.has(sub), `${rel}: "${trecho}" usa o subcomando ${sub}, que motion-production não tem`)
        for (const o of opcoes(trecho)) assert.ok(texto.includes(o), `${rel}: "${trecho}" usa ${o}, que a ajuda de motion-production não lista`)
      }
    }
    assert.ok(citados > 10, `só ${citados} comandos achados: a extração quebrou`)
  })

  test('cada opção de motion-check citada está na ajuda dele', () => {
    const texto = ajuda('motion-check')
    let citados = 0
    for (const { rel, texto: doc } of docs()) {
      for (const trecho of trechos(doc, 'motion-check ')) {
        citados++
        for (const o of opcoes(trecho)) assert.ok(texto.includes(o), `${rel}: "${trecho}" usa ${o}, que a ajuda de motion-check não lista`)
      }
    }
    assert.ok(citados >= 3, `só ${citados} comandos do motion-check achados: as skills precisam citá-lo`)
  })

  test('a ajuda do motion-check cita cada regra do slide', () => {
    const texto = ajuda('motion-check')
    for (const { id } of REGRAS_DO_SLIDE) assert.match(texto, new RegExp(`\\b${id}\\b`), `a ajuda do motion-check não cita a regra ${id} do slide`)
  })

  test('cada modo de render.mjs citado existe no renderer do kit', () => {
    const fonte = ler('kit/base/render.mjs')
    const modos = new Set(fonte.match(/const MODES = \{([^}]+)\}/)[1].split(',').map((s) => s.trim()))
    for (const { rel, texto: doc } of docs()) {
      for (const m of doc.matchAll(/render\.mjs ([a-z]+)/g)) assert.ok(modos.has(m[1]), `${rel}: render.mjs ${m[1]} não é um modo do kit (há: ${[...modos].join(', ')})`)
    }
  })
})

describe('revisor independente (agents/frame-reviewer.md)', () => {
  test('pontua os 20 itens da rubrica, 0 ou 1, sem as notas de 1 a 10', () => {
    assert.deepEqual(
      pontosDoRevisor().map((p) => p.n),
      Array.from({ length: 20 }, (_, i) => i + 1),
    )
    assert.match(REVISOR, /0 ou 1/)
    assert.doesNotMatch(REVISOR, /1 a 10|NOTAS\n/)
  })

  test('bug bloqueante limita a 14; ok para mostrar exige 17 ou mais e nenhum bug', () => {
    assert.match(REVISOR, /limita a nota a 14/)
    assert.match(REVISOR, /OK PARA MOSTRAR: sim \| não/)
    assert.match(REVISOR, /17 ou mais e nenhum bug bloqueante/)
  })

  test('recebe o relatório das medições no caminho que o motion-check grava e classifica os achados', () => {
    for (const modo of ['revisao', 'final']) assert.ok(REVISOR.includes(caminhoDoRelatorio('<id>', modo, '<fmt>')), `cite ${caminhoDoRelatorio('<id>', modo, '<fmt>')}`)
    assert.match(REVISOR, /real \| alarme falso/)
    for (const medicao of ['movimento', 'slide']) assert.ok(REVISOR.includes(`\`${medicao}\``), `o revisor precisa tratar os achados de ${medicao}`)
  })

  test('na fase de estilo os itens de movimento ficam "não se aplica"', () => {
    const estilo = REVISOR.slice(REVISOR.indexOf('### Fase de estilo'))
    assert.match(estilo, /itens de movimento ficam\s+"não se aplica": 13, 14, 15, 16 e 18/)
  })

  test('traz o aviso de licença do cinetic (MIT)', () => {
    assert.match(REVISOR, /Copyright \(c\) 2026 Leonxlnx/)
    assert.ok(REVISOR.includes('scripts/lib/check/LICENSE-cinetic'))
    assert.ok(fs.existsSync(path.join(RAIZ, 'scripts/lib/check/LICENSE-cinetic')))
  })
})

describe('skill de revisão e página de revisão', () => {
  test('o ciclo roda o motion-check antes da folha de contato', () => {
    const ciclo = REVIEW.slice(REVIEW.indexOf('## Ciclo de qualidade'), REVIEW.indexOf('## Página de revisão'))
    const check = ciclo.indexOf('`motion-check <id>`')
    assert.ok(check > 0, 'o ciclo cita `motion-check <id>`')
    assert.ok(check < ciclo.indexOf('render.mjs sheet'), 'o motion-check vem antes da folha')
  })

  test('a regra de término é 17–20 mostra, 13–16 corrige, 12 ou menos reestrutura', () => {
    assert.match(REVIEW, /17–20[^\n]*mostr/)
    assert.match(REVIEW, /13–16[^\n]*corrij/)
    assert.match(REVIEW, /12 ou menos[^\n]*reestrutur/)
    assert.doesNotMatch(REVIEW, /1 a 10|todos os eixos/)
  })

  test('o render final é conferido pelo modo final, não pela conferência manual', () => {
    const final = REVIEW.slice(REVIEW.indexOf('## Render final'), REVIEW.indexOf('## Entrega'))
    assert.ok(final.includes('`motion-check <id> --final`'))
    assert.doesNotMatch(final, /ebur128|color_primaries/)
  })

  test('a página mostra a pontuação dos 20 pontos e os números de cada medição', () => {
    for (const { n, nome } of pontosDoRevisor()) assert.ok(MODELO.includes(`<td>${n}</td><td>${nome}</td>`), `a página precisa da linha do ponto ${n} (${nome})`)
    assert.match(MODELO, /\{\{PONTOS\}\}/)
    for (const medicao of MEDICOES_DA_REVISAO) assert.ok(MODELO.includes(`<td>${medicao}</td>`), `a página precisa da linha da medição ${medicao}`)
    assert.match(MODELO, /real ou alarme falso/i)
    assert.doesNotMatch(MODELO, /\{\{0-10\}\}/)
  })
})

describe('skills de produção e de cenas', () => {
  test('a skill do filme cita a medição a partir do animatic e o modo final no render', () => {
    const linha = (fase) => FILM.split('\n').find((l) => l.startsWith(`| ${fase} |`))
    assert.match(linha('animatic'), /`motion-check <id>`/)
    assert.match(linha('animatic'), /17/)
    assert.match(linha('render'), /`motion-check <id> --final`/)
  })

  test('a skill de cenas documenta as marcas que o verificador de slide lê', () => {
    const pagina = ler('scripts/lib/check/slide-pagina.mjs')
    for (const seletor of ['[data-ui]', '[data-ui="captured"]', '[data-legenda]']) {
      assert.ok(pagina.includes(seletor), `o verificador lê ${seletor}`)
      assert.ok(SCENES.includes(seletor.slice(1, -1)), `a skill de cenas explica ${seletor.slice(1, -1)}`)
    }
  })
})

test('o aviso de licença do cinetic cobre a rubrica adaptada', () => {
  const licencas = ler('scripts/lib/check/LICENSES.md')
  const cinetic = licencas.slice(licencas.indexOf('## cinetic'))
  assert.ok(cinetic.includes('agents/frame-reviewer.md'))
  assert.ok(cinetic.includes('references/taste.md'))
})
