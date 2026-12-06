// Medição "vazios" (bloqueia): nenhum trecho de quadros chapados (uma cor só).
// Porta do gate G2 do look.py (motionmaxxing, Apache-2.0; ver LICENSES.md).
import { trechos } from './luma.mjs'
import { comBatidas, trechoNoRelogio } from './relogio.mjs'
import { num, resultado } from './resultado.mjs'

/** Quadro chapado: desvio de luma < 1,5 e amplitude < 8 (na luma 96×54). */
export const CHAPADO_DESVIO = 1.5
export const CHAPADO_AMPLITUDE = 8
/** Um trecho chapado de até 0,1 s (um mergulho numa transição) não conta. */
export const VAZIO_MAX_S = 0.1

/** @param {import('./luma.mjs').Analise} a @param {number} i */
export const ehChapado = (a, i) => a.desvio[i] < CHAPADO_DESVIO && a.amplitude[i] < CHAPADO_AMPLITUDE

/**
 * @param {import('./luma.mjs').Analise} a
 * @param {import('./relogio.mjs').Relogio|null} [relogio] para dizer onde também em batidas
 * @returns {import('./resultado.mjs').Resultado}
 */
export function medirVazios(a, relogio = null) {
  const maxQuadros = Math.round(VAZIO_MAX_S * a.fps)
  const todos = trechos(a.n, (i) => ehChapado(a, i))
  const ruins = todos.filter(([s, e]) => e - s + 1 > maxQuadros)
  const ignorados = todos.length - ruins.length
  const nota = ignorados ? `; ${ignorados} mergulho(s) de até ${num(VAZIO_MAX_S, 1)} s ignorado(s)` : ''
  if (!ruins.length) return resultado('ok', `nenhum trecho chapado acima de ${num(VAZIO_MAX_S, 1)} s${nota}`)
  const onde = ruins.map(([s, e]) => comBatidas({ de: s / a.fps, ate: (e + 1) / a.fps }, relogio))
  return resultado('falha', `${ruins.length} trecho(s) chapado(s): ${onde.map(trechoNoRelogio).join('; ')}${nota}`, {
    onde,
    comoResolver:
      `nenhum quadro pode ficar de uma cor só por mais de ${num(VAZIO_MAX_S, 1)} s. ` +
      'Ponha conteúdo nesse trecho: a cena seguinte já entrando ou a anterior ainda saindo (confira os stills nesses instantes).',
    numeros: { trechos: onde.map(({ de, ate }) => ({ de, ate, luma: a.media[Math.round(de * a.fps)] })) },
  })
}
