// Verificador de slide do modo revisão: abre a página do filme, lê textos e
// formas em amostras e passa às regras (slide-regras.mjs). Indicativo: aponta
// quadros com cara de slide e nunca bloqueia (nao-mediu aqui também não).
//
// Amostragem: um instante por batida, no meio dela (no máximo MAX_AMOSTRAS,
// espalhadas pelo filme inteiro), e uma segunda leitura 0,1 s depois (no fim
// do filme, 0,1 s antes) para separar o parado do que se move ou cresce.
import fs from 'node:fs'
import path from 'node:path'

import { abrirNavegador, servirEstudio } from './navegador.mjs'
import { resultado, seg } from './resultado.mjs'
import { lerAmostras } from './slide-pagina.mjs'
import { avaliarSlide } from './slide-regras.mjs'

/** Limite de amostras num filme longo. */
export const MAX_AMOSTRAS = 48
/** Distância da segunda leitura, em segundos. */
export const SEGUNDA_LEITURA_S = 0.1

const r3 = (v) => Math.round(v * 1000) / 1000

/**
 * Instantes a ler. Com a batida da timeline (BEAT), um por batida; sem ela,
 * como no original: clamp(round(1,5 × duração), 12, 36) amostras espalhadas.
 * @param {{ duracao: number, batida: number|null }} timeline
 * @returns {Array<{ t: number, batida: number|null, tSeguinte: number }>}
 */
export function instantesDoSlide({ duracao, batida }) {
  const comSegunda = (t, b) => ({ t: r3(t), batida: b, tSeguinte: r3(t + SEGUNDA_LEITURA_S <= duracao ? t + SEGUNDA_LEITURA_S : Math.max(0, t - SEGUNDA_LEITURA_S)) })
  if (!(batida > 0)) {
    const n = Math.min(36, Math.max(12, Math.round(1.5 * duracao)))
    return Array.from({ length: n }, (_, i) => comSegunda(Number((((i + 0.5) * duracao) / n).toFixed(2)), null))
  }
  const batidas = Array.from({ length: Math.round(duracao / batida) }, (_, n) => n).filter((n) => (n + 0.5) * batida < duracao)
  const escolhidas = batidas.length <= MAX_AMOSTRAS ? batidas : Array.from({ length: MAX_AMOSTRAS }, (_, i) => batidas[Math.floor(((i + 0.5) * batidas.length) / MAX_AMOSTRAS)])
  return escolhidas.map((n) => comSegunda((n + 0.5) * batida, n))
}

const plural = (n, um, varios) => `${n} ${n === 1 ? um : varios}`

/** "1,34 s (b2)", ou só os segundos sem batida. */
const instante = ({ t, batida }) => `${seg(t)}${batida === null ? '' : ` (b${batida})`}`

/** @param {import('./slide-regras.mjs').Achado} a */
function descrever(a) {
  const [primeiro, ...resto] = a.instantes
  const mais = resto.length ? ` e mais ${plural(resto.length, 'instante', 'instantes')}` : ''
  return `${a.regra} ${a.nome} "${a.texto}" ${a.posicao} em ${instante(primeiro)}${mais}`
}

/** Quantos achados entram no resumo do terminal; o resto fica no relatório. */
const NO_RESUMO = 3

/**
 * @param {{ achados: import('./slide-regras.mjs').Achado[], amostras: number, isentos: { legenda: number, ui: number } }} entrada
 *   isentos: leituras de texto de legenda e de UI do produto que as regras pularam
 * @returns {import('./resultado.mjs').Resultado}
 */
export function resultadoDoSlide({ achados, amostras, isentos }) {
  const numeros = { amostras, achados, isentos }
  if (!achados.length) return resultado('ok', `nada com cara de slide em ${amostras} amostras`, { numeros })
  const citados = achados.slice(0, NO_RESUMO).map(descrever)
  const resto = achados.length - citados.length
  const resumo = `${plural(achados.length, 'achado', 'achados')}: ${citados.join('; ')}${resto ? `; e mais ${plural(resto, 'achado', 'achados')} (ver o relatório)` : ''}`
  return resultado('aviso', resumo, {
    numeros,
    comoResolver:
      'indicativo, não bloqueia: olhe os quadros apontados (a nota de cada achado, no relatório, diz o porquê). ' +
      'Rótulos, contadores, metadados, barras de borda e de progresso são moldura de página: troque por movimento ou tire. ' +
      'Título à esquerda com cartão ao lado e texto digitado letra a letra são layout de slide: componha em cena. ' +
      'Texto da UI do produto vai dentro de um elemento com data-ui (data-ui="captured" para captura real).',
  })
}

/** Leituras de texto isento (legenda, UI do produto) nas amostras, para o relatório. */
const contarIsentos = (amostras) => {
  const marcas = amostras.flatMap((a) => a.leitura.blocos.map((b) => b.marca))
  return { legenda: marcas.filter((m) => m === 'legenda').length, ui: marcas.filter((m) => m === 'ui').length }
}

/**
 * Mede um formato: abre a página do filme no Chromium do Playwright do
 * estúdio, lê as amostras e aplica as regras. Sem Playwright ou sem a página
 * (contrato do kit: films/<id>/index.html com window.seek e window.__ready),
 * sai `nao-mediu` com o motivo. Erros da página lançam (o medidor da revisão
 * os registra como `nao-mediu`). O navegador fecha em qualquer caso.
 * @param {import('./revisao.mjs').ContextoDaRevisao} ctx
 * @param {{ abrirNavegador?: typeof abrirNavegador, servirEstudio?: typeof servirEstudio }} [ambiente] troca o navegador e o servidor (testes)
 * @returns {Promise<import('./resultado.mjs').Resultado>}
 */
export async function medirSlide({ estudio, id, fmt, timeline }, ambiente = {}) {
  const { abrirNavegador: abrir = abrirNavegador, servirEstudio: servir = servirEstudio } = ambiente
  const pagina = path.join('films', id, 'index.html')
  if (!fs.existsSync(path.join(estudio, pagina))) {
    return resultado('nao-mediu', `${pagina.split(path.sep).join('/')} não existe (o slide lê a página do filme, com window.seek(t))`, {
      comoResolver: 'filme sem a página do kit (antigo ou de outra técnica): olhe os quadros à procura de cara de slide.',
    })
  }
  const nav = await abrir(estudio)
  if (!nav.ok) return resultado('nao-mediu', nav.motivo, { comoResolver: nav.comoResolver })
  try {
    const servidor = await servir(estudio)
    try {
      return await lerEAvaliar({ navegador: nav.navegador, base: servidor.base, id, fmt, timeline })
    } finally {
      await servidor.fechar()
    }
  } finally {
    await nav.navegador.close()
  }
}

/** Lê as amostras de um formato na página servida e aplica as regras. */
async function lerEAvaliar({ navegador, base, id, fmt, timeline }) {
  const BEAT = timeline.modulo.BEAT
  const instantes = instantesDoSlide({ duracao: timeline.duracao, batida: typeof BEAT === 'number' && BEAT > 0 ? BEAT : null })
  const { W, H } = timeline.formatos[fmt]
  const amostras = await lerAmostras({ navegador, base, id, fmt, W, H, instantes })
  return resultadoDoSlide({ achados: avaliarSlide(amostras), amostras: amostras.length, isentos: contarIsentos(amostras) })
}
