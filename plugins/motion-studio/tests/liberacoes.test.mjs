// Liberações: o usuário libera, com as próprias palavras, um alarme falso de uma
// medição que bloqueia. Vale só para a marca (versão) que foi verificada.
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'

import { decisoesDa } from '../scripts/lib/catalog.mjs'
import { aprovar, concluir, criarProducao, decidir, faseAtual, lerProducao, relatorio } from '../scripts/lib/state.mjs'
import { aprovarFase } from './apoio/producao.mjs'
import { liberar, linhasDasVerificacoes, registrarVerificacao } from '../scripts/lib/verificacoes.mjs'

const EM = '2026-12-06 10:00'
const MARCA = 'a'.repeat(40)
const OUTRA = 'b'.repeat(40)

const responder = (estado, fase) => decisoesDa(fase, estado.narrado).reduce((e, d) => decidir(e, { chave: d.chave, valor: d.chave === 'narracao' ? 'sem narração' : `valor de ${d.chave}`, em: EM }), estado)
const animaticAprovado = () =>
  ['briefing', 'roteiro', 'estilo', 'animatic'].reduce((e, fase) => aprovarFase(responder(e, fase), { fase, nota: 'ok', em: EM }), criarProducao({ id: 'teste', titulo: 'Teste', em: EM }))

const ok = { estado: 'ok', resumo: 'ok' }
const falha = (resumo = 'trecho chapado') => ({ estado: 'falha', resumo })
const formato = (fmt, { marca = MARCA, medicoes = {} } = {}) => ({
  marca,
  arquivo: `out/teste/teste-${fmt}.mp4`,
  medicoes: { video: ok, vazios: ok, final: ok, ...medicoes },
  relatorio: `out/teste/check/final-${fmt}.json`,
})
const verificar = (estado, formatos, modo = 'final') => registrarVerificacao(estado, { modo, em: EM, perfil: 'filme', formatos })
const concluirRender = (estado, marcasAtuais = { '16x9': MARCA }) => concluir(estado, { fase: 'render', em: EM, marcasAtuais })
const NOTA = 'o fundo chapado é de propósito, pode seguir'

