// Leituras sintéticas da página para os testes das regras do verificador de
// slide, no formato que a extração no navegador devolve (slide-regras.mjs).
// Medidas em pixels de um quadro 1920×1080; a leitura sai em frações.

export const W = 1920
export const H = 1080

let proximoId = 1000

/** Bloco de texto: x, y, w em px; px = tamanho da fonte em px. */
export function bloco(texto, { x = 40, y = 30, w = 200, px = 32, ...resto } = {}) {
  return {
    id: resto.id ?? texto.length,
    texto,
    x0: x / W,
    y0: y / H,
    x1: (x + w) / W,
    y1: (y + px * 1.2) / H,
    fs: px / H,
    ls: 0,
    caixaAlta: false,
    mono: false,
    peso: 400,
    cor: [20, 20, 20, 1],
    alinhamento: 'left',
    linhas: 1,
    superficie: 0,
    capturada: false,
    marca: null,
    trecho: `<div> ${JSON.stringify(texto)}`,
    ...resto,
  }
}

/** Forma (caixa com fundo, borda ou mídia): x, y, w, h em px. */
export function forma({ x = 0, y = 0, w = 100, h = 100, ...resto } = {}) {
  const id = resto.id ?? ++proximoId
  return {
    id,
    tag: 'div',
    trecho: `<div#f${id}>`,
    x0: x / W,
    y0: y / H,
    x1: (x + w) / W,
    y1: (y + h) / H,
    w,
    h,
    preenchida: true,
    alfa: 1,
    fundo: [20, 20, 20],
    borda: false,
    midia: false,
    raioPct: 0,
    superficie: 0,
    propriaSuperficie: false,
    marca: null,
    ...resto,
  }
}

export const leitura = (blocos, formas = [], superficies = []) => ({ W, H, blocos, formas, superficies })

/** Amostra parada: a segunda leitura (0,1 s depois) é igual à primeira, salvo `seguinte`. */
export const amostra = (blocos, { t = 1.34, batida = 2, formas = [], superficies = [], seguinte } = {}) => ({
  t,
  batida,
  leitura: leitura(blocos, formas, superficies),
  tSeguinte: Number((t + 0.1).toFixed(3)),
  seguinte: seguinte ?? leitura(blocos, formas, superficies),
})

/** "C1 texto" de cada achado, para comparar de uma vez. */
export const regras = (achados) => achados.map((a) => `${a.regra} ${a.texto}`)

/** Só os achados de uma regra. */
export const da = (regra, achados) => regras(achados.filter((a) => a.regra === regra))
