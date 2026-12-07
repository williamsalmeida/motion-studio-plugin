// Medição "movimento" (indicativa): aponta saltos, paradas secas, arrancadas
// do repouso, movimento em degraus e trechos parados, para o agente conferir
// nos quadros. Nunca bloqueia: mudança de pixel localiza candidatos, não mede
// velocidade percebida nem intenção de desenho.
//
// Porta do `measureMotion` do cinetic (MIT, © 2026 Leonxlnx; ver LICENSES.md),
// reescrita e alterada: nomes e saída em pt-BR, só os padrões pedidos (saíram
// as caudas e as manchas pretas), quadros normalizados a 30 fps.
//
// Unidade de tudo: diferença absoluta média de luma (0–255) por célula de uma
// grade 8×8, entre um quadro e o anterior. Funções puras: os testes passam
// quadros sintéticos; a decodificação fica em movimento-ffmpeg.mjs.
import { ACHADOS_NO_RESUMO } from './auxiliares.mjs'
import { naBatida } from './relogio.mjs'
import { resultado, trecho } from './resultado.mjs'

/** Lado da grade de células (8×8 = 64). */
export const GRADE = 8
const CELULAS = GRADE * GRADE
/** Trecho parado: mais que isto de quadros seguidos sem célula em movimento. */
export const PARADO_MIN_QUADROS = 8
/** Os últimos segundos ficam fora dos trechos parados (o fim parado é da medição `final`). */
export const FINAL_EXCLUIDO_S = 1.5

/**
 * @typedef {{ quadro: number, t: number, media: number|null, celulas: number[]|null }} QuadroDeMovimento
 *   media e celulas: null no primeiro quadro (não há anterior)
 * @typedef {{ fps: number, duracao: number, quadros: QuadroDeMovimento[] }} DadosDeMovimento
 * @typedef {{ posicao: string, fatia: number, caixa: [number, number, number, number] }} Lugar
 * @typedef {{ de: number, ate: number, inicio: number, fim: number } & Record<string, unknown>} Evento
 *   de/ate: quadros (inclusive); inicio/fim: segundos do primeiro e do último quadro
 */

/**
 * Mede a mudança entre dois quadros de luma `largura`×`altura` (um byte por
 * pixel): a diferença absoluta média no quadro todo e em cada célula da grade.
 * @param {number} largura
 * @param {number} altura
 * @returns {(anterior: Uint8Array, atual: Uint8Array) => { media: number, celulas: number[] }}
 */
export function medidorDeMudanca(largura, altura) {
  const tam = largura * altura
  const celulaDoPixel = new Uint8Array(tam)
  const pixelsDaCelula = new Uint32Array(CELULAS)
  for (let y = 0; y < altura; y++) {
    for (let x = 0; x < largura; x++) {
      const c = Math.floor((y * GRADE) / altura) * GRADE + Math.floor((x * GRADE) / largura)
      celulaDoPixel[y * largura + x] = c
      pixelsDaCelula[c]++
    }
  }
  return (anterior, atual) => {
    const soma = new Float64Array(CELULAS)
    let total = 0
    for (let i = 0; i < tam; i++) {
      const d = Math.abs(atual[i] - anterior[i])
      total += d
      soma[celulaDoPixel[i]] += d
    }
    return { media: total / tam, celulas: Array.from(soma, (v, c) => v / pixelsDaCelula[c]) }
  }
}

/**
 * Os quadros de movimento de um vídeo, um a um: a função devolvida recebe a
 * luma do próximo quadro (`largura`×`altura`) e devolve o quadro de movimento,
 * com a mudança em relação ao anterior (null no primeiro). Guarda só a luma
 * anterior: a decodificação não precisa manter o vídeo.
 * @param {number} largura
 * @param {number} altura
 * @param {number} fps
 * @returns {(luma: Uint8Array) => QuadroDeMovimento}
 */
export function sequenciaDeMovimento(largura, altura, fps) {
  const mudanca = medidorDeMudanca(largura, altura)
  let anterior = null
  let i = 0
  return (luma) => {
    const m = anterior ? mudanca(anterior, luma) : null
    const quadro = { quadro: i, t: i / fps, media: m?.media ?? null, celulas: m?.celulas ?? null }
    anterior = Uint8Array.from(luma)
    i++
    return quadro
  }
}

