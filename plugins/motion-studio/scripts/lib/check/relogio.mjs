// Relógio do filme para o motion-check: batidas ↔ segundos, do mesmo jeito que
// o makeBeatClock da timeline do kit (grid medido em audio/beats.json quando
// há, senão o BEAT teórico). Puro: quem lê os arquivos passa os valores.
import { num, trecho } from './resultado.mjs'

/**
 * @typedef {{ segundos: (batida: number) => number, batida: (segundos: number) => number }} Relogio
 */

const positivo = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0

/**
 * @param {Record<string, unknown>} timeline o módulo da timeline (usa BEAT)
 * @param {unknown} [grade] `beats` de audio/beats.json: segundos de cada batida, crescentes
 * @returns {Relogio|null} null sem BEAT nem grid
 */
export function relogioDoFilme(timeline, grade) {
  // O grid só vale se cresce sempre: um trecho nulo ou negativo quebraria a conversão (e quem itera batidas).
  const crescente = (v, i, g) => typeof v === 'number' && Number.isFinite(v) && (i === 0 || v > g[i - 1])
  const g = Array.isArray(grade) && grade.length >= 2 && grade.every(crescente) ? grade : null
  if (g) {
    const ultimo = g.length - 2
    const trecho = (i) => g[i + 1] - g[i]
    return {
      segundos: (b) => {
        const i = Math.max(0, Math.min(ultimo, Math.floor(b)))
        return g[i] + (b - i) * trecho(i)
      },
      batida: (t) => {
        let i = 0
        while (i < ultimo && g[i + 1] <= t) i++
        return i + (t - g[i]) / trecho(i)
      },
    }
  }
  const beat = timeline?.BEAT
  if (!positivo(beat)) return null
  return { segundos: (b) => b * beat, batida: (t) => t / beat }
}

/** " (b2,5)": o instante em batidas, ou '' sem relógio. */
export const naBatida = (t, relogio) => (relogio ? ` (b${num(relogio.batida(t), 1)})` : '')

/**
 * O trecho com as batidas de início e fim, quando há relógio.
 * @param {import('./resultado.mjs').Trecho} t
 * @param {Relogio|null} relogio
 * @returns {import('./resultado.mjs').Trecho}
 */
export const comBatidas = (t, relogio) => (relogio ? { ...t, batidas: [relogio.batida(t.de), relogio.batida(t.ate)] } : t)

/** "1,00–2,00 s (b2,0–b4,0)": o trecho em segundos e, se ele tem, em batidas. */
export const trechoNoRelogio = (t) => `${trecho(t)}${t.batidas ? ` (b${num(t.batidas[0], 1)}–b${num(t.batidas[1], 1)})` : ''}`

/**
 * Quadros dos cortes declarados na timeline (`EV.cuts`, em batidas) num vídeo de `fps`.
 * Sem EV.cuts ou sem relógio, nenhum: a análise usa só os cortes que detecta.
 * @param {{ EV?: { cuts?: unknown } }} timeline o módulo da timeline
 * @param {Relogio|null} relogio
 * @param {number} fps
 * @returns {number[]}
 */
export function quadrosDosCortes(timeline, relogio, fps) {
  const cuts = timeline?.EV?.cuts
  if (!relogio || !Array.isArray(cuts)) return []
  return cuts.filter((b) => typeof b === 'number' && Number.isFinite(b)).map((b) => Math.round(relogio.segundos(b) * fps))
}
