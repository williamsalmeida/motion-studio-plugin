// O que o motion-check precisa saber de um filme e onde ficam os arquivos dele.
//
// Contrato mínimo de um filme medível:
// - films/<id>/timeline.js exporta DURATION (s), FPS e FORMATS ({ <fmt>: { W, H } });
// - (modo revisão) films/<id>/render.mjs tem o modo preview, que aceita
//   --from, --to, --tag e --fmt e grava out/<id>/previews/<tag>-<fmt>.mp4
//   (ou um único <tag>*.mp4 novo nessa pasta, como em renderers antigos).
// Fora disso, as medições que bloqueiam saem `nao-mediu` com o motivo.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

import { positivo } from './auxiliares.mjs'
import { relogioDoFilme } from './relogio.mjs'

/**
 * `modulo` é a timeline importada inteira, para medições que precisam de mais
 * que o contrato mínimo (EV.cuts, BEAT, SECTIONS, SUBTITLES). Não vai para o
 * relatório: use `timelineParaRelatorio`.
 * @typedef {{ ok: true, duracao: number, fps: number, formatos: Record<string, { W: number, H: number }>, modulo: Record<string, unknown> }} TimelineOk
 * @typedef {{ ok: false, motivo: string }} TimelineFora
 */

/**
 * Lê a timeline do filme. Nunca lança: um filme fora do contrato volta com o motivo.
 * @param {string} estudio
 * @param {string} id
 * @returns {Promise<TimelineOk|TimelineFora>}
 */
export async function lerTimeline(estudio, id) {
  const arquivo = path.join(estudio, 'films', id, 'timeline.js')
  const rel = path.relative(estudio, arquivo)
  if (!fs.existsSync(arquivo)) return { ok: false, motivo: `${rel} não existe` }
  let t
  try {
    t = await import(pathToFileURL(arquivo).href)
  } catch (error) {
    return { ok: false, motivo: `${rel} não carrega: ${error instanceof Error ? error.message : error}` }
  }
  const falta = [
    positivo(t.DURATION) ? null : 'DURATION',
    positivo(t.FPS) ? null : 'FPS',
    t.FORMATS && typeof t.FORMATS === 'object' && Object.keys(t.FORMATS).length ? null : 'FORMATS',
  ].filter(Boolean)
  if (falta.length) return { ok: false, motivo: `${rel} não exporta ${falta.join(', ')} (contrato mínimo do motion-check)` }
  const ruins = Object.entries(t.FORMATS).filter(([, f]) => !positivo(f?.W) || !positivo(f?.H))
  if (ruins.length) return { ok: false, motivo: `${rel}: FORMATS sem W/H em ${ruins.map(([k]) => k).join(', ')}` }
  return { ok: true, duracao: t.DURATION, fps: t.FPS, formatos: t.FORMATS, modulo: t }
}

/**
 * O relógio do filme (batidas ↔ segundos), o mesmo que a página do filme usa:
 * o grid medido em films/<id>/audio/beats.json quando existe, senão o BEAT da
 * timeline. Como o film.js do kit, um beats.json ilegível cai no BEAT teórico;
 * aqui com um aviso, para quem roda saber que as batidas não vêm do grid.
 * @param {string} estudio
 * @param {string} id
 * @param {TimelineOk} timeline
 * @returns {{ relogio: import('./relogio.mjs').Relogio|null, aviso: string|null }}
 */
export function lerRelogio(estudio, id, timeline) {
  const arquivo = path.join(estudio, 'films', id, 'audio', 'beats.json')
  if (!fs.existsSync(arquivo)) return { relogio: relogioDoFilme(timeline.modulo), aviso: null }
  try {
    return { relogio: relogioDoFilme(timeline.modulo, JSON.parse(fs.readFileSync(arquivo, 'utf8')).beats), aviso: null }
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error)
    return { relogio: relogioDoFilme(timeline.modulo), aviso: `${path.relative(estudio, arquivo)} ilegível (${motivo}): as batidas saem do BEAT da timeline, como no filme` }
  }
}

/** O que o relatório guarda da timeline: o contrato mínimo, ou o motivo de estar fora dele. */
export const timelineParaRelatorio = (t) => (t.ok ? { duracao: t.duracao, fps: t.fps, formatos: t.formatos } : { motivo: t.motivo })

/** Renderer do filme, relativo ao estúdio. */
export const renderDoFilme = (id) => path.join('films', id, 'render.mjs')

/** Etiqueta da prévia que o modo revisão renderiza (`--tag`). */
export const TAG_DA_PREVIA = 'check'

/** Prévia do modo revisão de um formato, relativa ao estúdio (o que o modo preview do render.mjs escreve). */
export const caminhoDaPrevia = (id, fmt) => path.join('out', id, 'previews', `${TAG_DA_PREVIA}-${fmt}.mp4`)

/** Mix do filme: com ele, a prévia precisa ter áudio. */
export const mixDoFilme = (id) => path.join('films', id, 'audio', 'mix.wav')

/** Render final padrão de um formato, relativo ao estúdio (o que o render.mjs do kit escreve). */
export const renderFinalPadrao = (id, fmt) => path.join('out', id, `${id}-${fmt}.mp4`)

/** Relatório completo de um modo e formato, relativo ao estúdio. */
export const caminhoDoRelatorio = (id, modo, fmt) => path.join('out', id, 'check', `${modo}-${fmt}.json`)

/** Caminho gravado no registro: relativo ao estúdio quando está dentro dele, absoluto fora. */
export function caminhoParaRegistro(estudio, arquivo) {
  const rel = path.relative(estudio, path.resolve(estudio, arquivo))
  return rel.startsWith('..') || path.isAbsolute(rel) ? path.resolve(estudio, arquivo) : rel.split(path.sep).join('/')
}