/** Quantil com interpolação linear (null num array vazio). */
export function quantil(valores, p) {
  if (!valores.length) return null
  const o = [...valores].sort((x, y) => x - y)
  const pos = (o.length - 1) * p
  const i = Math.floor(pos)
  return o[i] + (o[Math.ceil(pos)] - o[i]) * (pos - i)
}

/** Componentes 4-conexos das células marcadas. */
function grupos(mascara, largura = GRADE) {
  const visto = new Set()
  const saida = []
  for (let k = 0; k < mascara.length; k++) {
    if (!mascara[k] || visto.has(k)) continue
    const grupo = []
    const pilha = [k]
    visto.add(k)
    while (pilha.length) {
      const p = pilha.pop()
      grupo.push(p)
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = (p % largura) + dx
        const y = Math.floor(p / largura) + dy
        const q = y * largura + x
        if (x >= 0 && x < largura && y >= 0 && q < mascara.length && mascara[q] && !visto.has(q)) {
          visto.add(q)
          pilha.push(q)
        }
      }
    }
    saida.push(grupo)
  }
  return saida
}

const COLUNAS = ['esquerda', 'centro', 'direita']
const LINHAS = ['em cima', 'no meio', 'embaixo']

/** Onde fica um grupo de células: terço do centro do retângulo envolvente, fatia do quadro e caixa em frações. */
function lugar(grupo, largura = GRADE) {
  const xs = grupo.map((k) => k % largura)
  const ys = grupo.map((k) => Math.floor(k / largura))
  const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)]
  const terco = (a, b) => Math.min(2, Math.floor(((a + b + 1) / (2 * largura)) * 3))
  return {
    posicao: `${COLUNAS[terco(x0, x1)]}, ${LINHAS[terco(y0, y1)]}`,
    fatia: grupo.length / (largura * largura),
    caixa: [x0 / largura, y0 / largura, (x1 + 1) / largura, (y1 + 1) / largura],
  }
}

const evento = (q, a, b, extra = {}) => ({ de: q[a].quadro, ate: q[b].quadro, inicio: q[a].t, fim: q[b].t, ...extra })
const maximo = (lista) => Math.max(...lista)
const seCruzam = (c, d) => c[0] <= d[2] && c[2] >= d[0] && c[1] <= d[3] && c[3] >= d[1]

/**
 * O que todas as buscas de padrão usam: os quadros, o limiar de "célula em
 * movimento" e onde há corte (perto de um corte, nada se aponta).
 * @typedef {{
 *   q: QuadroDeMovimento[], n: number, ruido: number, limiar: number,
 *   ehCorte: Set<number>, cortes: Evento[], pertoDeCorte: (i: number) => boolean, cel: (i: number, k: number) => number,
 * }} Contexto
 */

/**
 * Cortes: os detectados (troca larga e súbita) e os declarados, com folga de
 * 2 quadros para o arredondamento da batida. Perto de um declarado, todo
 * quadro com mudança vira corte (como no original), mas a lista traz um corte
 * só por declarado.
 * @param {QuadroDeMovimento[]} q
 * @param {number[]} declarados
 * @param {number} limiar
 * @returns {{ ehCorte: Set<number>, cortes: Evento[] }}
 */
function acharCortes(q, declarados, limiar) {
  const n = q.length
  const pertoDeDeclarado = (quadro) => declarados.some((v) => Math.abs(quadro - v) <= 2)
  const detectado = (i) => {
    const ini = Math.max(1, i - 3)
    const contexto = q.slice(ini, Math.min(n, i + 4)).filter((_, k) => ini + k !== i).map((x) => x.media)
    const largo = q[i].celulas.filter((v) => v > 12).length >= 45
    return largo && q[i].media > 16 && q[i].media > 2.5 * (quantil(contexto, 0.5) || 0.1)
  }
  const indices = Array.from({ length: Math.max(0, n - 1) }, (_, k) => k + 1)
  const detectados = indices.filter(detectado)
  const indicesDeclarados = declarados.map((v) => q.findIndex((x) => x.quadro === v)).filter((i) => i >= 0)
  const comMudancaPertoDeDeclarado = indices.filter((i) => pertoDeDeclarado(q[i].quadro) && q[i].media > Math.max(1, limiar * 2))
  const ehCorte = new Set([...detectados, ...comMudancaPertoDeDeclarado, ...indicesDeclarados])
  const cortes = [
    ...detectados.map((i) => evento(q, i, i, { declarado: pertoDeDeclarado(q[i].quadro) })),
    ...indicesDeclarados.filter((i) => !detectados.some((d) => Math.abs(q[d].quadro - q[i].quadro) <= 2)).map((i) => evento(q, i, i, { declarado: true })),
  ].sort((a, b) => a.de - b.de)
  return { ehCorte, cortes }
}

