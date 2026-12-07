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

/** Modo revisão: mede a prévia renderizada de novo pelo próprio motion-check; libera `aprovar animatic`. */
export const MODO_REVISAO = 'revisao'
/** Modo final: mede o arquivo entregue; libera `concluir render`. */
export const MODO_FINAL = 'final'

/**
 * Os modos do motion-check numa tabela: como se chamam nas mensagens, como se
 * rodam, que fase do registro cada um libera, o que muda a marca e o passo
 * seguinte quando nada bloqueia (que depende de a fase já estar registrada).
 * Na revisão, a marca é o sha1 dos fontes do filme (films/<id>/ e
 * assets/<id>/); no final, o sha1 do arquivo entregue.
 * @type {Record<'revisao'|'final', {
 *   rotulo: string, nome: string, fase: string,
 *   comando: (id: string) => string,
 *   mudouDepois: (f: FormatoVerificado) => string,
 *   proximoPasso: (estado: { filme: string, aprovacoes?: Record<string, { em: string }>, marcos?: Record<string, { em: string }> }) => string,
 * }>}
 */
export const MODOS = {
  [MODO_REVISAO]: {
    rotulo: 'revisão',
    nome: 'de revisão',
    fase: 'animatic',
    comando: (id) => `motion-check ${id}`,
    mudouDepois: () => 'os arquivos do filme mudaram depois da verificação',
    proximoPasso: (e) =>
      e.aprovacoes?.animatic
        ? `nenhuma falha bloqueante. O animatic já foi aprovado em ${e.aprovacoes.animatic.em}; não há o que aprovar de novo.`
        : `nenhuma falha bloqueante: mostre a prévia ao usuário e, com o ok dele, motion-production aprovar ${e.filme} animatic --nota "<palavras dele>"`,
  },
  [MODO_FINAL]: {
    rotulo: 'final',
    nome: 'final',
    fase: 'render',
    comando: (id) => `motion-check ${id} --final`,
    mudouDepois: (f) => `o arquivo mudou depois da verificação (${f.arquivo} foi refeito)`,
    proximoPasso: (e) =>
      e.marcos?.render ? `nenhuma falha bloqueante. O render já foi concluído em ${e.marcos.render.em}; não há o que concluir de novo.` : `nenhuma falha bloqueante: motion-production concluir ${e.filme} render`,
  },
}

/** Modos do motion-check, na ordem das mensagens. */
export const MODOS_VERIFICACAO = /** @type {Array<'revisao'|'final'>} */ (Object.keys(MODOS))

/**
 * O modo cuja verificação a fase exige (animatic → revisão, render → final), ou null.
 * @param {string} fase
 * @returns {'revisao'|'final'|null}
 */
export const modoDaFase = (fase) => MODOS_VERIFICACAO.find((m) => MODOS[m].fase === fase) ?? null

/**
 * Medições que bloqueiam o avanço. As demais (slide, movimento) só apontam e
 * nunca bloqueiam. O perfil da peça muda o ESTADO de uma medição (ex.: banner
 * deixa `vazios` em aviso), não esta lista.
 */
export const BLOQUEANTES = ['video', 'vazios', 'final']

/**
 * @typedef {import('./check/resultado.mjs').Estado} Estado
 * @typedef {{ estado: Estado, resumo?: string }} MedicaoGravada
 * @typedef {{ marca: string, arquivo: string, medicoes: Record<string, MedicaoGravada>, relatorio: string }} FormatoMedido o que o CLI passa
 * @typedef {FormatoMedido & { em?: string, perfil?: string }} FormatoVerificado em e perfil: ausentes em registros antigos
 * @typedef {{ em: string, perfil: string, formatos: Record<string, FormatoVerificado> }} Verificacao
 * @typedef {Partial<Record<'revisao'|'final', Verificacao>>} Verificacoes
 * @typedef {{ modo: 'revisao'|'final', formato: string, medicao: string, marca: string, nota: string, em: string }} Liberacao
 * @typedef {{ formato: string, medicao?: string, texto: string }} Bloqueio
 *   medicao: a medição que falhou (dá para liberar); ausente quando falta verificar (de novo)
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
 * `marcasAtuais` tem um item por formato a conferir: a marca atual (sha1) ou null
 * quando o arquivo medido não existe mais.
 * @param {{ verificacoes?: Verificacoes, liberacoes?: Liberacao[] }} estado
 * @param {{ modo: 'revisao'|'final', marcasAtuais: Record<string, string|null> }} opcoes
 * @returns {Bloqueio[]}
 */
export function bloqueiosDeVerificacao(estado, { modo, marcasAtuais }) {
  validarModo(modo)
  const verificacao = estado.verificacoes?.[modo]
  const { nome, mudouDepois } = MODOS[modo]
  return Object.entries(marcasAtuais ?? {}).flatMap(([fmt, atual]) => {
    const f = verificacao?.formatos?.[fmt]
    if (!f) return [{ formato: fmt, texto: `${fmt}: sem verificação ${nome}` }]
    if (atual === null) return [{ formato: fmt, texto: `${fmt}: o arquivo medido (${f.arquivo}) não existe mais` }]
    if (atual !== f.marca) return [{ formato: fmt, texto: `${fmt}: ${mudouDepois(f)}; verifique de novo` }]
    return BLOQUEANTES.flatMap((medicao) => {
      const m = medicaoGravada(f, medicao)
      if (!exigeAcao(m.estado) || liberada(estado, { modo, formato: fmt, medicao, marca: f.marca })) return []
      return [{ formato: fmt, medicao, texto: `${fmt}: ${medicao} ${m.estado}${m.resumo ? `: ${m.resumo}` : ''}` }]
    })
  })
}

