// Mede um arquivo de vídeo: decodifica uma vez (ffmpeg.mjs) e passa os números
// às medições puras. O modo final mede o arquivo entregue (forma estrita); o
// modo revisão mede a prévia (forma normal) e soma os medidores de revisao.mjs.
// O perfil da peça (banner, loop) vai ajustar o estado de vazios e final.
import { analisarQuadros } from './luma.mjs'
import { lerLuma, medirLoudness, sondar } from './ffmpeg.mjs'
import { medirFinal } from './final.mjs'
import { resultado } from './resultado.mjs'
import { medirVazios } from './vazios.mjs'
import { medirVideo } from './video.mjs'

/** Medições do modo final, na ordem em que aparecem (as da revisão estão em revisao.mjs). */
export const MEDICOES_DO_MODO = { final: ['video', 'vazios', 'final'] }

const COMO_RESOLVER_FORA_DO_CONTRATO = 'cumpra o contrato mínimo do filme, ou mostre o filme ao usuário e registre a liberação dele.'

/**
 * Todas as medições como `nao-mediu`, com o mesmo motivo (por padrão, filme fora do contrato).
 * @param {string[]} nomes
 * @param {string} motivo
 * @param {string} [comoResolver]
 * @returns {Record<string, import('./resultado.mjs').Resultado>}
 */
export function naoMedidas(nomes, motivo, comoResolver = COMO_RESOLVER_FORA_DO_CONTRATO) {
  return Object.fromEntries(nomes.map((n) => [n, resultado('nao-mediu', motivo, { comoResolver })]))
}

/**
 * Mede vídeo, vazios e final num arquivo.
 * @param {{ arquivo: string, esperado: import('./video.mjs').Esperado, estrito: boolean }} entrada
 * @returns {Promise<{ medicoes: Record<string, import('./resultado.mjs').Resultado> }>}
 */
export async function medirArquivo({ arquivo, esperado, estrito }) {
  const sonda = sondar(arquivo)
  if (!sonda.valido) {
    const video = medirVideo({ analise: analisarQuadros([]), sonda, lufs: null, esperado, estrito })
    return { medicoes: { video, ...naoMedidas(['vazios', 'final'], 'o arquivo não decodifica (ver vídeo)') } }
  }
  let quadros
  try {
    quadros = await lerLuma(arquivo)
  } catch (error) {
    const motivo = error instanceof Error ? error.message : String(error)
    const video = medirVideo({ analise: analisarQuadros([]), sonda: { valido: false, erro: motivo }, lufs: null, esperado, estrito })
    return { medicoes: { video, ...naoMedidas(['vazios', 'final'], 'o arquivo não decodifica (ver vídeo)') } }
  }
  const analise = analisarQuadros(quadros)
  const lufs = sonda.temAudio && !sonda.gif ? medirLoudness(arquivo) : null
  return {
    medicoes: {
      video: medirVideo({ analise, sonda, lufs, esperado, estrito }),
      vazios: medirVazios(analise),
      final: medirFinal(analise),
    },
  }
}
