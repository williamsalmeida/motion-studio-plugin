// Medições do modo revisão de um formato. Cada medidor recebe o mesmo contexto
// (a prévia já renderizada, a timeline já lida, o perfil da peça) e devolve as
// medições dele. Para somar uma medição nova ao modo revisão, acrescente um
// medidor em MEDIDORES_DA_REVISAO:
//
//   { nomes: ['movimento'], precisaDaPrevia: true, medir: async (ctx) => ({ movimento: resultado(...) }) }
//
// - `precisaDaPrevia`: sem a prévia (renderer ausente ou que falhou), as
//   medições dele saem `nao-mediu` com o motivo, sem chamar `medir`. Um
//   medidor que lê a página do filme (slide) não precisa dela.
// - Um medidor que lança sai `nao-mediu` com o erro; os outros seguem.
// - Só video, vazios e final bloqueiam (verificacoes.mjs, BLOQUEANTES); as
//   medições novas só apontam, e o `nao-mediu` delas não bloqueia.
import { medirArquivo, naoMedidas } from './medir.mjs'
import { medirMovimentoDaPrevia } from './movimento-ffmpeg.mjs'
import { resultado } from './resultado.mjs'
import { medirSlide } from './slide.mjs'

/**
 * @typedef {import('./resultado.mjs').Resultado} Resultado
 * @typedef {{
 *   estudio: string,
 *   id: string,
 *   fmt: string,
 *   perfil: import('./perfil.mjs').Perfil,
 *   timeline: import('./filme.mjs').TimelineOk,
 *   previa: { ok: true, arquivo: string } | { ok: false, motivo: string, comoResolver: string },
 *   temMix: boolean,
 *   relogio: import('./relogio.mjs').Relogio|null,
 * }} ContextoDaRevisao
 *   timeline.modulo: a timeline importada (EV.cuts, BEAT, SECTIONS…);
 *   previa.arquivo: caminho absoluto do MP4 renderizado agora (960 px, 30 fps no kit);
 *   temMix: o filme tem audio/mix.wav, então a prévia precisa ter áudio;
 *   relogio: batidas ↔ segundos do filme (filme.mjs, lerRelogio), o mesmo para todas as medições
 * @typedef {{ nomes: string[], precisaDaPrevia: boolean, medir: (ctx: ContextoDaRevisao) => Promise<Record<string, Resultado>> }} Medidor
 */

/** @type {Medidor[]} */
export const MEDIDORES_DA_REVISAO = [
  {
    // Bloqueiam. Forma normal do vídeo: a prévia tem outro tamanho e outra taxa que o render final.
    nomes: ['video', 'vazios', 'final'],
    precisaDaPrevia: true,
    medir: async (ctx) =>
      (await medirArquivo({ arquivo: ctx.previa.arquivo, estrito: false, perfil: ctx.perfil, relogio: ctx.relogio, esperado: { duracao: ctx.timeline.duracao, audio: ctx.temMix } })).medicoes,
  },
  {
    // Só aponta (ok ou aviso): saltos, paradas secas, arrancadas, degraus e trechos parados.
    nomes: ['movimento'],
    precisaDaPrevia: true,
    medir: async (ctx) => ({ movimento: await medirMovimentoDaPrevia(ctx) }),
  },
  {
    // Só aponta. Lê a página do filme no navegador, não a prévia.
    nomes: ['slide'],
    precisaDaPrevia: false,
    medir: async (ctx) => ({ slide: await medirSlide(ctx) }),
  },
]

/** Medições do modo revisão, na ordem em que aparecem. */
export const MEDICOES_DA_REVISAO = MEDIDORES_DA_REVISAO.flatMap((m) => m.nomes)

/**
 * Roda todos os medidores da revisão num formato.
 * @param {ContextoDaRevisao} ctx
 * @returns {Promise<Record<string, Resultado>>}
 */
export async function medirRevisao(ctx) {
  /** @type {Record<string, Resultado>} */
  let medicoes = {}
  for (const medidor of MEDIDORES_DA_REVISAO) {
    if (medidor.precisaDaPrevia && !ctx.previa.ok) {
      const { motivo, comoResolver } = ctx.previa
      medicoes = { ...medicoes, ...Object.fromEntries(medidor.nomes.map((n) => [n, resultado('nao-mediu', motivo, { comoResolver })])) }
      continue
    }
    try {
      medicoes = { ...medicoes, ...(await medidor.medir(ctx)) }
    } catch (error) {
      medicoes = { ...medicoes, ...naoMedidas(medidor.nomes, `erro ao medir: ${error instanceof Error ? error.message : error}`) }
    }
  }
  return medicoes
}