/**
 * @param {DadosDeMovimento} dados
 * @param {number[]} declarados
 * @returns {Contexto}
 */
function contextoDaAnalise(dados, declarados) {
  const q = dados.quadros
  // Ruído e limiar de "célula em movimento".
  const ruido = quantil(q.flatMap((x) => x.celulas ?? []), 0.2) || 0
  const limiar = Math.max(0.35, Math.min(3, ruido * 4 + 0.2))
  const { ehCorte, cortes } = acharCortes(q, declarados, limiar)
  const pertoDeCorte = (i) => [...ehCorte].some((v) => Math.abs(v - i) <= 2)
  return { q, n: q.length, ruido, limiar, ehCorte, cortes, pertoDeCorte, cel: (i, k) => q[i].celulas[k] }
}

/** Média de um grupo de células com as vizinhas (halo 8-conexo), quadro a quadro. */
function mediaComHalo(ctx, grupo) {
  const halo = Array.from({ length: CELULAS }, (_, k) => k).filter((k) => grupo.some((g) => Math.abs((g % GRADE) - (k % GRADE)) <= 1 && Math.abs(Math.floor(g / GRADE) - Math.floor(k / GRADE)) <= 1))
  return (i) => halo.reduce((s, k) => s + ctx.cel(i, k), 0) / halo.length
}

/**
 * Junta as células marcadas em grupos (≥ 2 células) e os soma à lista: um
 * evento vizinho no mesmo lugar é estendido, senão entra um novo. Devolve a
 * lista nova.
 * @param {Contexto} ctx
 * @param {Evento[]} lista
 * @param {boolean[]} mascara células marcadas
 * @param {number} a primeiro quadro do padrão
 * @param {number} b último quadro do padrão
 * @param {{ extra?: Record<string, unknown>, confirma?: (valor: (i: number) => number, a: number) => boolean, qualquerSobreposicao?: boolean }} [opcoes]
 *   confirma: o padrão vale também no entorno (média com o halo)?;
 *   qualquerSobreposicao: estende qualquer evento que se sobreponha no tempo (degraus)
 * @returns {Evento[]}
 */
function somarGrupos(ctx, lista, mascara, a, b, { extra = {}, confirma = () => true, qualquerSobreposicao = false } = {}) {
  const { q } = ctx
  return grupos(mascara)
    .filter((grupo) => grupo.length >= 2 && confirma(mediaComHalo(ctx, grupo), a))
    .reduce((eventos, grupo) => {
      const l = lugar(grupo)
      const idx = eventos.findIndex((e) => (qualquerSobreposicao || q[a].quadro <= e.de + 2) && q[a].quadro <= e.ate + 2 && q[a].quadro >= e.de && seCruzam(l.caixa, e.caixa))
      if (idx < 0) return [...eventos, evento(q, a, b, { ...l, membros: grupo, ...extra })]
      const e = eventos[idx]
      const membros = [...new Set([...e.membros, ...grupo])]
      const fimNovo = q[b].quadro > e.ate ? { ate: q[b].quadro, fim: q[b].t } : {}
      return eventos.map((x, k) => (k === idx ? { ...e, ...fimNovo, membros, ...lugar(membros) } : x))
    }, lista)
}

/** Quadros onde se procura um padrão: com 4 quadros antes e 3 depois, longe de corte. */
const quadrosDeBusca = (ctx) => Array.from({ length: Math.max(0, ctx.n - 7) }, (_, k) => k + 4).filter((i) => !ctx.pertoDeCorte(i))

