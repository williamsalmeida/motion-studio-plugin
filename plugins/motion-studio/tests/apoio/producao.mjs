// Apoio dos testes que precisam de um filme com o animatic aprovado. Desde o
// modo revisão do motion-check, aprovar o animatic exige uma verificação de
// revisão; aqui ela é registrada ok, com uma marca de fontes fixa.
import { decisoesDa } from '../../scripts/lib/catalog.mjs'
import { aprovar, decidir } from '../../scripts/lib/state.mjs'
import { registrarVerificacao } from '../../scripts/lib/verificacoes.mjs'

/** Marca dos fontes usada pela verificação de revisão dos testes. */
export const FONTE_DE_TESTE = 'f'.repeat(40)

const ok = { estado: 'ok', resumo: 'ok' }

/**
 * Registra uma verificação de revisão ok em cada formato, com a FONTE_DE_TESTE.
 * @param {import('../../scripts/lib/state.mjs').Producao} estado
 * @param {{ em: string, formatos?: string[] }} opcoes
 */
export function revisaoOk(estado, { em, formatos = ['16x9'] }) {
  const id = estado.filme
  return registrarVerificacao(estado, {
    modo: 'revisao',
    em,
    perfil: 'filme',
    formatos: Object.fromEntries(
      formatos.map((fmt) => [
        fmt,
        { marca: FONTE_DE_TESTE, arquivo: `out/${id}/previews/check-${fmt}.mp4`, medicoes: { video: ok, vazios: ok, final: ok }, relatorio: `out/${id}/check/revisao-${fmt}.json` },
      ]),
    ),
  })
}

/**
 * `aprovar` de uma fase; no animatic, registra antes a verificação de revisão
 * ok e passa a marca dela como a atual.
 * @param {import('../../scripts/lib/state.mjs').Producao} estado
 * @param {{ fase: string, nota: string, em: string, formatos?: string[] }} opcoes
 */
export function aprovarFase(estado, { fase, nota, em, formatos = ['16x9'] }) {
  if (fase !== 'animatic') return aprovar(estado, { fase, nota, em })
  const marcasAtuais = Object.fromEntries(formatos.map((f) => [f, FONTE_DE_TESTE]))
  return aprovar(revisaoOk(estado, { em, formatos }), { fase, nota, em, marcasAtuais })
}

/**
 * Responde todas as decisões do usuário de uma fase: a narração conforme o
 * filme, as outras com "valor de <chave>" (perfil filme), salvo `valores`.
 * @param {import('../../scripts/lib/state.mjs').Producao} estado
 * @param {string} fase
 * @param {{ em: string, valores?: Record<string, string> }} opcoes
 */
export function responder(estado, fase, { em, valores = {} }) {
  const valorDe = (chave) => valores[chave] ?? (chave === 'narracao' ? (estado.narrado ? 'narrado' : 'sem narração') : `valor de ${chave}`)
  return decisoesDa(fase, estado.narrado).reduce((e, d) => decidir(e, { chave: d.chave, valor: valorDe(d.chave), em }), estado)
}
