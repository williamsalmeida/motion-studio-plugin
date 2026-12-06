// I/O da medição "movimento": decodifica o vídeo com o ffmpeg. Toda decisão
// fica em movimento.mjs (puro); o relógio do filme chega pronto no contexto.
//
// A decodificação segue o `motionFrames` do cinetic (MIT, © 2026 Leonxlnx; ver
// LICENSES.md): luma de 160 px de largura (`scale=…:flags=area,format=gray`)
// por pipe, processada quadro a quadro sem guardar a imagem. Alterada: o vídeo
// é normalizado a 30 fps (o original lê na taxa do arquivo) e sem trecho
// (`--range`) nem as estatísticas por ladrilho.
import { lerQuadrosDoFfmpeg, sondar } from './ffmpeg.mjs'
import { medidorDeMudanca, medirMovimento, quadroDeMovimento } from './movimento.mjs'
import { quadrosDosCortes } from './relogio.mjs'

/** Largura da luma da análise de movimento (a do original). */
export const LARGURA_MOVIMENTO = 160
/** Taxa da análise: os limiares em quadros do original são a 30 fps. */
export const FPS_MOVIMENTO = 30

/** Altura da luma para um vídeo `largura`×`altura` (16:9 → 90; 9:16 → 284). */
export const alturaDoMovimento = (largura, altura) => Math.max(16, Math.round((LARGURA_MOVIMENTO * altura) / largura))

/**
 * Decodifica o vídeo e mede a mudança por célula de cada quadro.
 * @param {string} arquivo
 * @returns {Promise<import('./movimento.mjs').DadosDeMovimento>}
 */
export async function lerMovimento(arquivo) {
  const sonda = sondar(arquivo)
  if (!sonda.valido) throw new Error(`o vídeo não decodifica (${arquivo}): ${sonda.erro}`)
  const largura = LARGURA_MOVIMENTO
  const altura = alturaDoMovimento(sonda.largura, sonda.altura)
  const mudanca = medidorDeMudanca(largura, altura)
  const quadros = []
  let anterior = null
  const filtro = `fps=${FPS_MOVIMENTO},scale=${largura}:${altura}:flags=area,format=gray`
  const { sobra } = await lerQuadrosDoFfmpeg({
    arquivo,
    args: ['-v', 'error', '-i', arquivo, '-an', '-sn', '-dn', '-vf', filtro, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'],
    tamanho: largura * altura,
    aoQuadro: (luma) => {
      quadros.push(quadroDeMovimento(quadros.length, FPS_MOVIMENTO, anterior ? mudanca(anterior, luma) : null))
      anterior = Uint8Array.from(luma)
    },
  })
  if (sobra || !quadros.length) throw new Error(`a decodificação de ${arquivo} não fechou em quadros inteiros`)
  return { fps: FPS_MOVIMENTO, duracao: sonda.duracao, quadros }
}

/**
 * A medição "movimento" da prévia do modo revisão.
 * @param {import('./revisao.mjs').ContextoDaRevisao} ctx
 * @returns {Promise<import('./resultado.mjs').Resultado>}
 */
export async function medirMovimentoDaPrevia(ctx) {
  if (!ctx.previa.ok) throw new Error('sem prévia para medir')
  const declarados = quadrosDosCortes(ctx.timeline.modulo, ctx.relogio, FPS_MOVIMENTO)
  return medirMovimento({ dados: await lerMovimento(ctx.previa.arquivo), declarados, relogio: ctx.relogio })
}