/** Saltos: uma mudança de 1 a 3 quadros que aparece e some (3 quadros: clarão em par). */
function acharSaltos(ctx) {
  const { q, n, limiar, cel } = ctx
  return quadrosDeBusca(ctx).reduce((saltos, i) => {
    return [1, 2, 3].reduce((lista, len) => {
      const fim = i + len - 1
      if (fim + 3 >= n || ctx.pertoDeCorte(fim)) return lista
      const mascara = Array.from({ length: CELULAS }, (_, k) => {
        const antes = maximo(q.slice(i - 3, i).map((x) => x.celulas[k]))
        const depois = maximo(q.slice(fim + 1, fim + 4).map((x) => x.celulas[k]))
        const pico = maximo(q.slice(i, fim + 1).map((x) => x.celulas[k]))
        return pico > Math.max(3, limiar * 5, antes * 5, depois * 5) && cel(i, k) > pico * 0.35 && cel(fim, k) > pico * 0.35 && (len < 3 || cel(i + 1, k) < pico * 0.25)
      })
      const padrao = len === 3 ? 'clarão de dois quadros (picos em par)' : `salto de ${len} quadro${len > 1 ? 's' : ''}`
      return somarGrupos(ctx, lista, mascara, i, fim, { extra: { padrao } })
    }, saltos)
  }, [])
}

/** Paradas secas: as células vinham se movendo forte até o quadro anterior e param por 3 quadros. */
function acharParadasSecas(ctx) {
  const { q, limiar } = ctx
  // No entorno também: a média com o halo cai a um quarto do que era.
  const confirma = (valor, a) => Math.max(valor(a), valor(a + 1), valor(a + 2)) <= valor(a - 1) * 0.25
  return quadrosDeBusca(ctx)
    .filter((i) => i >= 5)
    .reduce((lista, i) => {
      const mascara = Array.from({ length: CELULAS }, (_, k) => {
        const antes = q.slice(i - 4, i).map((x) => x.celulas[k])
        return antes.every((v) => v > limiar) && antes.at(-1) > Math.max(limiar * 3, maximo(antes) * 0.6) && q.slice(i, i + 3).every((x) => x.celulas[k] <= limiar)
      })
      return somarGrupos(ctx, lista, mascara, i, i, { confirma })
    }, [])
}

/** Arrancadas do repouso: 6 quadros parados e o pico de velocidade logo no primeiro quadro do movimento. */
function acharArrancadas(ctx) {
  const { q, n, limiar, cel } = ctx
  // No entorno também: parado antes e o pico no primeiro quadro.
  const confirma = (valor, a) => !(maximo([1, 2, 3, 4, 5, 6].map((j) => valor(a - j))) > valor(a) * 0.2 || valor(a) < maximo([1, 2, 3, 4, 5].map((j) => valor(a + j))) * 0.95)
  return quadrosDeBusca(ctx)
    .filter((i) => i >= 7 && i + 5 < n)
    .reduce((lista, i) => {
      const mascara = Array.from(
        { length: CELULAS },
        (_, k) => q.slice(i - 6, i).every((x) => x.celulas[k] <= limiar) && cel(i, k) > Math.max(2, limiar * 4) && cel(i, k) >= maximo(q.slice(i + 1, i + 6).map((x) => x.celulas[k])) * 0.95,
      )
      return somarGrupos(ctx, lista, mascara, i, i, { confirma })
    }, [])
}

const TODAS_AS_CELULAS = Array.from({ length: CELULAS }, (_, k) => k)
/** Regiões dos degraus: o quadro todo e os 4 quadrantes, que dão menos artefato de borda da grade que células soltas. */
const REGIOES_DOS_DEGRAUS = [
  TODAS_AS_CELULAS,
  ...[0, 1, 2, 3].map((r) => TODAS_AS_CELULAS.filter((k) => (k % GRADE >= GRADE / 2 ? 1 : 0) + (k >= CELULAS / 2 ? 2 : 0) === r)),
]

/**
 * Degraus: numa janela de 10 quadros, a mudança de uma região liga e desliga a
 * cada quadro (anda, para, anda). A janela se estende enquanto o padrão segue.
 */
