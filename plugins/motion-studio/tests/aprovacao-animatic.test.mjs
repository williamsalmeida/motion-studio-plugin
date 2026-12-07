// O bloqueio de `aprovar animatic` pela verificação de revisão (funções de
// estado puras; quem calcula a marca dos fontes do filme é o CLI).
import assert from 'node:assert/strict'
import { describe, test } from 'node:test'

import { abrirRodada, aprovar, criarProducao, faseAtual } from '../scripts/lib/state.mjs'
import { liberar, registrarVerificacao } from '../scripts/lib/verificacoes.mjs'
import { responder } from './apoio/producao.mjs'

const EM = '2026-12-06 10:00'
const FONTE = 'a'.repeat(40)
const EDITADO = 'b'.repeat(40)
const NOTA = 'o preto no meio é de propósito'

const estiloAprovado = () => ['briefing', 'roteiro', 'estilo'].reduce((e, fase) => aprovar(responder(e, fase, { em: EM }), { fase, nota: 'ok', em: EM }), criarProducao({ id: 'teste', titulo: 'Teste', em: EM }))

const ok = () => ({ estado: 'ok', resumo: 'ok' })
/** Um formato verificado no modo revisão: a marca é a dos fontes do filme. */
const formato = (fmt, { marca = FONTE, medicoes = {} } = {}) => ({
  marca,
  arquivo: `out/teste/previews/check-${fmt}.mp4`,
  medicoes: { video: ok(), vazios: ok(), final: ok(), ...medicoes },
  relatorio: `out/teste/check/revisao-${fmt}.json`,
})
const verificar = (estado, formatos) => registrarVerificacao(estado, { modo: 'revisao', em: EM, perfil: 'filme', formatos })
const aprovarAnimatic = (estado, marcasAtuais) => aprovar(responder(estado, 'animatic', { em: EM }), { fase: 'animatic', nota: 'pode renderizar', em: EM, marcasAtuais })
const vaziosFalha = { vazios: { estado: 'falha', resumo: '1 trecho(s) chapado(s): 3,00–4,00 s' } }

