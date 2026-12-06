// I/O da medição "movimento": decodifica o vídeo com o ffmpeg e lê o grid de
// batidas do filme. Toda decisão fica em movimento.mjs (puro).
//
// A decodificação segue o `motionFrames` do cinetic (MIT, © 2026 Leonxlnx; ver
// LICENSES.md): luma de 160 px de largura (`scale=…:flags=area,format=gray`)
// por pipe, processada quadro a quadro sem guardar a imagem. Alterada: o vídeo
// é normalizado a 30 fps (o original lê na taxa do arquivo) e sem trecho
// (`--range`) nem as estatísticas por ladrilho.
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { sondar } from './ffmpeg.mjs'
import { medidorDeMudanca, medirMovimento, quadroDeMovimento } from './movimento.mjs'
import { quadrosDosCortes, relogioDoFilme } from './relogio.mjs'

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
  const tam = largura * altura
  const mudanca = medidorDeMudanca(largura, altura)
  const quadros = []
  let anterior = null
  let pendente = Buffer.alloc(0)
  const consumir = (luma) => {
    quadros.push(quadroDeMovimento(quadros.length, FPS_MOVIMENTO, anterior ? mudanca(anterior, luma) : null))
    anterior = Uint8Array.from(luma)
  }
  await new Promise((resolve, reject) => {
    const filtro = `fps=${FPS_MOVIMENTO},scale=${largura}:${altura}:flags=area,format=gray`
    const p = spawn('ffmpeg', ['-v', 'error', '-i', arquivo, '-an', '-sn', '-dn', '-vf', filtro, '-f', 'rawvideo', '-pix_fmt', 'gray', '-'], { stdio: ['ignore', 'pipe', 'pipe'] })
    let erro = ''
    p.stdout.on('data', (pedaco) => {
      pendente = pendente.length ? Buffer.concat([pendente, pedaco]) : pedaco
      let i = 0
      for (; i + tam <= pendente.length; i += tam) consumir(pendente.subarray(i, i + tam))
      pendente = Buffer.from(pendente.subarray(i))
    })
    p.stderr.on('data', (b) => (erro = (erro + b).slice(-4000)))
    p.on('error', reject)
    p.on('close', (code) => {
      if (code !== 0) reject(new Error(`o ffmpeg não decodificou ${arquivo}: ${erro.trim().split('\n').at(-1) ?? code}`))
      else if (pendente.length || !quadros.length) reject(new Error(`a decodificação de ${arquivo} não fechou em quadros inteiros`))
      else resolve()
    })
  })
  return { fps: FPS_MOVIMENTO, duracao: sonda.duracao, quadros }
}

/**
 * O grid de batidas medido do filme (`beats` de films/<id>/audio/beats.json), ou null se não existe.
 * Um beats.json ilegível é erro: o relógio do filme estaria errado.
 * @param {string} estudio
 * @param {string} id
 * @returns {number[]|null}
 */
export function lerGradeDeBatidas(estudio, id) {
  const arquivo = path.join(estudio, 'films', id, 'audio', 'beats.json')
  if (!fs.existsSync(arquivo)) return null
  try {
    return JSON.parse(fs.readFileSync(arquivo, 'utf8')).beats ?? null
  } catch (error) {
    throw new Error(`${path.relative(estudio, arquivo)} ilegível: ${error instanceof Error ? error.message : error}`)
  }
}

/**
 * A medição "movimento" da prévia do modo revisão.
 * @param {import('./revisao.mjs').ContextoDaRevisao} ctx
 * @returns {Promise<import('./resultado.mjs').Resultado>}
 */
export async function medirMovimentoDaPrevia(ctx) {
  if (!ctx.previa.ok) throw new Error('sem prévia para medir')
  const timeline = ctx.timeline.modulo
  const relogio = relogioDoFilme(timeline, lerGradeDeBatidas(ctx.estudio, ctx.id))
  const declarados = quadrosDosCortes(timeline, relogio, FPS_MOVIMENTO)
  return medirMovimento({ dados: await lerMovimento(ctx.previa.arquivo), declarados, relogio })
}
