// Medição "final" (bloqueia): o filme não fica parado tempo demais no fim.
// Porta do gate G3 do look.py (motionmaxxing, Apache-2.0; ver LICENSES.md), sem
// a regra da fatia do último plano (fora do escopo).
//
// "Parado" é um quadro cuja diferença média para o anterior fica abaixo de 0,35
// (0–255, luma 96×54). Deriva lenta de escala ou posição conta como parada, de
// propósito, como no original: um fecho que só deriva não passa.
import { trechos } from './luma.mjs'
import { comBatidas, naBatida } from './relogio.mjs'
import { num, resultado, seg } from './resultado.mjs'

/** Diferença média mínima para um quadro contar como mudança. */
export const MUDANCA_MIN = 0.35
/** Acima disso, o final parado falha. */
export const FINAL_MAX_S = 1.4
/** Abaixo disso, o filme corta ainda em movimento: só um aviso (certo quando é de propósito, como num loop). */
export const FINAL_AVISO_S = 0.6

/**
 * Quanto tempo a imagem fica sem mudar no fim (s).
 * @param {import('./luma.mjs').Analise} a
 */
export function paradoNoFim(a) {
  const parados = trechos(a.n, (i) => a.diferenca[i] < MUDANCA_MIN, 1)
  const ultimo = parados.at(-1)
  return ultimo && ultimo[1] === a.n - 1 ? (a.n - ultimo[0]) / a.fps : 0
}

/**
 * @param {import('./luma.mjs').Analise} a
 * @param {import('./relogio.mjs').Relogio|null} [relogio] para dizer desde quando também em batidas
 * @returns {import('./resultado.mjs').Resultado}
 */
export function medirFinal(a, relogio = null) {
  const duracao = a.n / a.fps
  const parado = paradoNoFim(a)
  const numeros = { parado }
  if (parado > FINAL_MAX_S) {
    const inicio = duracao - parado
    const onde = [comBatidas({ de: inicio, ate: duracao }, relogio)]
    return resultado('falha', `parado ${seg(parado)} no fim (de ${seg(inicio)}${naBatida(inicio, relogio)} até o fim; máximo ${num(FINAL_MAX_S, 1)} s)`, {
      onde,
      numeros,
      comoResolver:
        `o filme termina em movimento: o último movimento real precisa acabar a no máximo ${num(FINAL_MAX_S, 1)} s do fim. ` +
        'Encurte o fecho (menos batidas na última cena) ou adiante a saída; deriva lenta não conta como movimento.',
    })
  }
  if (parado < FINAL_AVISO_S) {
    return resultado('aviso', `parado só ${seg(parado)} no fim (menos de ${num(FINAL_AVISO_S, 1)} s): o filme corta ainda em movimento. Se não for de propósito, segure o último plano por ${num(FINAL_AVISO_S, 1)}–${num(FINAL_MAX_S, 1)} s`, { numeros })
  }
  return resultado('ok', `parado ${seg(parado)} no fim (${num(FINAL_AVISO_S, 1)}–${num(FINAL_MAX_S, 1)} s)`, { numeros })
}
