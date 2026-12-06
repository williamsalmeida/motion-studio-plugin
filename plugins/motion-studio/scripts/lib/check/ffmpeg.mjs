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

/** Última linha não vazia de um texto ('' se não há). */
const ultimaLinha = (texto) => texto.trim().split('\n').at(-1)?.trim() ?? ''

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
  if (r.status !== 0) return { valido: false, erro: ultimaLinha(r.stderr) || `ffprobe saiu com ${r.status}` }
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
 * Roda o ffmpeg e entrega a saída padrão em quadros de `tamanho` bytes, um a
 * um, sem guardar o vídeo. `aoQuadro` recebe uma vista do buffer do pipe:
 * copie o que precisar guardar. Rejeita com a última linha do stderr ou, se o
 * ffmpeg não disse nada, com o código de saída.
 * @param {{ arquivo: string, args: string[], tamanho: number, aoQuadro: (quadro: Buffer) => void }} entrada
 *   arquivo: só para a mensagem de erro
 * @returns {Promise<{ quadros: number, sobra: number }>} sobra: bytes no fim que não fecharam um quadro
 */
export function lerQuadrosDoFfmpeg({ arquivo, args, tamanho, aoQuadro }) {
  return new Promise((resolve, reject) => {
    const p = spawn('ffmpeg', args, { stdio: ['ignore', 'pipe', 'pipe'] })
    let pendente = Buffer.alloc(0)
    let quadros = 0
    let erro = ''
    p.stdout.on('data', (pedaco) => {
      const tudo = pendente.length ? Buffer.concat([pendente, pedaco]) : pedaco
      let i = 0
      for (; i + tamanho <= tudo.length; i += tamanho) {
        aoQuadro(tudo.subarray(i, i + tamanho))
        quadros++
      }
      pendente = Buffer.from(tudo.subarray(i))
    })
    // Só o fim do stderr importa (a última linha é a causa).
    p.stderr.on('data', (b) => (erro = (erro + b).slice(-4000)))
    p.on('error', reject)
    p.on('close', (code) => {
      if (code === 0) resolve({ quadros, sobra: pendente.length })
      else reject(new Error(`o ffmpeg não decodificou ${arquivo}: ${ultimaLinha(erro) || `saiu com o código ${code}`}`))
    })
  })
}

/**
 * Luma LARGURA×ALTURA, um quadro por elemento, com o vídeo normalizado a 30 fps.
 * @param {string} arquivo
 * @returns {Promise<Uint8Array[]>}
 */
export async function lerLuma(arquivo) {
  const quadros = []
  await lerQuadrosDoFfmpeg({
    arquivo,
    args: ['-v', 'error', '-i', arquivo, '-an', '-vf', `fps=${FPS_ANALISE},scale=${LARGURA}:${ALTURA}:flags=area,format=gray`, '-f', 'rawvideo', '-'],
    tamanho: LARGURA * ALTURA,
    aoQuadro: (q) => quadros.push(Uint8Array.from(q)),
  })
  return quadros
}

/**
 * Loudness integrada (LUFS, EBU R128) e true peak (dBTP) do áudio do arquivo,
 * do resumo do ebur128; null no que não deu para ler (sem áudio, silêncio).
 * @param {string} arquivo
 * @returns {{ lufs: number|null, pico: number|null }}
 */
export function medirAudio(arquivo) {
  const r = spawnSync('ffmpeg', ['-nostats', '-hide_banner', '-i', arquivo, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
  const resumo = r.stderr.slice(r.stderr.lastIndexOf('Summary:'))
  const numero = (rx) => {
    const m = rx.exec(resumo)
    return m ? Number(m[1]) : null
  }
  return { lufs: numero(/I:\s+(-?[\d.]+) LUFS/), pico: numero(/Peak:\s+(-?[\d.]+) dBFS/) }
}

/**
 * O primeiro, o penúltimo e o último quadro do arquivo, em RGB no tamanho da
 * emenda (emenda.mjs), na taxa do próprio arquivo. Decodifica o vídeo inteiro
 * guardando só esses três. null se o arquivo tem menos de dois quadros.
 * @param {string} arquivo
 * @param {{ largura: number, altura: number }} tamanho
 * @returns {Promise<{ largura: number, altura: number, primeiro: Uint8Array, penultimo: Uint8Array, ultimo: Uint8Array } | null>}
 */
export async function lerEmenda(arquivo, { largura, altura }) {
  /** @type {Uint8Array[]} os dois últimos quadros lidos */
  let fim = []
  let primeiro = null
  const { quadros } = await lerQuadrosDoFfmpeg({
    arquivo,
    args: ['-v', 'error', '-i', arquivo, '-an', '-vf', `scale=${largura}:${altura}:flags=area`, '-fps_mode', 'passthrough', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
    tamanho: largura * altura * 3,
    aoQuadro: (b) => {
      const q = Uint8Array.from(b)
      primeiro ??= q
      fim = [fim.at(-1), q].filter(Boolean)
    },
  })
  return quadros >= 2 ? { largura, altura, primeiro, penultimo: fim[0], ultimo: fim[1] } : null
}