function acharDegraus(ctx) {
  const { q, n, limiar, ehCorte, pertoDeCorte } = ctx
  let degraus = []
  for (const regiao of REGIOES_DOS_DEGRAUS) {
    const valores = q.map((x, i) => (x.celulas && !ehCorte.has(i) ? regiao.reduce((s, k) => s + x.celulas[k], 0) / regiao.length : 0))
    const mascara = TODAS_AS_CELULAS.map((k) => regiao.includes(k))
    for (let i = 1; i + 9 < n; i++) {
      const v = valores.slice(i, i + 10)
      const alto = quantil(v, 0.8)
      const baixo = quantil(v, 0.2)
      if (alto < 0.12 || alto > 12 || baixo > alto * 0.3 || v.some((_, j) => pertoDeCorte(i + j))) continue
      const ligado = v.map((x) => x > alto * 0.5)
      if (ligado.slice(1).filter((x, j) => x !== ligado[j]).length < 8) continue
      let j = i + 9
      while (j + 1 < n && !pertoDeCorte(j + 1) && (valores[j + 1] > alto * 0.5) !== (valores[j] > alto * 0.5)) j++
      const padrao = baixo <= limiar ? 'alterna movimento e repouso' : 'alterna rápido e devagar (quantizado)'
      degraus = somarGrupos(ctx, degraus, mascara, i, j, { extra: { padrao }, qualquerSobreposicao: true })
      i = j
    }
  }
  return degraus
}

/**
 * Trechos parados: mais de PARADO_MIN_QUADROS quadros seguidos sem célula em
 * movimento. O FINAL_EXCLUIDO_S final fica à parte: o fim parado é da medição `final`.
 * @param {Contexto} ctx
 * @param {number} duracao
 */
function acharParados(ctx, duracao) {
  const { q, n, limiar } = ctx
  const ativo = q.map((x) => (x.celulas ? x.celulas.some((v) => v > limiar) : null))
  const elegivel = q.map((x) => x.media !== null && x.t < duracao - FINAL_EXCLUIDO_S)
  const trechos = []
  const excluidos = []
  for (let i = 1; i < n; i++) {
    if (ativo[i]) continue
    const a = i
    while (i + 1 < n && !ativo[i + 1] && elegivel[i + 1] === elegivel[a]) i++
    if (i - a + 1 > PARADO_MIN_QUADROS) (elegivel[a] ? trechos : excluidos).push(evento(q, a, i, { quadros: i - a + 1 }))
  }
  const medidos = elegivel.filter(Boolean).length
  const quadrosParados = elegivel.filter((v, i) => v && !ativo[i]).length
  return {
    trechos,
    maisLongo: trechos.reduce((m, t) => (!m || t.quadros > m.quadros ? t : m), null),
    quadrosParados,
    quadrosMedidos: medidos,
    fracao: medidos ? quadrosParados / medidos : 0,
    finalExcluidoS: FINAL_EXCLUIDO_S,
    excluidos,
  }
}

/**
 * Analisa o movimento de um filme.
 * @param {DadosDeMovimento} dados
 * @param {number[]} [declarados] quadros dos cortes declarados na timeline (EV.cuts convertidos)
 */
export function analisarMovimento(dados, declarados = []) {
  const ctx = contextoDaAnalise(dados, declarados)
  return {
    limiares: { ruido: ctx.ruido, celulaEmMovimento: ctx.limiar },
    cortes: ctx.cortes,
    saltos: acharSaltos(ctx),
    paradasSecas: acharParadasSecas(ctx),
    arrancadas: acharArrancadas(ctx),
    degraus: acharDegraus(ctx),
    parados: acharParados(ctx, dados.duracao),
  }
}

const TIPOS = [
  { lista: 'saltos', tipo: 'salto', nome: ['salto', 'saltos'] },
  { lista: 'paradasSecas', tipo: 'parada-seca', nome: ['parada seca', 'paradas secas'] },
  { lista: 'arrancadas', tipo: 'arrancada', nome: ['arrancada do repouso', 'arrancadas do repouso'] },
  { lista: 'degraus', tipo: 'degrau', nome: ['movimento em degraus', 'movimentos em degraus'] },
  { lista: 'parados', tipo: 'parado', nome: ['trecho parado', 'trechos parados'] },
]
const NOME_DO_TIPO = Object.fromEntries(TIPOS.map((t) => [t.tipo, t.nome[0]]))

/**
 * @typedef {{
 *   tipo: 'salto'|'parada-seca'|'arrancada'|'degrau'|'parado',
 *   quadros: [number, number],
 *   segundos: [number, number],
 *   batidas: [number, number] | null,
 *   posicao: string | null,
 *   padrao?: string,
 *   corteMaisProximo: { quadro: number, segundos: number, batida: number|null, declarado: boolean, distancia: number } | null,
 * }} AchadoDeMovimento
 *   segundos: do início do primeiro quadro ao fim do último
 */

