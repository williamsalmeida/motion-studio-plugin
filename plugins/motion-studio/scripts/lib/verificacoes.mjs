// Verificações automáticas (motion-check) no registro de produção.
//
// Campo opcional `verificacoes` do production.json, por modo:
//
//   verificacoes.<modo> = {
//     em, perfil,
//     formatos: { <fmt>: { marca, arquivo, medicoes: { <medicao>: { estado, resumo } }, relatorio } }
//   }
//
// Registros antigos, sem o campo, continuam válidos (a VERSAO não sobe). Só o
// motion-check grava verificações. Tudo aqui é puro: quem calcula as marcas dos
// arquivos (sha1) é o CLI, que as passa prontas.
import { ESTADOS, exigeAcao } from './check/resultado.mjs'
import { ErroProducao } from './erros.mjs'

/** Modos do motion-check. `final` mede o arquivo entregue; `revisao`, a prévia (ticket do modo revisão). */
export const MODOS_VERIFICACAO = ['revisao', 'final']

/**
 * Medições que bloqueiam o avanço. As demais (slide, movimento) só apontam e
 * nunca bloqueiam. O perfil da peça muda o ESTADO de uma medição (ex.: banner
 * deixa `vazios` em aviso), não esta lista.
 */
export const BLOQUEANTES = ['video', 'vazios', 'final']

/** Onde está cada modo, para as mensagens. */
const NOME_DO_MODO = { revisao: 'de revisão', final: 'final' }
const COMANDO_DO_MODO = { revisao: (id) => `motion-check ${id}`, final: (id) => `motion-check ${id} --final` }

/**
 * @typedef {import('./check/resultado.mjs').Estado} Estado
 * @typedef {{ estado: Estado, resumo?: string }} MedicaoGravada
 * @typedef {{ marca: string, arquivo: string, medicoes: Record<string, MedicaoGravada>, relatorio: string }} FormatoVerificado
 * @typedef {{ em: string, perfil: string, formatos: Record<string, FormatoVerificado> }} Verificacao
 * @typedef {Partial<Record<'revisao'|'final', Verificacao>>} Verificacoes
 */

function validarModo(modo) {
  if (!MODOS_VERIFICACAO.includes(modo)) throw new ErroProducao(`modo de verificação inválido "${modo}" (use ${MODOS_VERIFICACAO.join(', ')})`)
}

/**
 * Grava o resultado de um modo. Formatos medidos de novo substituem os antigos;
 * os outros formatos do mesmo modo ficam (a marca já diz se continuam valendo).
 * @param {{ verificacoes?: Verificacoes }} estado
 * @param {{ modo: 'revisao'|'final', em: string, perfil: string, formatos: Record<string, FormatoVerificado> }} verificacao
 */
export function registrarVerificacao(estado, { modo, em, perfil, formatos }) {
  validarModo(modo)
  const entradas = Object.entries(formatos ?? {})
  if (!entradas.length) throw new ErroProducao('a verificação precisa de ao menos um formato medido')
  for (const [fmt, f] of entradas) {
    if (typeof f?.marca !== 'string' || !f.marca) throw new ErroProducao(`formato ${fmt}: falta a marca do que foi medido`)
    if (typeof f.arquivo !== 'string' || typeof f.relatorio !== 'string') throw new ErroProducao(`formato ${fmt}: faltam o arquivo medido e o relatório`)
    for (const [nome, m] of Object.entries(f.medicoes ?? {})) {
      if (!ESTADOS.includes(m?.estado)) throw new ErroProducao(`formato ${fmt}, medição ${nome}: estado inválido "${m?.estado}" (use ${ESTADOS.join(', ')})`)
    }
  }
  const anterior = estado.verificacoes?.[modo]
  const novo = { em, perfil, formatos: { ...(anterior?.formatos ?? {}), ...formatos } }
  return { ...estado, verificacoes: { ...(estado.verificacoes ?? {}), [modo]: novo } }
}

/**
 * O que impede o avanço por causa das verificações de um modo. Lista vazia = liberado.
 * `marcasAtuais` tem um item por formato do filme: a marca atual (sha1) ou null
 * quando o arquivo medido não existe mais.
 * @param {{ verificacoes?: Verificacoes }} estado
 * @param {{ modo: 'revisao'|'final', marcasAtuais: Record<string, string|null> }} opcoes
 * @returns {string[]}
 */
export function pendenciasDeVerificacao(estado, { modo, marcasAtuais }) {
  validarModo(modo)
  const verificacao = estado.verificacoes?.[modo]
  const formatos = Object.keys(marcasAtuais ?? {})
  if (!formatos.length) return [`sem verificação ${NOME_DO_MODO[modo]}: nenhum formato do filme para conferir`]
  const pend = []
  for (const fmt of formatos) {
    const f = verificacao?.formatos?.[fmt]
    if (!f) {
      pend.push(`${fmt}: sem verificação ${NOME_DO_MODO[modo]}`)
      continue
    }
    const atual = marcasAtuais[fmt]
    if (atual === null) {
      pend.push(`${fmt}: o arquivo medido (${f.arquivo}) não existe mais`)
      continue
    }
    if (atual !== f.marca) {
      pend.push(`${fmt}: o arquivo mudou depois da verificação (${f.arquivo} foi refeito); verifique de novo`)
      continue
    }
    for (const nome of BLOQUEANTES) {
      const m = f.medicoes?.[nome] ?? { estado: 'nao-mediu', resumo: 'medição ausente do registro' }
      if (exigeAcao(m.estado)) pend.push(`${fmt}: ${nome} ${m.estado}${m.resumo ? `: ${m.resumo}` : ''}`)
    }
  }
  return pend
}

/**
 * Mensagem de recusa: o que falhou, onde, e o caminho para resolver.
 * @param {string} id
 * @param {'revisao'|'final'} modo
 * @param {string[]} pendencias
 */
export function mensagemDeRecusa(id, modo, pendencias) {
  return [
    `a verificação ${NOME_DO_MODO[modo]} não libera:`,
    ...pendencias.map((p) => `- ${p}`),
    `Corrija e verifique de novo: ${COMANDO_DO_MODO[modo](id)} (o relatório completo de cada formato diz onde e como resolver).`,
  ].join('\n')
}

/**
 * Linhas legíveis das verificações (para status e relatório).
 * @param {{ verificacoes?: Verificacoes }} estado
 * @param {{ detalhes?: boolean }} [opcoes] detalhes: o resumo das medições que pedem ação
 * @returns {string[]}
 */
export function linhasDasVerificacoes(estado, { detalhes = false } = {}) {
  const linhas = []
  for (const modo of MODOS_VERIFICACAO) {
    const v = estado.verificacoes?.[modo]
    if (!v) continue
    linhas.push(`verificação ${modo} (${v.em}, perfil ${v.perfil}):`)
    for (const [fmt, f] of Object.entries(v.formatos)) {
      const estados = Object.entries(f.medicoes).map(([nome, m]) => `${nome} ${m.estado}`)
      linhas.push(`  ${fmt}: ${estados.join(' · ')} — ${f.arquivo}`)
      if (!detalhes) continue
      for (const [nome, m] of Object.entries(f.medicoes)) if (m.estado !== 'ok' && m.resumo) linhas.push(`    ${nome}: ${m.resumo}`)
      linhas.push(`    relatório: ${f.relatorio}`)
    }
  }
  return linhas
}
