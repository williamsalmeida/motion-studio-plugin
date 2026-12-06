// Perfil da peça: o tipo de peça ajusta as medições que bloqueiam. Sai das
// decisões que o usuário já registrou (objetivo e formato), sem pergunta nova.
//
// | perfil | quando (texto de objetivo ou formato) | vazios      | final                              |
// |--------|---------------------------------------|-------------|------------------------------------|
// | filme  | padrão                                | bloqueia    | bloqueia (parado ≤ 1,4 s no fim)   |
// | banner | contém "banner"                       | só aponta   | não se aplica                      |
// | loop   | contém "loop" ou "vinheta"            | bloqueia    | vira a emenda último → primeiro    |
//
// Com "banner" e "loop" ao mesmo tempo, banner vence: um banner em GIF já volta
// ao começo, e o palco vazio entre cartelas é o que mais o distingue.
// Puro: quem lê o registro e mede a emenda é quem chama.
import { resultado } from './resultado.mjs'

/** @typedef {'filme'|'banner'|'loop'} Perfil */

export const PERFIS = ['filme', 'banner', 'loop']

/** Decisões que dizem o tipo de peça, na ordem em que são consultadas. */
const CHAVES = ['objetivo', 'formato']

const REGRAS = [
  { perfil: 'banner', termos: ['banner'] },
  { perfil: 'loop', termos: ['loop', 'vinheta'] },
]

/**
 * @param {{ decisoes?: Record<string, { valor: string }> }} estado o registro de produção
 * @returns {{ perfil: Perfil, porque: string }}
 */
export function perfilDaPeca(estado) {
  for (const { perfil, termos } of REGRAS) {
    for (const chave of CHAVES) {
      const valor = estado.decisoes?.[chave]?.valor
      if (typeof valor === 'string' && termos.some((t) => valor.toLowerCase().includes(t))) return { perfil, porque: `${chave} "${valor}"` }
    }
  }
  return { perfil: 'filme', porque: 'padrão (objetivo e formato não falam de banner, loop nem vinheta)' }
}

/** @typedef {import('./resultado.mjs').Resultado} Resultado */

/** Banner: o palco vazio entre cartelas é intencional; um trecho chapado só aponta. */
function vaziosDoBanner(vazios) {
  if (vazios.estado !== 'falha') return vazios
  const { comoResolver, ...resto } = vazios
  return {
    ...resto,
    estado: 'aviso',
    resumo: `${vazios.resumo} (banner: o palco vazio entre cartelas é intencional; confira se é mesmo entre cartelas)`,
  }
}

const RESUMO_DO_FINAL_NO_BANNER = 'banner: o fim não se mede (o GIF volta ao começo; não há fecho parado a conferir)'

/**
 * Ajusta as medições que bloqueiam ao perfil da peça. Devolve medições novas.
 * @param {{ video: Resultado, vazios: Resultado, final: Resultado }} medicoes
 * @param {{ perfil: Perfil, emenda?: Resultado }} opcoes emenda: obrigatória no loop (emenda.mjs)
 * @returns {{ video: Resultado, vazios: Resultado, final: Resultado }}
 */
export function aplicarPerfil(medicoes, { perfil, emenda }) {
  if (perfil === 'banner') return { ...medicoes, vazios: vaziosDoBanner(medicoes.vazios), final: resultado('nao-se-aplica', RESUMO_DO_FINAL_NO_BANNER) }
  if (perfil === 'loop') {
    if (!emenda) throw new Error('perfil loop sem a emenda medida (medirEmenda)')
    return { ...medicoes, final: emenda }
  }
  return medicoes
}
