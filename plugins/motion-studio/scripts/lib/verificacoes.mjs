// Verificações automáticas (motion-check) no registro de produção.
//
// Campo opcional `verificacoes` do production.json, por modo:
//
//   verificacoes.<modo> = {
//     em, perfil,
//     formatos: { <fmt>: { em, perfil, marca, arquivo, medicoes: { <medicao>: { estado, resumo } }, relatorio } }
//   }
//
// `em` e `perfil` de cada formato dizem quando e com que perfil ele foi medido
// (re-medir um formato não muda os outros); os do topo são os da última rodada.
// Registros antigos sem eles no formato usam os do topo.
//
// E o campo opcional `liberacoes`: o usuário libera, com as próprias palavras,
// um alarme falso de uma medição que bloqueia, num modo e formato, para a marca
// verificada:
//
//   liberacoes = [{ modo, formato, medicao, marca, nota, em }]
//
// Registros antigos, sem os campos, continuam válidos (a VERSAO não sobe). Só o
// motion-check grava verificações, e só o `motion-production liberar` grava
// liberações. Tudo aqui é puro: quem calcula as marcas dos arquivos (sha1) é o
// CLI, que as passa prontas.
import { ESTADOS, exigeAcao } from './check/resultado.mjs'
import { ErroProducao } from './erros.mjs'

/** Modos do motion-check. `final` mede o arquivo entregue; `revisao`, a prévia renderizada de novo pelo próprio motion-check. */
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
 * O que mudou quando a marca não bate. Na revisão, a marca é o sha1 dos fontes
 * do filme (films/<id>/ e assets/<id>/); no final, o sha1 do arquivo entregue.
 */
const MUDOU_DEPOIS = {
  revisao: () => 'os arquivos do filme mudaram depois da verificação',
  final: (f) => `o arquivo mudou depois da verificação (${f.arquivo} foi refeito)`,
}

/**
 * @typedef {import('./check/resultado.mjs').Estado} Estado
 * @typedef {{ estado: Estado, resumo?: string }} MedicaoGravada
 * @typedef {{ marca: string, arquivo: string, medicoes: Record<string, MedicaoGravada>, relatorio: string }} FormatoMedido o que o CLI passa
 * @typedef {FormatoMedido & { em?: string, perfil?: string }} FormatoVerificado em e perfil: ausentes em registros antigos
 * @typedef {{ em: string, perfil: string, formatos: Record<string, FormatoVerificado> }} Verificacao
 * @typedef {Partial<Record<'revisao'|'final', Verificacao>>} Verificacoes
 * @typedef {{ modo: 'revisao'|'final', formato: string, medicao: string, marca: string, nota: string, em: string }} Liberacao
 */

/** Medição gravada num formato; ausente do registro conta como não medida. */
const medicaoGravada = (formato, nome) => formato.medicoes?.[nome] ?? { estado: 'nao-mediu', resumo: 'medição ausente do registro' }

function validarModo(modo) {
  if (!MODOS_VERIFICACAO.includes(modo)) throw new ErroProducao(`modo de verificação inválido "${modo}" (use ${MODOS_VERIFICACAO.join(', ')})`)
}

const ehObjeto = (v) => typeof v === 'object' && v !== null && !Array.isArray(v)
const textoCheio = (v) => typeof v === 'string' && v.length > 0

/**
 * Confere um formato verificado; `onde` abre as mensagens de erro.
 * @param {unknown} f
 * @param {string} onde
 */
function conferirFormato(f, onde) {
  if (!ehObjeto(f) || !textoCheio(f.marca)) throw new ErroProducao(`${onde}: falta a marca do que foi medido`)
  if (typeof f.arquivo !== 'string' || typeof f.relatorio !== 'string') throw new ErroProducao(`${onde}: faltam o arquivo medido e o relatório`)
  if (f.medicoes !== undefined && !ehObjeto(f.medicoes)) throw new ErroProducao(`${onde}: "medicoes" precisa ser um objeto`)
  for (const [nome, m] of Object.entries(f.medicoes ?? {})) {
    if (!ESTADOS.includes(m?.estado)) throw new ErroProducao(`${onde}, medição ${nome}: estado inválido "${m?.estado}" (use ${ESTADOS.join(', ')})`)
  }
}

/**
 * Grava o resultado de um modo. Formatos medidos de novo substituem os antigos;
 * os outros formatos do mesmo modo ficam (a marca já diz se continuam valendo).
 * @param {{ verificacoes?: Verificacoes }} estado
 * @param {{ modo: 'revisao'|'final', em: string, perfil: string, formatos: Record<string, FormatoMedido> }} verificacao
 */
