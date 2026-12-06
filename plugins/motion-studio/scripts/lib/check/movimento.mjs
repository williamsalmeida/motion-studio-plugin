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
import { num, resultado, trecho } from './resultado.mjs'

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

/** Um quadro de movimento a partir do índice, da taxa e da mudança medida (null no primeiro). */
export const quadroDeMovimento = (i, fps, mudanca) => ({ quadro: i, t: i / fps, media: mudanca?.media ?? null, celulas: mudanca?.celulas ?? null })

/**
 * Os dados de movimento de uma sequência de quadros de luma (para testes e vídeos curtos;
 * a decodificação faz o mesmo quadro a quadro, sem guardar a luma).
 * @param {Uint8Array[]} lumas
 * @param {number} largura
 * @param {number} altura
 * @param {number} fps
 * @returns {DadosDeMovimento}
 */
export function dadosDeMovimento(lumas, largura, altura, fps) {
  const mudanca = medidorDeMudanca(largura, altura)
  const quadros = lumas.map((l, i) => quadroDeMovimento(i, fps, i ? mudanca(lumas[i - 1], l) : null))
  return { fps, duracao: lumas.length / fps, quadros }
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
 * Analisa o movimento de um filme.
 * @param {DadosDeMovimento} dados
 * @param {number[]} [declarados] quadros dos cortes declarados na timeline (EV.cuts convertidos)
 */
export function analisarMovimento(dados, declarados = []) {
  const q = dados.quadros
  const n = q.length
  const cel = (i, k) => q[i].celulas[k]

  // Ruído e limiar de "célula em movimento".
  const ruido = quantil(q.flatMap((x) => x.celulas ?? []), 0.2) || 0
  const limiar = Math.max(0.35, Math.min(3, ruido * 4 + 0.2))

  // Cortes: os detectados (troca larga e súbita) e os declarados, com folga de
  // 2 quadros para o arredondamento da batida. Perto de um declarado, todo
  // quadro com mudança vira corte (como no original), mas a lista traz um
  // corte só por declarado.
  const pertoDeDeclarado = (quadro) => declarados.some((v) => Math.abs(quadro - v) <= 2)
  const ehCorte = new Set()
  const detectados = []
  for (let i = 1; i < n; i++) {
    const ini = Math.max(1, i - 3)
    const contexto = q.slice(ini, Math.min(n, i + 4)).filter((_, k) => ini + k !== i).map((x) => x.media)
    const largo = q[i].celulas.filter((v) => v > 12).length >= 45
    const detectado = largo && q[i].media > 16 && q[i].media > 2.5 * (quantil(contexto, 0.5) || 0.1)
    if (detectado) detectados.push(i)
    if (detectado || (pertoDeDeclarado(q[i].quadro) && q[i].media > Math.max(1, limiar * 2))) ehCorte.add(i)
  }
  const indicesDeclarados = declarados.map((v) => q.findIndex((x) => x.quadro === v)).filter((i) => i >= 0)
  for (const i of indicesDeclarados) ehCorte.add(i)
  const cortes = [
    ...detectados.map((i) => evento(q, i, i, { declarado: pertoDeDeclarado(q[i].quadro) })),
    ...indicesDeclarados.filter((i) => !detectados.some((d) => Math.abs(q[d].quadro - q[i].quadro) <= 2)).map((i) => evento(q, i, i, { declarado: true })),
  ].sort((a, b) => a.de - b.de)
  const pertoDeCorte = (i) => [...ehCorte].some((v) => Math.abs(v - i) <= 2)

  const saltos = []
  const paradasSecas = []
  const arrancadas = []
  const degraus = []

  /** Junta as células marcadas em grupos (≥ 2 células) e soma à lista, estendendo um evento vizinho do mesmo lugar. */
  const somarGrupos = (lista, mascara, a, b, extra = {}) => {
    for (const grupo of grupos(mascara)) {
      if (grupo.length < 2) continue
      const l = lugar(grupo)
      // Média do grupo com as vizinhas (halo 8-conexo): confirma o padrão no entorno, não só nas células.
      const halo = Array.from({ length: CELULAS }, (_, k) => k).filter((k) => grupo.some((g) => Math.abs((g % GRADE) - (k % GRADE)) <= 1 && Math.abs(Math.floor(g / GRADE) - Math.floor(k / GRADE)) <= 1))
      const valor = (i) => halo.reduce((s, k) => s + cel(i, k), 0) / halo.length
      if (lista === paradasSecas && Math.max(valor(a), valor(a + 1), valor(a + 2)) > valor(a - 1) * 0.25) continue
      if (lista === arrancadas && (maximo([1, 2, 3, 4, 5, 6].map((j) => valor(a - j))) > valor(a) * 0.2 || valor(a) < maximo([1, 2, 3, 4, 5].map((j) => valor(a + j))) * 0.95)) continue
      // Um evento vizinho no mesmo lugar é estendido (num degrau, qualquer sobreposição no tempo).
      const idx = lista.findIndex((e) => (lista === degraus || q[a].quadro <= e.de + 2) && q[a].quadro <= e.ate + 2 && q[a].quadro >= e.de && seCruzam(l.caixa, e.caixa))
      if (idx < 0) {
        lista.push(evento(q, a, b, { ...l, membros: grupo, ...extra }))
        continue
      }
      const e = lista[idx]
      const membros = [...new Set([...e.membros, ...grupo])]
      const fimNovo = q[b].quadro > e.ate ? { ate: q[b].quadro, fim: q[b].t } : {}
      lista[idx] = { ...e, ...fimNovo, membros, ...lugar(membros) }
    }
  }

  for (let i = 4; i < n - 3; i++) {
    if (pertoDeCorte(i)) continue
    // Salto: uma mudança de 1 a 3 quadros que aparece e some.
    for (let len = 1; len <= 3; len++) {
      const fim = i + len - 1
      if (fim + 3 >= n || pertoDeCorte(fim)) continue
      const mascara = Array.from({ length: CELULAS }, (_, k) => {
        const antes = maximo(q.slice(i - 3, i).map((x) => x.celulas[k]))
        const depois = maximo(q.slice(fim + 1, fim + 4).map((x) => x.celulas[k]))
        const pico = maximo(q.slice(i, fim + 1).map((x) => x.celulas[k]))
        return pico > Math.max(3, limiar * 5, antes * 5, depois * 5) && cel(i, k) > pico * 0.35 && cel(fim, k) > pico * 0.35 && (len < 3 || cel(i + 1, k) < pico * 0.25)
      })
      somarGrupos(saltos, mascara, i, fim, { padrao: len === 3 ? 'clarão de dois quadros (picos em par)' : `salto de ${len} quadro${len > 1 ? 's' : ''}` })
    }
    // Parada seca: as células vinham se movendo forte até o quadro anterior e param por 3 quadros.
    if (i >= 5) {
      const mascara = Array.from({ length: CELULAS }, (_, k) => {
        const antes = q.slice(i - 4, i).map((x) => x.celulas[k])
        return antes.every((v) => v > limiar) && antes.at(-1) > Math.max(limiar * 3, maximo(antes) * 0.6) && q.slice(i, i + 3).every((x) => x.celulas[k] <= limiar)
      })
      somarGrupos(paradasSecas, mascara, i, i)
    }
    // Arrancada do repouso: 6 quadros parados e o pico de velocidade logo no primeiro quadro do movimento.
    if (i >= 7 && i + 5 < n) {
      const mascara = Array.from(
        { length: CELULAS },
        (_, k) => q.slice(i - 6, i).every((x) => x.celulas[k] <= limiar) && cel(i, k) > Math.max(2, limiar * 4) && cel(i, k) >= maximo(q.slice(i + 1, i + 6).map((x) => x.celulas[k])) * 0.95,
      )
      somarGrupos(arrancadas, mascara, i, i)
    }
  }

  // Degraus: numa janela de 10 quadros, a mudança de uma região liga e desliga a
  // cada quadro (anda, para, anda). Regiões: o quadro todo e os 4 quadrantes,
  // que dão menos artefato de borda da grade que células soltas.
  const todas = Array.from({ length: CELULAS }, (_, k) => k)
  const metade = GRADE / 2
  const regioes = [todas, ...[0, 1, 2, 3].map((r) => todas.filter((k) => (k % GRADE >= metade ? 1 : 0) + (k >= CELULAS / 2 ? 2 : 0) === r))]
  for (const regiao of regioes) {
    const valores = q.map((x, i) => (x.celulas && !ehCorte.has(i) ? regiao.reduce((s, k) => s + x.celulas[k], 0) / regiao.length : 0))
    for (let i = 1; i + 9 < n; i++) {
      const v = valores.slice(i, i + 10)
      const alto = quantil(v, 0.8)
      const baixo = quantil(v, 0.2)
      if (alto < 0.12 || alto > 12 || baixo > alto * 0.3 || v.some((_, j) => pertoDeCorte(i + j))) continue
      const ligado = v.map((x) => x > alto * 0.5)
      const trocas = ligado.slice(1).filter((x, j) => x !== ligado[j]).length
      if (trocas < 8) continue
      let j = i + 9
      while (j + 1 < n && !pertoDeCorte(j + 1) && (valores[j + 1] > alto * 0.5) !== (valores[j] > alto * 0.5)) j++
      const mascara = todas.map((k) => regiao.includes(k))
      somarGrupos(degraus, mascara, i, j, { padrao: baixo <= limiar ? 'alterna movimento e repouso' : 'alterna rápido e devagar (quantizado)' })
      i = j
    }
  }

  // Trechos parados: mais de 8 quadros seguidos sem célula em movimento. O
  // 1,5 s final fica à parte: o fim parado é da medição `final`.
  const ativo = q.map((x) => (x.celulas ? x.celulas.some((v) => v > limiar) : null))
  const elegivel = q.map((x) => x.media !== null && x.t < dados.duracao - FINAL_EXCLUIDO_S)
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
  const parados = {
    trechos,
    maisLongo: trechos.reduce((m, t) => (!m || t.quadros > m.quadros ? t : m), null),
    quadrosParados,
    quadrosMedidos: medidos,
    fracao: medidos ? quadrosParados / medidos : 0,
    finalExcluidoS: FINAL_EXCLUIDO_S,
    excluidos,
  }

  return { limiares: { ruido, celulaEmMovimento: limiar }, cortes, saltos, paradasSecas, arrancadas, degraus, parados }
}

const TIPOS = [
  { lista: 'saltos', tipo: 'salto', nome: ['salto', 'saltos'] },
  { lista: 'paradasSecas', tipo: 'parada-seca', nome: ['parada seca', 'paradas secas'] },
  { lista: 'arrancadas', tipo: 'arrancada', nome: ['arrancada do repouso', 'arrancadas do repouso'] },
  { lista: 'degraus', tipo: 'degrau', nome: ['movimento em degraus', 'movimentos em degraus'] },
  { lista: 'parados', tipo: 'parado', nome: ['trecho parado', 'trechos parados'] },
]
const NOME_DO_TIPO = Object.fromEntries(TIPOS.map((t) => [t.tipo, t.nome[0]]))
/** Quantos achados entram no resumo do terminal (o relatório traz todos). */
const NO_RESUMO = 3

/**
 * @typedef {{
 *   tipo: 'salto'|'parada-seca'|'arrancada'|'degrau'|'parado',
 *   quadros: [number, number],
 *   segundos: [number, number],
 *   batidas: [number, number] | null,
 *   posicao: string | null,
 *   padrao?: string,
 *   corteMaisProximo: { quadro: number, segundos: number, batida: number|null, declarado: boolean, distancia: number } | null,
 * }} Achado
 *   segundos: do início do primeiro quadro ao fim do último
 */

const batidaEm = (relogio, t) => (relogio ? relogio.batida(t) : null)
const comBatida = (t, relogio) => (relogio ? ` (b${num(relogio.batida(t), 1)})` : '')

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

  /** @type {Achado[]} */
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
  const local = (x) => `${NOME_DO_TIPO[x.tipo]} ${trecho({ de: x.segundos[0], ate: x.segundos[1] })}${comBatida(x.segundos[0], relogio)}${x.posicao ? ` ${x.posicao}` : ''}`
  // No terminal, os padrões de movimento antes dos trechos parados (que são mais comuns).
  const ordem = (x) => TIPOS.findIndex((t) => t.tipo === x.tipo)
  const destaques = [...achados].sort((x, y) => ordem(x) - ordem(y) || x.quadros[0] - y.quadros[0])
  const mais = achados.length > NO_RESUMO ? `; mais ${achados.length - NO_RESUMO} no relatório` : ''
  return resultado('aviso', `${achados.length} achado(s) para conferir: ${contagem.join(', ')}. ${destaques.slice(0, NO_RESUMO).map(local).join('; ')}${mais}`, {
    onde: achados.map((x) => ({ de: x.segundos[0], ate: x.segundos[1] })),
    comoResolver:
      'só aponta, não bloqueia. Confira os quadros desses instantes: salto e arrancada costumam ser keyframe sem easing ou elemento que entra sem transição; ' +
      'parada seca, easing que termina sem desacelerar; degrau, animação amarrada a passos inteiros; trecho parado, um momento sem nada se mexendo. ' +
      'Achado que é intencional (um corte não declarado em EV.cuts, um tique de relógio) pode ficar.',
    numeros,
  })
}