describe('liberar', () => {
  test('grava a liberação com a marca da verificação e concluir render passa', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    const liberado = liberar(e, { modo: 'final', medicao: 'vazios', nota: `  ${NOTA} `, em: EM })
    assert.equal(e.liberacoes, undefined, 'não muta o estado')
    assert.deepEqual(liberado.liberacoes, [{ modo: 'final', formato: '16x9', medicao: 'vazios', marca: MARCA, nota: NOTA, em: EM }])
    assert.equal(faseAtual(concluirRender(liberado)), 'entrega')
  })

  test('recusa sem a nota com as palavras do usuário', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    for (const nota of [undefined, '', '   ']) assert.throws(() => liberar(e, { modo: 'final', medicao: 'vazios', nota, em: EM }), /liberar exige --nota com as palavras do usuário/)
  })

  test('recusa sem verificação registrada do modo', () => {
    assert.throws(() => liberar(animaticAprovado(), { modo: 'final', medicao: 'vazios', nota: NOTA, em: EM }), /não há verificação final registrada[\s\S]*motion-check teste --final/)
    const soFinal = verificar({ ...animaticAprovado(), verificacoes: {} }, { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    assert.throws(() => liberar(soFinal, { modo: 'revisao', medicao: 'vazios', nota: NOTA, em: EM }), /não há verificação de revisão registrada/)
  })

  test('recusa quando a medição não falhou nem ficou nao-mediu (ok, aviso, nao-se-aplica)', () => {
    const e = verificar(animaticAprovado(), {
      '16x9': formato('16x9', { medicoes: { final: { estado: 'aviso', resumo: 'termina devagar' }, vazios: { estado: 'nao-se-aplica', resumo: 'banner' } } }),
    })
    assert.throws(() => liberar(e, { modo: 'final', medicao: 'video', nota: NOTA, em: EM }), /16x9: video está ok na verificação final; não há o que liberar/)
    assert.throws(() => liberar(e, { modo: 'final', medicao: 'final', nota: NOTA, em: EM }), /final está aviso/)
    assert.throws(() => liberar(e, { modo: 'final', medicao: 'vazios', nota: NOTA, em: EM }), /vazios está nao-se-aplica/)
  })

  test('recusa uma medição que não bloqueia ou desconhecida', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { slide: falha('texto pequeno') } }) })
    assert.throws(() => liberar(e, { modo: 'final', medicao: 'slide', nota: NOTA, em: EM }), /"slide" não bloqueia; só se liberam: video, vazios, final/)
    assert.throws(() => liberar(e, { modo: 'final', medicao: 'cor', nota: NOTA, em: EM }), /"cor" não bloqueia/)
  })

  test('com mais de um formato, exige o formato, e a liberação vale só para ele', () => {
    const e = verificar(animaticAprovado(), {
      '16x9': formato('16x9', { medicoes: { vazios: falha() } }),
      '9x16': formato('9x16', { marca: OUTRA, medicoes: { vazios: falha() } }),
    })
    assert.throws(() => liberar(e, { modo: 'final', medicao: 'vazios', nota: NOTA, em: EM }), /o filme tem mais de um formato \(16x9, 9x16\): passe --formato/)
    const so16 = liberar(e, { modo: 'final', formato: '16x9', medicao: 'vazios', nota: NOTA, em: EM })
    assert.equal(so16.liberacoes[0].formato, '16x9')
    const marcas = { '16x9': MARCA, '9x16': OUTRA }
    assert.throws(
      () => concluirRender(so16, marcas),
      (err) => /^- 9x16: vazios falha/m.test(err.message) && !/^- 16x9:/m.test(err.message),
    )
    const ambos = liberar(so16, { modo: 'final', formato: '9x16', medicao: 'vazios', nota: NOTA, em: EM })
    assert.equal(ambos.liberacoes[1].marca, OUTRA, 'cada formato guarda a marca do próprio arquivo')
    assert.equal(faseAtual(concluirRender(ambos, marcas)), 'entrega')
  })

  test('exige o formato quando o filme tem mais de um, mesmo com só um verificado', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    const pedido = { modo: 'final', medicao: 'vazios', nota: NOTA, em: EM, formatosDoFilme: ['16x9', '9x16'] }
    assert.throws(() => liberar(e, pedido), /mais de um formato \(16x9, 9x16\)/)
    assert.equal(liberar(e, { ...pedido, formato: '16x9' }).liberacoes.length, 1)
  })

  test('recusa um formato sem verificação', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    assert.throws(() => liberar(e, { modo: 'final', formato: '9x16', medicao: 'vazios', nota: NOTA, em: EM }), /9x16: sem verificação final para liberar \(verificados: 16x9\)/)
  })

  test('uma liberação de outra marca não vale: arquivo refeito e verificado de novo pede nova liberação', () => {
    const liberado = liberar(verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) }), { modo: 'final', medicao: 'vazios', nota: NOTA, em: EM })
    const refeito = verificar(liberado, { '16x9': formato('16x9', { marca: OUTRA, medicoes: { vazios: falha() } }) })
    assert.throws(() => concluirRender(refeito, { '16x9': OUTRA }), /16x9: vazios falha/)
    const deNovo = liberar(refeito, { modo: 'final', medicao: 'vazios', nota: 'continua de propósito', em: EM })
    assert.deepEqual(deNovo.liberacoes.map((l) => l.marca), [MARCA, OUTRA])
    assert.equal(faseAtual(concluirRender(deNovo, { '16x9': OUTRA })), 'entrega')
  })

  test('uma liberação de um modo não vale no outro', () => {
    const revisao = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) }, 'revisao')
    const liberadoNaRevisao = liberar(revisao, { modo: 'revisao', medicao: 'vazios', nota: NOTA, em: EM })
    const e = verificar(liberadoNaRevisao, { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    assert.throws(() => concluirRender(e), /16x9: vazios falha/)
  })

  test('liberar de novo a mesma medição na mesma marca troca a nota em vez de duplicar', () => {
    const e = liberar(verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) }), { modo: 'final', medicao: 'vazios', nota: NOTA, em: EM })
    const outraNota = liberar(e, { modo: 'final', medicao: 'vazios', nota: 'pode seguir mesmo', em: '2026-12-06 11:00' })
    assert.deepEqual(outraNota.liberacoes.map((l) => [l.nota, l.em]), [['pode seguir mesmo', '2026-12-06 11:00']])
  })

  test('a recusa do bloqueio mostra também o caminho da liberação', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha() } }) })
    assert.throws(() => concluirRender(e), /motion-production liberar teste --modo final --medicao <medição> --nota "<palavras do usuário>"/)
  })

  test('nao-mediu exige liberação e é liberável, inclusive quando a medição falta no registro', () => {
    const { final: _, ...semFinal } = formato('16x9').medicoes
    const e = verificar(animaticAprovado(), { '16x9': { ...formato('16x9'), medicoes: { ...semFinal, video: { estado: 'nao-mediu', resumo: 'timeline sem DURATION' } } } })
    assert.throws(() => concluirRender(e), /video nao-mediu/)
    const umaSo = liberar(e, { modo: 'final', medicao: 'video', nota: NOTA, em: EM })
    assert.throws(() => concluirRender(umaSo), /final nao-mediu/)
    const ambas = liberar(umaSo, { modo: 'final', medicao: 'final', nota: NOTA, em: EM })
    assert.equal(faseAtual(concluirRender(ambas)), 'entrega')
  })
})

