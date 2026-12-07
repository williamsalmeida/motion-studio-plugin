// Estatísticas por quadro sobre a luma reduzida do vídeo. Reescrita em Node do
// `analyse()` do look.py (motionmaxxing, Apache-2.0; ver LICENSES.md): mesmas
// medidas, mesma resolução de análise, para os limiares do original valerem.
//
// Função pura: recebe os quadros já decodificados (ffmpeg.mjs entrega) e devolve
// números. Os testes passam quadros sintéticos.

/** Resolução da análise (luma), a do original. */
export const LARGURA = 96
export const ALTURA = 54
/** Toda medição que bloqueia roda com o vídeo normalizado a 30 fps, inclusive o render final a 60 fps. */
export const FPS_ANALISE = 30

/**
 * @typedef {{
 *   fps: number,
 *   n: number,
 *   media: number[],
 *   desvio: number[],
 *   amplitude: number[],
 *   diferenca: number[],
 * }} Analise
 * `diferenca[i]`: média de |quadro i − quadro i−1| (0–255); `diferenca[0]` é 0.
 */

/**
 * @param {Uint8Array[]} quadros luma LARGURA×ALTURA, um byte por pixel
 * @param {number} [fps]
 * @returns {Analise}
 */
export function analisarQuadros(quadros, fps = FPS_ANALISE) {
  const media = []
  const desvio = []
  const amplitude = []
  const diferenca = []
  let anterior = null
  for (const q of quadros) {
    const tam = q.length
    let soma = 0
    let somaQ = 0
    let min = 255
    let max = 0
    let dif = 0
    for (let i = 0; i < tam; i++) {
      const v = q[i]
      soma += v
      somaQ += v * v
      if (v < min) min = v
      if (v > max) max = v
      if (anterior) dif += Math.abs(v - anterior[i])
    }
    const m = soma / tam
    media.push(m)
    desvio.push(Math.sqrt(Math.max(0, somaQ / tam - m * m)))
    amplitude.push(max - min)
    diferenca.push(anterior ? dif / tam : 0)
    anterior = q
  }
  return { fps, n: quadros.length, media, desvio, amplitude, diferenca }
}

/**
 * Trechos [primeiro, último] (índices de quadro) em que `teste(i)` vale.
 * @param {number} n
 * @param {(i: number) => boolean} teste
 * @param {number} [inicio]
 * @returns {Array<[number, number]>}
 */
export function trechos(n, teste, inicio = 0) {
  const saida = []
  let s = null
  for (let i = inicio; i < n; i++) {
    if (teste(i)) s ??= i
    else if (s !== null) {
      saida.push([s, i - 1])
      s = null
    }
  }
  if (s !== null) saida.push([s, n - 1])
  return saida
}