/**
 * As pendências de um modo em texto (uma por bloqueio). Sem nenhum formato
 * para conferir, também pende: não há o que dê o ok.
 * @param {{ verificacoes?: Verificacoes, liberacoes?: Liberacao[] }} estado
 * @param {{ modo: 'revisao'|'final', marcasAtuais: Record<string, string|null> }} opcoes
 * @returns {string[]}
 */
export function pendenciasDeVerificacao(estado, { modo, marcasAtuais }) {
  validarModo(modo)
  if (!Object.keys(marcasAtuais ?? {}).length) return [`sem verificação ${MODOS[modo].nome}: nenhum formato do filme para conferir`]
  return bloqueiosDeVerificacao(estado, { modo, marcasAtuais }).map((b) => b.texto)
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
  if (!verificacao) throw new ErroProducao(`não há verificação ${MODOS[modo].nome} registrada para liberar. Rode antes: ${MODOS[modo].comando(estado.filme)}`)
  const verificados = Object.keys(verificacao.formatos)
  const formatos = formatosDaLiberacao(estado, modo, formatosDoFilme)
  if (!formato && formatos.length > 1) throw new ErroProducao(`o filme tem mais de um formato (${formatos.join(', ')}): passe --formato <fmt>`)
  const fmt = formato ?? verificados[0]
  const f = verificacao.formatos[fmt]
  if (!f) throw new ErroProducao(`${fmt}: sem verificação ${MODOS[modo].nome} para liberar (verificados: ${verificados.join(', ')})`)
  const m = medicaoGravada(f, medicao)
  if (!exigeAcao(m.estado)) throw new ErroProducao(`${fmt}: ${medicao} está ${m.estado} na verificação ${MODOS[modo].nome}; não há o que liberar`)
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
 * Formatos que contam para o `liberar`: os da timeline mais os já verificados.
 * Com mais de um, a liberação precisa de --formato.
 * @param {{ verificacoes?: Verificacoes }} estado
 * @param {'revisao'|'final'} modo
 * @param {string[]} [formatosDoFilme]
 * @returns {string[]}
 */
export const formatosDaLiberacao = (estado, modo, formatosDoFilme = []) => [...new Set([...formatosDoFilme, ...Object.keys(estado.verificacoes?.[modo]?.formatos ?? {})])]

/**
 * Mensagem de recusa: o que falhou, onde, e os dois caminhos: corrigir e
 * verificar de novo, ou liberar com o ok do usuário. O comando de liberar só
 * traz --formato quando o filme tem mais de um.
 * @param {string} id
 * @param {'revisao'|'final'} modo
 * @param {string[]} pendencias
 * @param {{ formatos?: string[] }} [opcoes] formatos: os de formatosDaLiberacao
 */
export function mensagemDeRecusa(id, modo, pendencias, { formatos = [] } = {}) {
  const formato = formatos.length > 1 ? '<fmt>' : undefined
  return [
    `a verificação ${MODOS[modo].nome} não libera:`,
    ...pendencias.map((p) => `- ${p}`),
    `Corrija e verifique de novo: ${MODOS[modo].comando(id)} (o relatório completo de cada formato diz onde e como resolver).`,
    `${SE_ALARME_FALSO} registre: ${comandoDeLiberar(id, modo, { formato, medicao: '<medição>' })}`,
  ].join('\n')
}

const SE_ALARME_FALSO = 'Se for alarme falso, mostre ao usuário e, com o ok dele,'

/** O comando que registra a liberação de uma medição. */
const comandoDeLiberar = (id, modo, { formato, medicao }) =>
  `motion-production liberar ${id} --modo ${modo}${formato ? ` --formato ${formato}` : ''} --medicao ${medicao} --nota "<palavras do usuário>"`

/**
 * As linhas que dizem como liberar cada medição que bloqueia (o resumo do
 * motion-check). Bloqueios sem medição (falta verificar) não se liberam. O
 * comando só traz --formato quando o filme tem mais de um.
 * @param {string} id
 * @param {'revisao'|'final'} modo
 * @param {Bloqueio[]} bloqueios
 * @param {{ formatos?: string[] }} [opcoes] formatos: os de formatosDaLiberacao
 * @returns {string[]}
 */
export function linhasDeLiberacao(id, modo, bloqueios, { formatos = [] } = {}) {
  const liberaveis = bloqueios.filter((b) => b.medicao)
  if (!liberaveis.length) return []
  const comFormato = formatos.length > 1
  return [`${SE_ALARME_FALSO} libere cada uma:`, ...liberaveis.map((b) => `  ${comandoDeLiberar(id, modo, { medicao: b.medicao, formato: comFormato ? b.formato : undefined })}`)]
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
