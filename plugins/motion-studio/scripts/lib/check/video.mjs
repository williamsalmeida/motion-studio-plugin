// Medição "vídeo" (bloqueia): o arquivo é válido, tem conteúdo, se move, tem a
// duração da timeline e o som quando deve ter. Porta do gate G0 do look.py
// (motionmaxxing, Apache-2.0; ver LICENSES.md).
//
// A forma estrita (modo final) também confere o que a skill de revisão conferia
// à mão no render final: tamanho do formato, taxa de quadros do filme, yuv420p,
// BT.709, loudness e pico. Num GIF, pula cor, áudio, loudness e pico.
import { CHAPADO_DESVIO } from './vazios.mjs'
import { MUDANCA_MIN } from './final.mjs'
import { num, resultado, seg } from './resultado.mjs'

/** Mínimo de quadros com conteúdo (desvio de luma ≥ 1,5) e de quadros com mudança. */
export const CONTEUDO_MIN = 0.05
export const MOVIMENTO_MIN = 0.05
/** Tolerância da duração em relação à timeline (s). */
export const DURACAO_TOL_S = 0.15
/** Loudness de entrega (LUFS integrado) e tolerância. */
export const LUFS_ALVO = -14
export const LUFS_TOL = 0.5
/** Pico máximo de entrega (true peak, dBTP). */
export const PICO_MAX = -1.5
/** Tolerância da taxa de quadros (fração do esperado). */
export const FPS_TOL = 0.01

/**
 * A taxa lida confere com a do filme? Num GIF, o atraso de cada quadro é um
 * número inteiro de centésimos de segundo: 30 fps (3,33 cs) sai como uma
 * mistura de 3 e 4 cs, que o ffprobe lê como algo entre 25 e 33,3 fps. Vale
 * qualquer taxa entre os dois atrasos inteiros vizinhos do esperado.
 * @param {number} lida
 * @param {number} esperada
 * @param {boolean} gif
 */
export function taxaConfere(lida, esperada, gif) {
  if (Math.abs(lida - esperada) <= FPS_TOL * esperada) return true
  if (!gif) return false
  const atraso = 100 / esperada
  const min = 100 / Math.ceil(atraso)
  const max = 100 / Math.max(1, Math.floor(atraso))
  return lida >= min * (1 - FPS_TOL) && lida <= max * (1 + FPS_TOL)
}

/** Abaixo desta luma média em todos os quadros, o vídeo é todo preto. */
const PRETO_MAX = 3

/**
 * @typedef {{
 *   valido: boolean, erro?: string,
 *   duracao?: number, largura?: number, altura?: number, fps?: number, pixFmt?: string,
 *   cor?: { espaco?: string, primarias?: string, transferencia?: string },
 *   temAudio?: boolean, gif?: boolean,
 * }} Sonda o que o ffprobe diz do arquivo, já normalizado
 * @typedef {{ duracao: number, largura?: number, altura?: number, fps?: number, audio: boolean }} Esperado
 */

/**
 * @param {{
 *   analise: import('./luma.mjs').Analise,
 *   sonda: Sonda,
 *   lufs: number|null,
 *   pico?: number|null,
 *   esperado: Esperado,
 *   estrito: boolean,
 * }} entrada
 *   lufs e pico: loudness integrada (LUFS) e true peak (dBTP) do áudio; null sem leitura
 * @returns {import('./resultado.mjs').Resultado}
 */