describe('registro de produção', () => {
  const gravar = (dados) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-liberacoes-'))
    fs.mkdirSync(path.join(dir, 'films', 'teste'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'films', 'teste', 'production.json'), JSON.stringify(dados))
    return dir
  }

  test('registro antigo, sem liberações (nem verificações), é lido e libera normalmente', () => {
    const antigo = animaticAprovado()
    assert.equal(antigo.liberacoes, undefined)
    const lido = lerProducao(gravar(antigo), 'teste')
    assert.equal(lido.liberacoes, undefined)
    const e = liberar(verificar(lido, { '16x9': formato('16x9', { medicoes: { final: falha('parado no fim') } }) }), { modo: 'final', medicao: 'final', nota: NOTA, em: EM })
    assert.equal(faseAtual(concluirRender(e)), 'entrega')
  })

  test('liberações malformadas são recusadas na leitura', () => {
    assert.throws(() => lerProducao(gravar({ ...animaticAprovado(), liberacoes: {} }), 'teste'), /"liberacoes" precisa ser uma lista/)
    const semMarca = [{ modo: 'final', formato: '16x9', medicao: 'vazios', nota: NOTA, em: EM }]
    assert.throws(() => lerProducao(gravar({ ...animaticAprovado(), liberacoes: semMarca }), 'teste'), /liberação 1 malformada/)
  })
})

describe('status e relatório', () => {
  const comLiberacao = () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: falha('1,00–2,00 s chapado'), final: falha('parado no fim') } }) })
    return liberar(e, { modo: 'final', medicao: 'vazios', nota: NOTA, em: '2026-12-06 11:00' })
  }

  test('as linhas do status dizem o que passou, o que falhou e o que o usuário liberou, com a nota', () => {
    const linhas = linhasDasVerificacoes(comLiberacao()).join('\n')
    assert.match(linhas, /16x9 \(2026-12-06 10:00, perfil filme\): video ok · vazios falha \(liberado\) · final falha/)
    assert.match(linhas, /vazios liberado pelo usuário em 2026-12-06 11:00: "o fundo chapado é de propósito, pode seguir"/)
  })

  test('uma liberação de outra marca não aparece como liberada', () => {
    const refeito = verificar(comLiberacao(), { '16x9': formato('16x9', { marca: OUTRA, medicoes: { vazios: falha() } }) })
    const linhas = linhasDasVerificacoes(refeito).join('\n')
    assert.match(linhas, /vazios falha · final ok/)
    assert.doesNotMatch(linhas, /liberado/)
  })

  test('o relatório lista as verificações com as liberações e a nota', () => {
    const md = relatorio(comLiberacao())
    assert.match(md, /## Verificações/)
    assert.match(md, /- 16x9 \(2026-12-06 10:00, perfil filme\): video ok · vazios falha \(liberado\) · final falha/)
    assert.match(md, /- vazios liberado pelo usuário em 2026-12-06 11:00: "o fundo chapado é de propósito, pode seguir"/)
    assert.match(md, /- final: parado no fim/)
  })
})