export function registrarVerificacao(estado, { modo, em, perfil, formatos }) {
  validarModo(modo)
  const entradas = Object.entries(formatos ?? {})
  if (!entradas.length) throw new ErroProducao('a verificação precisa de ao menos um formato medido')
  for (const [fmt, f] of entradas) conferirFormato(f, `formato ${fmt}`)
  const anterior = estado.verificacoes?.[modo]
  const medidos = Object.fromEntries(entradas.map(([fmt, f]) => [fmt, { ...f, em, perfil }]))
  const novo = { em, perfil, formatos: { ...(anterior?.formatos ?? {}), ...medidos } }
  return { ...estado, verificacoes: { ...(estado.verificacoes ?? {}), [modo]: novo } }
}

/**
 * O que impede o avanço por causa das verificações de um modo. Lista vazia = liberado.
 * Cada medição que bloqueia precisa estar `ok` (ou `aviso`/`nao-se-aplica`) ou
 * ter uma liberação do usuário com a mesma marca da verificação atual.
 * `marcasAtuais` tem um item por formato do filme: a marca atual (sha1) ou null
 * quando o arquivo medido não existe mais.
 * @param {{ verificacoes?: Verificacoes, liberacoes?: Liberacao[] }} estado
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
      pend.push(`${fmt}: ${MUDOU_DEPOIS[modo](f)}; verifique de novo`)
      continue
    }
    for (const nome of BLOQUEANTES) {
      const m = medicaoGravada(f, nome)
      if (exigeAcao(m.estado) && !liberada(estado, { modo, formato: fmt, medicao: nome, marca: f.marca })) pend.push(`${fmt}: ${nome} ${m.estado}${m.resumo ? `: ${m.resumo}` : ''}`)
    }
  }
  return pend
}

/**
 * Liberação de uma medição que bloqueia, dada pelo usuário para um alarme
 * falso. Vale só para a marca que foi verificada: um arquivo refeito e
 * verificado de novo precisa de outra liberação.
 * @param {{ verificacoes?: Verificacoes, liberacoes?: Liberacao[] }} estado
 * @param {{ modo: 'revisao'|'final', formato?: string, medicao: string, nota: string, em: string, formatosDoFilme?: string[] }} pedido
 *   formatosDoFilme: os formatos da timeline (o CLI lê); com mais de um, `formato` é obrigatório
 */
export function liberar(estado, { modo, formato, medicao, nota, em, formatosDoFilme }) {
  validarModo(modo)
  if (!nota?.trim()) throw new ErroProducao('liberar exige --nota com as palavras do usuário (ex.: --nota "o fundo chapado é de propósito")')
  if (!BLOQUEANTES.includes(medicao)) throw new ErroProducao(`"${medicao}" não bloqueia; só se liberam: ${BLOQUEANTES.join(', ')}`)
  const verificacao = estado.verificacoes?.[modo]
  if (!verificacao) throw new ErroProducao(`não há verificação ${NOME_DO_MODO[modo]} registrada para liberar. Rode antes: ${COMANDO_DO_MODO[modo](estado.filme)}`)
  const verificados = Object.keys(verificacao.formatos)
  const formatos = [...new Set([...(formatosDoFilme ?? []), ...verificados])]
  if (!formato && formatos.length > 1) throw new ErroProducao(`o filme tem mais de um formato (${formatos.join(', ')}): passe --formato <fmt>`)
  const fmt = formato ?? verificados[0]
  const f = verificacao.formatos[fmt]
  if (!f) throw new ErroProducao(`${fmt}: sem verificação ${NOME_DO_MODO[modo]} para liberar (verificados: ${verificados.join(', ')})`)
  const m = medicaoGravada(f, medicao)
  if (!exigeAcao(m.estado)) throw new ErroProducao(`${fmt}: ${medicao} está ${m.estado} na verificação ${NOME_DO_MODO[modo]}; não há o que liberar`)
  const liberacao = { modo, formato: fmt, medicao, marca: f.marca, nota: nota.trim(), em }
  const outras = (estado.liberacoes ?? []).filter((l) => !mesmaLiberacao(l, liberacao))
  return { ...estado, liberacoes: [...outras, liberacao] }
}

/**
 * Confere as liberações lidas de um production.json. Campo opcional: registros
 * antigos não o têm.
 * @param {unknown} liberacoes
 * @param {string} origem o arquivo lido, para a mensagem
 */
