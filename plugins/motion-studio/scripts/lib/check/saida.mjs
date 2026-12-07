// Resumo legível do motion-check no terminal (pt-BR). Puro.
import { exigeAcao } from './resultado.mjs'

const MARCA = { ok: '✔', aviso: '!', falha: '✘', 'nao-mediu': '?', 'nao-se-aplica': '–' }

/**
 * @param {{ formato: string, arquivo: string, medicoes: Record<string, import('./resultado.mjs').Resultado>, relatorio: string }} f
 * @returns {string[]}
 */
export function linhasDoFormato({ formato, arquivo, medicoes, relatorio }) {
  const largura = Math.max(...Object.keys(medicoes).map((n) => n.length))
  const linhas = [`${formato}  ${arquivo}`]
  for (const [nome, r] of Object.entries(medicoes)) {
    linhas.push(`  ${MARCA[r.estado]} ${nome.padEnd(largura)}  ${r.estado.padEnd(9)}  ${r.resumo}`)
    if (exigeAcao(r.estado) && r.comoResolver) linhas.push(`      como resolver: ${r.comoResolver}`)
  }
  linhas.push(`  relatório: ${relatorio}`)
  return linhas
}
