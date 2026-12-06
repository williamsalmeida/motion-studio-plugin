// Auxiliares pequenos que várias medições do motion-check usam. Puros.
import { num } from './resultado.mjs'

/** Número finito e maior que zero. */
export const positivo = (v) => typeof v === 'number' && Number.isFinite(v) && v > 0

/** Arredonda a 3 casas (instantes e caixas nos relatórios). */
export const r3 = (v) => Math.round(v * 1000) / 1000

/** Fração em porcentagem pt-BR: "12 %", "3,4 %". */
export const pct = (v, casas = 0) => `${num(v * 100, casas)} %`

/** Quantos achados de uma medição indicativa entram no resumo do terminal (o relatório traz todos). */
export const ACHADOS_NO_RESUMO = 3

/** Pixels do quadro por pixel de um quadro de 1080 p, pelo lado curto (vale para 16:9 e 9:16). */
export const escala1080 = ({ W, H }) => Math.min(W, H) / 1080
