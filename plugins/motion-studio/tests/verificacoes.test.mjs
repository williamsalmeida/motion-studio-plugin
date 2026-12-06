// Verificações no registro de produção e o bloqueio de `concluir render`
// (funções de estado puras; quem calcula as marcas dos arquivos é o CLI).
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'

import { decisoesDa } from '../scripts/lib/catalog.mjs'
import { ErroProducao, aprovar, concluir, criarProducao, decidir, faseAtual, lerProducao, relatorio } from '../scripts/lib/state.mjs'
import { aprovarFase } from './apoio/producao.mjs'
import { linhasDasVerificacoes, registrarVerificacao } from '../scripts/lib/verificacoes.mjs'

const EM = '2026-12-06 10:00'
const MARCA = 'a'.repeat(40)
const OUTRA = 'b'.repeat(40)

const responder = (estado, fase) => decisoesDa(fase, estado.narrado).reduce((e, d) => decidir(e, { chave: d.chave, valor: d.chave === 'narracao' ? 'sem narração' : `valor de ${d.chave}`, em: EM }), estado)
const animaticAprovado = () =>
  ['briefing', 'roteiro', 'estilo', 'animatic'].reduce((e, fase) => aprovarFase(responder(e, fase), { fase, nota: 'ok', em: EM }), criarProducao({ id: 'teste', titulo: 'Teste', em: EM }))

const ok = (resumo = 'ok') => ({ estado: 'ok', resumo })
/** Resultado de um formato no modo final; `medicoes` sobrescreve as três que bloqueiam. */
const formato = (fmt, { marca = MARCA, medicoes = {} } = {}) => ({
  marca,
  arquivo: `out/teste/teste-${fmt}.mp4`,
  medicoes: { video: ok(), vazios: ok(), final: ok(), ...medicoes },
  relatorio: `out/teste/check/final-${fmt}.json`,
})
const verificar = (estado, formatos) => registrarVerificacao(estado, { modo: 'final', em: EM, perfil: 'filme', formatos })

describe('registrarVerificacao', () => {
  test('grava a verificação por modo sem mutar o estado', () => {
    const e = animaticAprovado()
    const v = verificar(e, { '16x9': formato('16x9') })
    assert.equal(e.verificacoes.final, undefined)
    assert.deepEqual(v.verificacoes.final.formatos['16x9'].medicoes.video, ok())
    assert.equal(v.verificacoes.final.em, EM)
    assert.equal(v.verificacoes.final.perfil, 'filme')
    assert.equal(v.verificacoes.final.formatos['16x9'].relatorio, 'out/teste/check/final-16x9.json')
  })

  test('medir um formato de novo mantém os outros', () => {
    const v = verificar(verificar(animaticAprovado(), { '16x9': formato('16x9'), '9x16': formato('9x16') }), { '9x16': formato('9x16', { marca: OUTRA }) })
    assert.equal(v.verificacoes.final.formatos['16x9'].marca, MARCA)
    assert.equal(v.verificacoes.final.formatos['9x16'].marca, OUTRA)
  })

  test('cada formato guarda quando e com que perfil foi medido; o topo é a última rodada', () => {
    const DEPOIS = '2026-12-07 09:00'
    const primeiro = verificar(animaticAprovado(), { '16x9': formato('16x9') })
    const v = registrarVerificacao(primeiro, { modo: 'final', em: DEPOIS, perfil: 'banner', formatos: { '9x16': formato('9x16') } })
    assert.equal(v.verificacoes.final.formatos['16x9'].em, EM)
    assert.equal(v.verificacoes.final.formatos['16x9'].perfil, 'filme')
    assert.equal(v.verificacoes.final.formatos['9x16'].em, DEPOIS)
    assert.equal(v.verificacoes.final.formatos['9x16'].perfil, 'banner')
    assert.equal(v.verificacoes.final.em, DEPOIS)
    assert.equal(v.verificacoes.final.perfil, 'banner')
    const linhas = linhasDasVerificacoes(v)
    assert.ok(linhas.some((l) => /16x9 \(2026-12-06 10:00, perfil filme\):/.test(l)), linhas.join('\n'))
    assert.ok(linhas.some((l) => /9x16 \(2026-12-07 09:00, perfil banner\):/.test(l)), linhas.join('\n'))
  })

  test('registro antigo, sem em e perfil no formato, mostra os do topo', () => {
    const v = verificar(animaticAprovado(), { '16x9': formato('16x9') })
    const { em, perfil, ...semDados } = v.verificacoes.final.formatos['16x9']
    const antigo = { ...v, verificacoes: { final: { ...v.verificacoes.final, formatos: { '16x9': semDados } } } }
    assert.ok(linhasDasVerificacoes(antigo).some((l) => /16x9 \(2026-12-06 10:00, perfil filme\):/.test(l)))
  })

  test('recusa modo, estado ou formato malformados', () => {
    const e = animaticAprovado()
    assert.throws(() => registrarVerificacao(e, { modo: 'qualquer', em: EM, perfil: 'filme', formatos: { '16x9': formato('16x9') } }), /modo/)
    assert.throws(() => verificar(e, { '16x9': formato('16x9', { medicoes: { video: { estado: 'talvez' } } }) }), /estado/)
    assert.throws(() => verificar(e, { '16x9': { ...formato('16x9'), marca: '' } }), /marca/)
    assert.throws(() => verificar(e, {}), /formato/)
  })
})