export function medirVideo({ analise: a, sonda, lufs, pico = null, esperado, estrito }) {
  if (!sonda.valido) {
    return resultado('falha', `não é um vídeo válido (${sonda.erro ?? 'o ffprobe não leu o stream de vídeo'})`, {
      comoResolver: 'renderize de novo; se o render foi interrompido, o arquivo fica truncado.',
    })
  }
  /** @type {Array<{ falha: string, como: string }>} */
  const problemas = []
  const falha = (texto, como) => problemas.push({ falha: texto, como })

  // A luma vem amostrada a a.fps (30), não quadro a quadro: os números dizem "amostras".
  const amostrado = `vídeo amostrado a ${a.fps} fps`
  const comConteudo = a.desvio.filter((d) => d >= CHAPADO_DESVIO).length
  if (a.n === 0 || comConteudo < Math.max(1, CONTEUDO_MIN * a.n) || Math.max(...a.media) < PRETO_MAX) {
    falha(`sem conteúdo: só ${comConteudo} de ${a.n} amostras têm imagem (${amostrado})`, 'confira o render: a página pode não ter carregado (stills do filme mostram o mesmo?).')
  }
  const comMudanca = a.diferenca.slice(1).filter((d) => d >= MUDANCA_MIN).length
  if (a.n > 1 && comMudanca < Math.max(2, MOVIMENTO_MIN * (a.n - 1))) {
    falha(`não se move: só ${comMudanca} de ${a.n - 1} amostras mudam (${amostrado})`, 'confira se o seek(t) da página anima: um vídeo parado é um render quebrado.')
  }
  if (Math.abs(sonda.duracao - esperado.duracao) > DURACAO_TOL_S) {
    falha(
      `duração ${seg(sonda.duracao)} (esperado ${seg(esperado.duracao)} ± ${num(DURACAO_TOL_S)})`,
      'renderize de novo a partir da timeline atual; se a timeline mudou depois do render, o arquivo está velho.',
    )
  }
  const pulaAudio = estrito && sonda.gif
  if (esperado.audio && !sonda.temAudio && !pulaAudio) {
    falha('sem áudio', 'renderize com o mix (audio/mix.wav); se o filme é mudo de propósito, rode o motion-check com --mudo.')
  }

  if (estrito) {
    if (esperado.largura && (sonda.largura !== esperado.largura || sonda.altura !== esperado.altura)) {
      falha(`tamanho ${sonda.largura}×${sonda.altura} (o formato pede ${esperado.largura}×${esperado.altura})`, 'renderize o formato certo (--fmt) sem redimensionar depois.')
    }
    if (esperado.fps && !taxaConfere(sonda.fps ?? 0, esperado.fps, Boolean(sonda.gif))) {
      falha(`${num(sonda.fps ?? 0, 2).replace(/,00$/, '')} fps (o filme é ${esperado.fps} fps)`, 'renderize de novo com a taxa do timeline.js (FPS).')
    }
    if (!sonda.gif) {
      if (sonda.pixFmt !== 'yuv420p') falha(`pixel ${sonda.pixFmt} (esperado yuv420p)`, 'renderize com -pix_fmt yuv420p (o render do kit já faz).')
      const cor = sonda.cor ?? {}
      const tags = [cor.espaco, cor.primarias, cor.transferencia]
      if (tags.some((c) => c !== 'bt709')) {
        const lida = tags.every((c) => !c) ? 'sem marcação' : tags.map((c) => c ?? '?').join('/')
        falha(
          `cor ${lida} (esperado bt709 em espaço, primárias e transferência)`,
          'renderize com o render do kit (scale out_color_matrix=bt709 e -colorspace/-color_primaries/-color_trc bt709).',
        )
      }
      if (sonda.temAudio && (lufs === null || Math.abs(lufs - LUFS_ALVO) > LUFS_TOL)) {
        falha(
          lufs === null ? 'loudness não medido' : `loudness ${num(lufs, 1)} LUFS (alvo ${LUFS_ALVO} ± ${num(LUFS_TOL, 1)})`,
          'normalize o mix para −14 LUFS integrado (skill soundtrack, audio/measure.mjs) e renderize de novo.',
        )
      }
      if (sonda.temAudio && (pico === null || pico > PICO_MAX)) {
        falha(
          pico === null ? 'pico não medido' : `pico ${num(pico, 1)} dBTP (máximo ${num(PICO_MAX, 1)} dBTP)`,
          'baixe o pico do mix (limitador com teto em −1,5 dBTP, medido depois do AAC; skill soundtrack, audio/measure.mjs) e renderize de novo.',
        )
      }
    }
  }

  const numeros = {
    amostras: { fps: a.fps, quadros: a.n, comConteudo, comMudanca },
    duracao: sonda.duracao,
    largura: sonda.largura,
    altura: sonda.altura,
    fps: sonda.fps,
    pixFmt: sonda.pixFmt,
    cor: sonda.cor,
    temAudio: sonda.temAudio,
    lufs,
    pico,
  }
  if (problemas.length) {
    return resultado('falha', problemas.map((p) => p.falha).join('; '), { comoResolver: problemas.map((p) => p.como).join(' '), numeros })
  }
  const partes = [seg(sonda.duracao)]
  if (estrito) partes.push(`${sonda.largura}×${sonda.altura}`, `${num(sonda.fps ?? 0, 2).replace(/,00$/, '')} fps`)
  if (estrito && !sonda.gif) partes.push(sonda.pixFmt, 'bt709')
  const audio = estrito && lufs !== null ? ` ${num(lufs, 1)} LUFS${pico !== null ? `, pico ${num(pico, 1)} dBTP` : ''}` : ''
  partes.push(sonda.temAudio ? `com áudio${audio}` : 'sem áudio')
  return resultado('ok', partes.join(', '), { numeros })
}
