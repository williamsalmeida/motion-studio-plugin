// O resultado de uma medição do motion-check e a formatação dos números.

/**
 * Estados de um resultado. Só `falha` e `nao-mediu` exigem ação: corrigir ou
 * a liberação do usuário (`motion-production liberar`).
 */
export const ESTADOS = ['ok', 'falha', 'aviso', 'nao-se-aplica', 'nao-mediu']

/**
 * @typedef {'ok'|'falha'|'aviso'|'nao-se-aplica'|'nao-mediu'} Estado
 * @typedef {{ de: number, ate: number, batidas?: [number, number] }} Trecho em segundos; batidas: o mesmo trecho no relógio do filme, quando há
 * @typedef {{
 *   estado: Estado,
 *   resumo: string,
 *   onde?: Trecho[],
 *   comoResolver?: string,
 *   numeros?: Record<string, unknown>,
 * }} Resultado
 */

/** @param {Estado} estado @returns {boolean} */
export const exigeAcao = (estado) => estado === 'falha' || estado === 'nao-mediu'

/**
 * @param {Estado} estado
 * @param {string} resumo
 * @param {Omit<Resultado, 'estado'|'resumo'>} [extras]
 * @returns {Resultado}
 */
export function resultado(estado, resumo, extras = {}) {
  if (!ESTADOS.includes(estado)) throw new Error(`estado de medição inválido "${estado}"`)
  return { estado, resumo, ...extras }
}

/** Número em pt-BR com `casas` decimais (vírgula). */
export const num = (v, casas = 2) => v.toFixed(casas).replace('.', ',')

/** Segundos em pt-BR: "1,25 s". */
export const seg = (t) => `${num(t)} s`

/** Trecho em pt-BR: "1,00–2,00 s". */
export const trecho = ({ de, ate }) => `${num(de)}–${num(ate)} s`
