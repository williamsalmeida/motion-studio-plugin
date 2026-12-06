// I/O do motion-check com o ffmpeg e o ffprobe: o que o arquivo é (sonda), a
// luma reduzida quadro a quadro e a loudness. Toda decisão fica nas funções
// puras (video.mjs, vazios.mjs, final.mjs); aqui só se lê.
import { spawn, spawnSync } from 'node:child_process'

import { ALTURA, FPS_ANALISE, LARGURA } from './luma.mjs'

/** ffmpeg e ffprobe respondem no PATH? */
export function ffmpegDisponivel() {
  return ['ffmpeg', 'ffprobe'].every((bin) => {
    const r = spawnSync(bin, ['-version'], { stdio: 'ignore' })
    return !r.error && r.status === 0
  })
}

/** Como instalar o ffmpeg nesta máquina (o motion-setup faz o mesmo). */
export function comoInstalarFfmpeg(plataforma = process.platform) {
  if (plataforma === 'darwin') return 'brew install ffmpeg (ou rode motion-setup, que instala o que falta)'
  if (plataforma === 'win32') return 'winget install ffmpeg (ou rode motion-setup)'
  return 'sudo apt-get install -y ffmpeg (ou o gerenciador da sua distribuição; ou rode motion-setup)'
}

const fracao = (txt) => {
  const [n, d] = String(txt ?? '0/1').split('/').map(Number)
  return d ? n / d : 0
}

/**
 * O que o ffprobe diz do arquivo, normalizado para medirVideo.
 * @param {string} arquivo
 * @returns {import('./video.mjs').Sonda}
 */
export function sondar(arquivo) {
  const r = spawnSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', arquivo], { encoding: 'utf8' })
  if (r.status !== 0) return { valido: false, erro: r.stderr.trim().split('\n').at(-1) || `ffprobe saiu com ${r.status}` }
  let info
  try {
    info = JSON.parse(r.stdout)
  } catch {
    return { valido: false, erro: 'o ffprobe não devolveu JSON' }
  }
  const streams = info.streams ?? []
  const v = streams.find((s) => s.codec_type === 'video')
  if (!v) return { valido: false, erro: 'sem stream de vídeo' }
  const duracao = Number(info.format?.duration ?? v.duration ?? 0)
  return {
    valido: duracao > 0,
    ...(duracao > 0 ? {} : { erro: 'duração desconhecida' }),
    duracao,
    largura: v.width,
    altura: v.height,
    fps: fracao(v.avg_frame_rate) || fracao(v.r_frame_rate),
    pixFmt: v.pix_fmt,
    cor: { espaco: v.color_space, primarias: v.color_primaries, transferencia: v.color_transfer },
    temAudio: streams.some((s) => s.codec_type === 'audio'),
    gif: v.codec_name === 'gif' || String(info.format?.format_name ?? '').split(',').includes('gif'),
  }
}

/**
 * Luma LARGURA×ALTURA, um quadro por elemento, com o vídeo normalizado a 30 fps.
 * @param {string} arquivo
 * @returns {Promise<Uint8Array[]>}
 */
export function lerLuma(arquivo) {
  const tam = LARGURA * ALTURA
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', arquivo, '-an', '-vf', `fps=${FPS_ANALISE},scale=${LARGURA}:${ALTURA}:flags=area,format=gray`, '-f', 'rawvideo', '-'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    const pedacos = []
    let erro = ''
    p.stdout.on('data', (b) => pedacos.push(b))
    p.stderr.on('data', (b) => (erro += b))
    p.on('error', reject)
    p.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`o ffmpeg não decodificou ${arquivo}: ${erro.trim().split('\n').at(-1) ?? code}`))
        return
      }
      const tudo = Buffer.concat(pedacos)
      const quadros = []
      for (let i = 0; i + tam <= tudo.length; i += tam) quadros.push(new Uint8Array(tudo.buffer, tudo.byteOffset + i, tam))
      resolve(quadros)
    })
  })
}

/**
 * Loudness integrada (LUFS, EBU R128) do áudio do arquivo; null sem áudio ou sem leitura.
 * @param {string} arquivo
 * @returns {number|null}
 */
export function medirLoudness(arquivo) {
  const r = spawnSync('ffmpeg', ['-nostats', '-hide_banner', '-i', arquivo, '-vn', '-af', 'ebur128', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const resumo = r.stderr.slice(r.stderr.lastIndexOf('Summary:'))
  const m = /I:\s+(-?[\d.]+) LUFS/.exec(resumo)
  return m ? Number(m[1]) : null
}

/**
 * O primeiro, o penúltimo e o último quadro do arquivo, em RGB no tamanho da
 * emenda (emenda.mjs), na taxa do próprio arquivo. Decodifica o vídeo inteiro
 * guardando só esses três. null se o arquivo tem menos de dois quadros.
 * @param {string} arquivo
 * @param {{ largura: number, altura: number }} tamanho
 * @returns {Promise<{ largura: number, altura: number, primeiro: Uint8Array, penultimo: Uint8Array, ultimo: Uint8Array } | null>}
 */
export function lerEmenda(arquivo, { largura, altura }) {
  const tam = largura * altura * 3
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', ['-v', 'error', '-i', arquivo, '-an', '-vf', `scale=${largura}:${altura}:flags=area`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], {
      stdio: ['ignore', 'pipe', 'pipe'],
    })
    let resto = Buffer.alloc(0)
    let primeiro = null
    let penultimo = null
    let ultimo = null
    let n = 0
    let erro = ''
    p.stdout.on('data', (b) => {
      const tudo = resto.length ? Buffer.concat([resto, b]) : b
      let i = 0
      for (; i + tam <= tudo.length; i += tam) {
        const q = Uint8Array.from(tudo.subarray(i, i + tam))
        primeiro ??= q
        penultimo = ultimo
        ultimo = q
        n++
      }
      resto = Buffer.from(tudo.subarray(i))
    })
    p.stderr.on('data', (b) => (erro += b))
    p.on('error', reject)
    p.on('close', (code) => {
      if (code !== 0) {
        reject(new Error(`o ffmpeg não decodificou ${arquivo}: ${erro.trim().split('\n').at(-1) ?? code}`))
        return
      }
      resolve(n >= 2 ? { largura, altura, primeiro, penultimo, ultimo } : null)
    })
  })
}