describe('concluir render exige a verificação final', () => {
  const concluirRender = (estado, marcasAtuais) => concluir(estado, { fase: 'render', em: EM, marcasAtuais })

  test('recusa sem verificação e diz o comando', () => {
    assert.throws(() => concluirRender(animaticAprovado(), { '16x9': MARCA }), /16x9: sem verificação final[\s\S]*motion-check teste --final/)
  })

  test('aceita com as que bloqueiam ok e a marca igual à do arquivo atual', () => {
    const e = concluirRender(verificar(animaticAprovado(), { '16x9': formato('16x9') }), { '16x9': MARCA })
    assert.equal(faseAtual(e), 'entrega')
  })

  test('recusa com uma medição que bloqueia em falha, dizendo o formato, a medição e o detalhe', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: { estado: 'falha', resumo: '1 trecho(s) chapado(s): 1,00–2,00 s' } } }) })
    assert.throws(() => concluirRender(e, { '16x9': MARCA }), /16x9: vazios falha: 1 trecho\(s\) chapado\(s\): 1,00–2,00 s/)
  })

  test('recusa com uma medição que bloqueia em nao-mediu', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { video: { estado: 'nao-mediu', resumo: 'timeline.js sem DURATION' } } }) })
    assert.throws(() => concluirRender(e, { '16x9': MARCA }), /video nao-mediu/)
  })

  test('aviso e nao-se-aplica não exigem nada', () => {
    const e = verificar(animaticAprovado(), {
      '16x9': formato('16x9', { medicoes: { final: { estado: 'aviso', resumo: 'termina em movimento' }, vazios: { estado: 'nao-se-aplica', resumo: 'banner' } } }),
    })
    assert.equal(faseAtual(concluirRender(e, { '16x9': MARCA })), 'entrega')
  })

  test('medições que só apontam nunca bloqueiam', () => {
    const e = verificar(animaticAprovado(), {
      '16x9': formato('16x9', { medicoes: { slide: { estado: 'falha', resumo: 'x' }, movimento: { estado: 'nao-mediu', resumo: 'y' } } }),
    })
    assert.equal(faseAtual(concluirRender(e, { '16x9': MARCA })), 'entrega')
  })

  test('uma medição que bloqueia ausente do registro conta como não medida', () => {
    const { final: _, ...semFinal } = formato('16x9').medicoes
    const e = verificar(animaticAprovado(), { '16x9': { ...formato('16x9'), medicoes: semFinal } })
    assert.throws(() => concluirRender(e, { '16x9': MARCA }), /final nao-mediu/)
  })

  test('recusa quando o MP4 foi refeito depois da verificação (a marca mudou)', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9') })
    assert.throws(() => concluirRender(e, { '16x9': OUTRA }), /16x9: o arquivo mudou depois da verificação/)
  })

  test('recusa quando o arquivo medido não existe mais', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9') })
    assert.throws(() => concluirRender(e, { '16x9': null }), /16x9: .*não existe/)
  })

  test('dois formatos com um só verificado: recusa e aponta o que falta', () => {
    const e = verificar(animaticAprovado(), { '16x9': formato('16x9') })
    assert.throws(
      () => concluirRender(e, { '16x9': MARCA, '9x16': OUTRA }),
      (err) => /^- 9x16: sem verificação final/m.test(err.message) && !/^- 16x9:/m.test(err.message),
    )
    const ambos = verificar(e, { '9x16': formato('9x16', { marca: OUTRA }) })
    assert.equal(faseAtual(concluirRender(ambos, { '16x9': MARCA, '9x16': OUTRA })), 'entrega')
  })

  test('sem nenhum formato para conferir, recusa', () => {
    assert.throws(() => concluirRender(verificar(animaticAprovado(), { '16x9': formato('16x9') }), {}), /sem verificação final/)
  })

  test('entrega continua sem exigir verificação', () => {
    const renderizado = concluirRender(verificar(animaticAprovado(), { '16x9': formato('16x9') }), { '16x9': MARCA })
    assert.equal(faseAtual(concluir(renderizado, { fase: 'entrega', em: EM })), 'concluido')
  })
})