const batidaEm = (relogio, t) => (relogio ? relogio.batida(t) : null)

/**
 * A medição "movimento" de um vídeo: `aviso` com os achados, ou `ok`. Nunca `falha`.
 * @param {{ dados: DadosDeMovimento, declarados?: number[], relogio?: import('./relogio.mjs').Relogio|null }} entrada
 *   declarados: quadros dos cortes da timeline; relogio: para dar os instantes em batidas
 * @returns {import('./resultado.mjs').Resultado}
 */
export function medirMovimento({ dados, declarados = [], relogio = null }) {
  const a = analisarMovimento(dados, declarados)
  const passo = 1 / dados.fps
  const cortes = a.cortes.map((c) => ({ quadro: c.de, segundos: c.inicio, batida: batidaEm(relogio, c.inicio), declarado: c.declarado }))
  const corteMaisProximo = (de, ate) =>
    cortes.reduce((melhor, c) => {
      const distancia = c.quadro < de ? de - c.quadro : c.quadro > ate ? c.quadro - ate : 0
      return !melhor || distancia < melhor.distancia ? { ...c, distancia } : melhor
    }, null)

  /** @type {AchadoDeMovimento[]} */
  const achados = TIPOS.flatMap(({ lista, tipo }) =>
    (lista === 'parados' ? a.parados.trechos : a[lista]).map((e) => {
      const segundos = [e.inicio, e.fim + passo]
      return {
        tipo,
        quadros: [e.de, e.ate],
        segundos,
        batidas: relogio ? segundos.map((t) => relogio.batida(t)) : null,
        posicao: e.posicao ?? null,
        ...(e.padrao ? { padrao: e.padrao } : {}),
        corteMaisProximo: corteMaisProximo(e.de, e.ate),
      }
    }),
  ).sort((x, y) => x.quadros[0] - y.quadros[0])

  const numeros = {
    achados,
    cortes,
    limiares: { ...a.limiares, unidade: 'diferença média de luma por célula 8×8, 0–255' },
    parado: { fracao: a.parados.fracao, quadrosParados: a.parados.quadrosParados, quadrosMedidos: a.parados.quadrosMedidos, finalExcluidoS: a.parados.finalExcluidoS },
  }
  if (!achados.length) return resultado('ok', `nenhum salto, parada seca, arrancada, degrau ou trecho parado acima de ${PARADO_MIN_QUADROS} quadros`, { numeros })

  const contagem = TIPOS.map(({ tipo, nome }) => {
    const k = achados.filter((x) => x.tipo === tipo).length
    return k ? `${k} ${nome[k > 1 ? 1 : 0]}` : null
  }).filter(Boolean)
  const local = (x) => `${NOME_DO_TIPO[x.tipo]} ${trecho({ de: x.segundos[0], ate: x.segundos[1] })}${naBatida(x.segundos[0], relogio)}${x.posicao ? ` ${x.posicao}` : ''}`
  // No terminal, os padrões de movimento antes dos trechos parados (que são mais comuns).
  const ordem = (x) => TIPOS.findIndex((t) => t.tipo === x.tipo)
  const destaques = [...achados].sort((x, y) => ordem(x) - ordem(y) || x.quadros[0] - y.quadros[0])
  const mais = achados.length > ACHADOS_NO_RESUMO ? `; mais ${achados.length - ACHADOS_NO_RESUMO} no relatório` : ''
  return resultado('aviso', `${achados.length} achado(s) para conferir: ${contagem.join(', ')}. ${destaques.slice(0, ACHADOS_NO_RESUMO).map(local).join('; ')}${mais}`, {
    onde: achados.map((x) => ({ de: x.segundos[0], ate: x.segundos[1] })),
    comoResolver:
      'só aponta, não bloqueia. Confira os quadros desses instantes: salto e arrancada costumam ser keyframe sem easing ou elemento que entra sem transição; ' +
      'parada seca, easing que termina sem desacelerar; degrau, animação amarrada a passos inteiros; trecho parado, um momento sem nada se mexendo. ' +
      'Achado que é intencional (um corte não declarado em EV.cuts, um tique de relógio) pode ficar.',
    numeros,
  })
}