describe('aprovar animatic exige a verificação de revisão', () => {
  test('sem verificação: recusa e diz como verificar', () => {
    assert.throws(() => aprovarAnimatic(estiloAprovado(), { '16x9': FONTE }), /16x9: sem verificação de revisão[\s\S]*motion-check teste/)
  })

  test('sem as marcas atuais (o CLI não as calculou): recusa', () => {
    assert.throws(() => aprovarAnimatic(verificar(estiloAprovado(), { '16x9': formato('16x9') })), /sem verificação de revisão/)
  })

  test('verificação ok com a marca atual: aprova', () => {
    const e = aprovarAnimatic(verificar(estiloAprovado(), { '16x9': formato('16x9') }), { '16x9': FONTE })
    assert.equal(e.aprovacoes.animatic.nota, 'pode renderizar')
    assert.equal(faseAtual(e), 'render')
  })

  test('arquivos do filme editados depois da verificação: recusa e pede verificar de novo', () => {
    const e = verificar(estiloAprovado(), { '16x9': formato('16x9') })
    assert.throws(() => aprovarAnimatic(e, { '16x9': EDITADO }), /16x9: os arquivos do filme mudaram depois da verificação[\s\S]*motion-check teste/)
  })

  test('um dos dois formatos sem verificação: recusa nomeando o formato', () => {
    const e = verificar(estiloAprovado(), { '16x9': formato('16x9') })
    assert.throws(
      () => aprovarAnimatic(e, { '16x9': FONTE, '9x16': FONTE }),
      (error) => /- 9x16: sem verificação de revisão/.test(error.message) && !/- 16x9/.test(error.message),
    )
  })

  test('falha não liberada: recusa listando cada falha com o formato e os dois caminhos', () => {
    const e = verificar(estiloAprovado(), {
      '16x9': formato('16x9', { medicoes: vaziosFalha }),
      '9x16': formato('9x16', { medicoes: { final: { estado: 'falha', resumo: '2,10 s parado no fim' } } }),
    })
    assert.throws(
      () => aprovarAnimatic(e, { '16x9': FONTE, '9x16': FONTE }),
      (error) =>
        /aprovar animatic recusado/.test(error.message) &&
        /16x9: vazios falha: 1 trecho\(s\) chapado\(s\): 3,00–4,00 s/.test(error.message) &&
        /9x16: final falha: 2,10 s parado no fim/.test(error.message) &&
        /Corrija e verifique de novo: motion-check teste/.test(error.message) &&
        /motion-production liberar teste --modo revisao --formato <fmt> --medicao <medição> --nota/.test(error.message),
    )
  })

  test('falha num filme de um formato só: o comando de liberar vem sem --formato', () => {
    const e = verificar(estiloAprovado(), { '16x9': formato('16x9', { medicoes: vaziosFalha }) })
    assert.throws(
      () => aprovarAnimatic(e, { '16x9': FONTE }),
      (error) => /motion-production liberar teste --modo revisao --medicao <medição> --nota "<palavras do usuário>"\.?$/m.test(error.message) && !/--formato/.test(error.message),
    )
  })

  test('falha liberada pelo usuário para a mesma marca: aprova', () => {
    const e = liberar(verificar(estiloAprovado(), { '16x9': formato('16x9', { medicoes: vaziosFalha }) }), { modo: 'revisao', medicao: 'vazios', nota: NOTA, em: EM })
    assert.equal(aprovarAnimatic(e, { '16x9': FONTE }).aprovacoes.animatic.em, EM)
  })

  test('liberação dada antes de uma edição não cobre a versão nova', () => {
    const liberado = liberar(verificar(estiloAprovado(), { '16x9': formato('16x9', { medicoes: vaziosFalha }) }), { modo: 'revisao', medicao: 'vazios', nota: NOTA, em: EM })
    const reverificado = verificar(liberado, { '16x9': formato('16x9', { marca: EDITADO, medicoes: vaziosFalha }) })
    assert.throws(() => aprovarAnimatic(reverificado, { '16x9': EDITADO }), /16x9: vazios falha/)
  })

  test('filme fora do contrato: as três nao-mediu, liberadas pelo usuário, aprovam', () => {
    const naoMediu = { estado: 'nao-mediu', resumo: 'films/teste/timeline.js não exporta FPS' }
    let e = verificar(estiloAprovado(), { '16x9': formato('16x9', { medicoes: { video: naoMediu, vazios: naoMediu, final: naoMediu } }) })
    assert.throws(() => aprovarAnimatic(e, { '16x9': FONTE }), /video nao-mediu[\s\S]*vazios nao-mediu[\s\S]*final nao-mediu/)
    for (const medicao of ['video', 'vazios', 'final']) e = liberar(e, { modo: 'revisao', medicao, nota: 'é um filme Remotion, vi e está bom', em: EM })
    assert.equal(faseAtual(aprovarAnimatic(e, { '16x9': FONTE })), 'render')
  })

  test('uma verificação final não substitui a de revisão', () => {
    const e = registrarVerificacao(estiloAprovado(), { modo: 'final', em: EM, perfil: 'filme', formatos: { '16x9': formato('16x9') } })
    assert.throws(() => aprovarAnimatic(e, { '16x9': FONTE }), /sem verificação de revisão/)
  })

  test('as outras aprovações não pedem verificação', () => {
    assert.equal(estiloAprovado().aprovacoes.estilo.nota, 'ok')
  })

  test('abrir uma rodada não mexe nas verificações', () => {
    const verificado = verificar(estiloAprovado(), { '16x9': formato('16x9') })
    const aprovado = aprovarAnimatic(verificado, { '16x9': FONTE })
    const rodada = abrirRodada(aprovado, { fase: 'animatic', pedidos: ['mais rápido no meio'], em: EM })
    assert.equal(rodada.aprovacoes.animatic, undefined)
    assert.deepEqual(rodada.verificacoes, verificado.verificacoes)
    assert.equal(aprovarAnimatic(rodada, { '16x9': FONTE }).aprovacoes.animatic.em, EM)
  })
})