test('relatório mostra as verificações por modo e formato', () => {
  const e = verificar(animaticAprovado(), { '16x9': formato('16x9', { medicoes: { vazios: { estado: 'falha', resumo: '1,00–2,00 s chapado' } } }) })
  const md = relatorio(e)
  assert.match(md, /## Verificações/)
  assert.match(md, /verificação final/)
  assert.match(md, /16x9 \(2026-12-06 10:00, perfil filme\)/)
  assert.match(md, /16x9.*video ok.*vazios falha.*final ok/)
  assert.match(md, /vazios: 1,00–2,00 s chapado/)
})

test('registro antigo, sem os campos novos, continua sendo lido e aprovado como antes', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-antigo-'))
  fs.mkdirSync(path.join(dir, 'films', 'antigo'), { recursive: true })
  const antigo = { versao: 1, filme: 'antigo', titulo: 'Antigo', narrado: false, criado: EM, decisoes: {}, aprovacoes: {}, rodadas: [], marcos: {} }
  fs.writeFileSync(path.join(dir, 'films', 'antigo', 'production.json'), JSON.stringify(antigo))
  const e = lerProducao(dir, 'antigo')
  assert.equal(e.verificacoes, undefined)
  const aprovado = aprovar(responder(e, 'briefing'), { fase: 'briefing', nota: 'pode seguir', em: EM })
  assert.equal(faseAtual(aprovado), 'roteiro')
  assert.doesNotMatch(relatorio(aprovado), /Verificações/)
})

describe('leitura de verificações gravadas', () => {
  const gravar = (dados) => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-verif-'))
    fs.mkdirSync(path.join(dir, 'films', 'teste'), { recursive: true })
    fs.writeFileSync(path.join(dir, 'films', 'teste', 'production.json'), JSON.stringify(dados))
    return dir
  }
  const ler = (dados) => lerProducao(gravar(dados), 'teste')
  const verificado = () => verificar(animaticAprovado(), { '16x9': formato('16x9') })

  test('uma verificação gravada pelo motion-check é lida de volta igual', () => {
    const e = verificado()
    assert.deepEqual(ler(e).verificacoes, e.verificacoes)
  })

  test('verificações malformadas são recusadas com uma mensagem clara, não um TypeError', () => {
    const base = verificado()
    const comFinal = (final) => ({ ...base, verificacoes: { final } })
    const casos = [
      [{ ...base, verificacoes: [] }, /"verificacoes" precisa ser um objeto/],
      [{ ...base, verificacoes: { outro: base.verificacoes.final } }, /modo de verificação "outro" desconhecido/],
      [comFinal({ ...base.verificacoes.final, formatos: null }), /verificação final malformada/],
      [comFinal({ ...base.verificacoes.final, em: 3 }), /verificação final malformada/],
      [comFinal({ ...base.verificacoes.final, formatos: { '16x9': { ...formato('16x9'), medicoes: 'ok' } } }), /verificação final, formato 16x9: "medicoes" precisa ser um objeto/],
      [comFinal({ ...base.verificacoes.final, formatos: { '16x9': { ...formato('16x9'), marca: undefined } } }), /verificação final, formato 16x9: falta a marca/],
      [comFinal({ ...base.verificacoes.final, formatos: { '16x9': formato('16x9', { medicoes: { vazios: { estado: 'talvez' } } }) } }), /verificação final, formato 16x9, medição vazios: estado inválido "talvez"/],
    ]
    for (const [dados, erro] of casos) {
      assert.throws(() => ler(dados), (e) => e instanceof ErroProducao && erro.test(e.message), `esperava ${erro}`)
    }
  })
})
