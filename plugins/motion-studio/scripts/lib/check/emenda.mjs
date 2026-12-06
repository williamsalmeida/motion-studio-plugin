// Medição "final" no perfil loop (bloqueia): a emenda entre o último quadro e o
// primeiro. Num loop, o quadro N (o que viria depois do último) é o quadro 0;
// então o último precisa levar ao primeiro como qualquer passo do filme leva ao
// seguinte. Porta do `loopSeam()` do cinetic (MIT; ver LICENSES.md).
//
// Puro: recebe o primeiro, o penúltimo e o último quadro em RGB (ffmpeg.mjs,
// lerEmenda) e compara a emenda (último → primeiro) com o último passo do
// próprio filme (penúltimo → último), para um loop rápido ser julgado pelo
// movimento dele.
import { resultado } from './resultado.mjs'

/** Lado da célula comparada (px). */
export const CELULA = 8
/** Lado maior do quadro na leitura da emenda (px), como no original. */
export const LADO_DA_EMENDA = 192
/** Limites do original: a emenda falha acima de max(piso, 2 · passo + folga), na média ou na pior célula. */
export const EMENDA_MEDIA_PISO = 0.012
export const EMENDA_MEDIA_FOLGA = 0.004
export const EMENDA_CELULA_PISO = 0.1
export const EMENDA_CELULA_FOLGA = 0.03

/**
 * Tamanho da leitura da emenda para um vídeo largura×altura: lado maior com
 * LADO_DA_EMENDA px, lados pares, ao menos uma célula.
 * @param {number} largura
 * @param {number} altura
 * @returns {{ largura: number, altura: number }}
 */
export function tamanhoDaEmenda(largura, altura) {
  const par = (v) => Math.max(CELULA, Math.round(v / 2) * 2)
  return largura >= altura
    ? { largura: LADO_DA_EMENDA, altura: par((LADO_DA_EMENDA * altura) / largura) }
    : { largura: par((LADO_DA_EMENDA * largura) / altura), altura: LADO_DA_EMENDA }
}

/**
 * Diferença entre dois quadros RGB, de 0 a 1: a média do quadro e a da célula
 * CELULA×CELULA que mais mudou.
 * @returns {{ media: number, celula: number }}
 */
function diferenca(a, b, largura, altura) {
  const colunas = Math.floor(largura / CELULA)
  const linhas = Math.floor(altura / CELULA)
  const porCelula = CELULA * CELULA * 3 * 255
  let soma = 0
  let pior = 0
  for (let cy = 0; cy < linhas; cy++) {
    for (let cx = 0; cx < colunas; cx++) {
      let d = 0
      for (let y = cy * CELULA; y < (cy + 1) * CELULA; y++) {
        for (let x = cx * CELULA; x < (cx + 1) * CELULA; x++) {
          const i = (y * largura + x) * 3
          d += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])
        }
      }
      soma += d
      pior = Math.max(pior, d / porCelula)
    }
  }
  return { media: soma / (colunas * linhas * porCelula), celula: pior }
}

const pct = (v, casas) => `${(v * 100).toFixed(casas).replace('.', ',')} %`
const descrever = ({ media, celula }) => `média ${pct(media, 1)}, pior célula ${pct(celula, 0)}`

const COMO_RESOLVER =
  'o loop renderiza os quadros 0 a N−1, e o quadro N (o que viria depois do último) é igual ao quadro 0: ' +
  'todo ciclo do filme (posição, escala, cor, câmera) precisa ter um período que divida a duração, e nada pode só entrar ou só sair. ' +
  'Confira o último quadro contra o primeiro nos stills.'

/**
 * @param {{ largura: number, altura: number, primeiro: Uint8Array, penultimo: Uint8Array, ultimo: Uint8Array } | null} quadros
 *   null quando o arquivo não tem dois quadros para ler
 * @returns {import('./resultado.mjs').Resultado}
 */
export function medirEmenda(quadros) {
  if (!quadros) {
    return resultado('falha', 'não deu para ler a emenda do loop (o arquivo tem menos de dois quadros?)', {
      comoResolver: 'renderize de novo e confira se o vídeo abre; um loop precisa de ao menos dois quadros.',
    })
  }
  const { largura, altura, primeiro, penultimo, ultimo } = quadros
  const emenda = diferenca(ultimo, primeiro, largura, altura)
  const passo = diferenca(penultimo, ultimo, largura, altura)
  const limite = {
    media: Math.max(EMENDA_MEDIA_PISO, 2 * passo.media + EMENDA_MEDIA_FOLGA),
    celula: Math.max(EMENDA_CELULA_PISO, 2 * passo.celula + EMENDA_CELULA_FOLGA),
  }
  const numeros = { emenda, passo, limite }
  const detalhe = `último quadro contra o primeiro: ${descrever(emenda)} (último passo do filme: ${descrever(passo)})`
  if (emenda.media > limite.media || emenda.celula > limite.celula) {
    return resultado('falha', `o loop não fecha: ${detalhe}`, { numeros, comoResolver: COMO_RESOLVER })
  }
  return resultado('ok', `o loop emenda: ${detalhe}`, { numeros })
}