export function validarLiberacoes(liberacoes, origem) {
  if (liberacoes === undefined) return
  if (!Array.isArray(liberacoes)) throw new ErroProducao(`${origem}: "liberacoes" precisa ser uma lista`)
  liberacoes.forEach((l, i) => {
    const campos = ['modo', 'formato', 'medicao', 'marca', 'nota', 'em']
    if (campos.some((c) => typeof l?.[c] !== 'string' || !l[c]) || !MODOS_VERIFICACAO.includes(l.modo)) {
      throw new ErroProducao(`${origem}: liberação ${i + 1} malformada (precisa de ${campos.join(', ')})`)
    }
  })
}

/**
 * Confere as verificações lidas de um production.json (conteúdo não confiável:
 * um campo malformado não pode virar TypeError adiante). Campo opcional:
 * registros antigos não o têm.
 * @param {unknown} verificacoes
 * @param {string} origem o arquivo lido, para a mensagem
 */
export function validarVerificacoes(verificacoes, origem) {
  if (verificacoes === undefined) return
  if (!ehObjeto(verificacoes)) throw new ErroProducao(`${origem}: "verificacoes" precisa ser um objeto`)
  for (const [modo, v] of Object.entries(verificacoes)) {
    if (!MODOS_VERIFICACAO.includes(modo)) throw new ErroProducao(`${origem}: modo de verificação "${modo}" desconhecido (use ${MODOS_VERIFICACAO.join(', ')})`)
    if (!ehObjeto(v) || !textoCheio(v.em) || !textoCheio(v.perfil) || !ehObjeto(v.formatos)) {
      throw new ErroProducao(`${origem}: verificação ${modo} malformada (precisa de em, perfil e formatos)`)
    }
    for (const [fmt, f] of Object.entries(v.formatos)) conferirFormato(f, `${origem}: verificação ${modo}, formato ${fmt}`)
  }
}

const mesmaLiberacao = (a, b) => a.modo === b.modo && a.formato === b.formato && a.medicao === b.medicao && a.marca === b.marca
const liberacaoDe = (estado, chave) => (estado.liberacoes ?? []).find((l) => mesmaLiberacao(l, chave))
const liberada = (estado, chave) => Boolean(liberacaoDe(estado, chave))

/**
 * Mensagem de recusa: o que falhou, onde, e os dois caminhos: corrigir e
 * verificar de novo, ou liberar com o ok do usuário.
 * @param {string} id
 * @param {'revisao'|'final'} modo
 * @param {string[]} pendencias
 */
export function mensagemDeRecusa(id, modo, pendencias) {
  return [
    `a verificação ${NOME_DO_MODO[modo]} não libera:`,
    ...pendencias.map((p) => `- ${p}`),
    `Corrija e verifique de novo: ${COMANDO_DO_MODO[modo](id)} (o relatório completo de cada formato diz onde e como resolver).`,
    `Se for alarme falso, mostre ao usuário e, com o ok dele, registre: motion-production liberar ${id} --modo ${modo} --medicao <medição> --nota "<palavras do usuário>" (com --formato <fmt> se o filme tiver mais de um).`,
  ].join('\n')
}

/**
 * Linhas legíveis das verificações (para status e relatório): o estado de cada
 * medição e, nas que o usuário liberou para a marca verificada, a nota dele.
 * @param {{ verificacoes?: Verificacoes, liberacoes?: Liberacao[] }} estado
 * @param {{ detalhes?: boolean }} [opcoes] detalhes: o resumo das medições que pedem ação
 * @returns {string[]}
 */
export function linhasDasVerificacoes(estado, { detalhes = false } = {}) {
  const linhas = []
  for (const modo of MODOS_VERIFICACAO) {
    const v = estado.verificacoes?.[modo]
    if (!v) continue
    linhas.push(`verificação ${modo}:`)
    for (const [fmt, f] of Object.entries(v.formatos)) {
      const liberacaoDaMedicao = (medicao) => liberacaoDe(estado, { modo, formato: fmt, medicao, marca: f.marca })
      const estados = Object.entries(f.medicoes).map(([nome, m]) => `${nome} ${m.estado}${exigeAcao(m.estado) && liberacaoDaMedicao(nome) ? ' (liberado)' : ''}`)
      linhas.push(`  ${fmt} (${f.em ?? v.em}, perfil ${f.perfil ?? v.perfil}): ${estados.join(' · ')} — ${f.arquivo}`)
      for (const nome of BLOQUEANTES) {
        const l = liberacaoDaMedicao(nome)
        if (l) linhas.push(`    ${nome} liberado pelo usuário em ${l.em}: "${l.nota}"`)
      }
      if (!detalhes) continue
      for (const [nome, m] of Object.entries(f.medicoes)) if (m.estado !== 'ok' && m.resumo) linhas.push(`    ${nome}: ${m.resumo}`)
      linhas.push(`    relatório: ${f.relatorio}`)
    }
  }
  return linhas
}
