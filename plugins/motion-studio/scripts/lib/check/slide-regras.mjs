// Regras do verificador de slide (porta do G5 de `scripts/lint.mjs` do
// motionmaxxing; ver LICENSES.md). Puras: recebem as leituras da página que a
// extração (slide-pagina.mjs) devolve e dizem o que tem cara de slide. Só
// apontam; nunca bloqueiam.
//
// Para somar uma regra, acrescente um item em REGRAS_DO_SLIDE:
//
//   { id: 'C2', nome: 'caixa-alta espaçada', avaliar: (amostra) => [{ bloco, nota? }] }
//   { id: 'P1', nome: 'barra de progresso', avaliarFilme: (amostras) => [{ forma, chave, instantes, nota? }] }
//
// - `avaliar` roda em cada amostra e devolve o que achou nela; o instante vem
//   da amostra. `avaliarFilme` vê todas as amostras de uma vez (séries, como a
//   barra que cresce) e diz os instantes de cada achado.
// - Um achado aponta um `bloco` (texto) ou uma `forma`, ou traz `texto` e
//   `caixa` prontos. Achados da mesma regra com a mesma `chave` (padrão: o
//   texto) viram um só, com todos os instantes.
// - Isenção: texto e formas de legenda, da UI do produto (`data-ui`) ou de um
//   cartão (superfície) não entram nas regras de rótulo e de layout (C, D, P, T).
//   Use `livres(leitura)` para os blocos e `formaLivre(forma)` para as formas.
//   O cartão de UI genérico (V5) olha justamente dentro dos cartões e da UI
//   redesenhada; só a captura (`data-ui="captured"`) e a legenda ficam de fora.
//
// Unidades (as do original): coordenadas em fração do quadro (0–1), `fs` em
// fração da altura. O tamanho de texto do estúdio é em pixels de um quadro de
// 1080 p (lado curto): `tamanho1080(bloco, leitura)`. Pequeno é abaixo de
// 56 px (C1, C2, C4 versão, C5, C6, C7); título, 54 px ou mais (C7, D1, T1);
// contador e metadado, até 64,8 px (C3, C4).

import { num, seg } from './resultado.mjs'

/**
 * @typedef {{ x0: number, y0: number, x1: number, y1: number }} Caixa  frações do quadro
 * @typedef {Caixa & {
 *   id: number, texto: string, fs: number, ls: number, caixaAlta: boolean, mono: boolean, peso: number,
 *   cor: [number, number, number, number], alinhamento: string, linhas: number,
 *   superficie: number, capturada: boolean, marca: 'legenda'|'ui'|null, trecho: string,
 * }} Bloco
 *   fs: tamanho da fonte / altura do quadro; ls: espaçamento entre letras em em;
 *   cor: rgb e alfa já multiplicado pela opacidade; alinhamento: text-align do contêiner;
 *   linhas: linhas de texto; superficie: id do cartão/UI que contém o texto (0 = solto);
 *   capturada: dentro de [data-ui="captured"]; marca: legenda ([data-legenda]) ou UI do produto ([data-ui])
 * @typedef {Caixa & {
 *   id: number, tag: string, trecho: string, w: number, h: number, preenchida: boolean, alfa: number,
 *   fundo: [number, number, number], borda: boolean, midia: boolean, raioPct: number,
 *   superficie: number, propriaSuperficie: boolean, marca: 'legenda'|'ui'|null,
 * }} Forma
 *   w, h em pixels; alfa: do fundo, vezes a opacidade; raioPct: raio do canto em % do lado menor;
 *   superficie: id do cartão que contém a forma (0 = solta); propriaSuperficie: ela mesma é um cartão
 * @typedef {{ W: number, H: number, blocos: Bloco[], formas: Forma[], superficies: Array<Caixa & { id: number }> }} Leitura
 * @typedef {{ t: number, batida: number|null, leitura: Leitura, tSeguinte: number, seguinte: Leitura }} Amostra
 *   seguinte: a leitura 0,1 s depois (no fim do filme, 0,1 s antes), para separar o parado do que se move
 * @typedef {{ t: number, batida: number|null }} Instante
 * @typedef {{ bloco?: Bloco, forma?: Forma, texto?: string, caixa?: Caixa, chave?: string, nota?: string, instantes?: Instante[] }} AchadoDaRegra
 * @typedef {{ id: string, nome: string, avaliar?: (amostra: Amostra) => AchadoDaRegra[], avaliarFilme?: (amostras: Amostra[]) => AchadoDaRegra[] }} Regra
 * @typedef {{ regra: string, nome: string, texto: string, caixa: Caixa, posicao: string, nota?: string, instantes: Instante[] }} Achado
 */

/** Texto pequeno no estúdio: abaixo de 56 px num quadro de 1080 p (a legenda do kit tem 40 px). */
export const TEXTO_PEQUENO_PX = 56

/** Tamanho do texto em pixels de um quadro de 1080 p (medido no lado curto, vale para 16:9 e 9:16). */
export const tamanho1080 = (b, { W, H }) => (b.fs * H * 1080) / Math.min(W, H)

/** @param {Bloco} b @param {Leitura} l */
export const pequeno = (b, l) => tamanho1080(b, l) < TEXTO_PEQUENO_PX

/** Texto fora de legenda, UI do produto e cartões: o único que as regras de rótulo e layout olham. */
export const livres = (leitura) => leitura.blocos.filter((b) => !b.superficie && !b.marca)

export const centro = (c) => ({ cx: (c.x0 + c.x1) / 2, cy: (c.y0 + c.y1) / 2 })

/** Parado: o mesmo texto quase no mesmo lugar na leitura seguinte (o que voa pelo canto não conta). */
export const estavel = (b, seguinte) => seguinte.blocos.some((o) => o.texto === b.texto && Math.abs(o.x0 - b.x0) < 0.006 && Math.abs(o.y0 - b.y0) < 0.006)

/** Padrões de texto do original, com os equivalentes em português. */
export const RX = {
  contadorNumero: /^\s*0?\d{1,2}\s*(?:[/—–·]|-(?=\s*\p{L}{3,}))\s*(?:0?\d{1,2}\b|\p{L}{3,})/u,
  contadorPalavra:
    /(?<!\p{L})(chapter|scene|act|step|part|film|episode|shot|take|bar|beat|cap[ií]tulo|cena|ato|passo|parte|etapa|epis[óo]dio|filme|tomada|compasso|batida)\s*0?\d/iu,
  contadorSolto: /^\s*0\d\s*$/,
  vinteEQuatroPorSete: /^\s*24\s*\/\s*7\b/,
  metadado:
    /\bBPM\b|\bFPS\b|\b(?:FRAME|QUADRO)\s*\d|\b(?:1920|3840|1280)\s*[x×]\s*(?:1080|2160|720)\b|\bT\s*[+]\s*\d|\bTC\b|\b\d{1,2}:\d{2}:\d{2}(?:[.:]\d+)?\b|\b\d{1,2}:\d{2}\.\d{1,3}\b|\bREC\b/,
  versao: /\bv\d+\.\d+(?:\.\d+)?\b|©/i,
  saudacao:
    /\bgood\s+(?:morning|afternoon|evening)\b|\bwelcome back\b|(?<!\p{L})(?:bom dia|boa tarde|boa noite)(?!\p{L})|(?<!\p{L})bem-?\s?vind[oa]s?\s+de\s+volta(?!\p{L})|^(?:hi|hey|hello|oi|olá|ola|e aí)(?!\p{L})[^.,]{0,24}(?:!|\u{1F44B}|\u{1F31E}|\u2600)/iu,
  rotuloValor: /^\p{L}[\p{L} ]{2,24}\s*[·•]\s*(?:R\$|[$€£])?\s?\d[\d,.]*\s?[kKmMbB%]?/u,
}

/** Cinzas "zinc" do Tailwind (#d4d4d8, #a1a1aa, #71717a, #52525b): a cor padrão da UI gerada. */
const ZINC = [
  [0xd4, 0xd4, 0xd8],
  [0xa1, 0xa1, 0xaa],
  [0x71, 0x71, 0x7a],
  [0x52, 0x52, 0x5b],
]

/** C3 e C4: maior tamanho de um contador ou metadado (0,06 da altura no original = 64,8 px em 1080 p). */
const CONTADOR_MAX_PX = 0.06 * 1080

/** Título: 5 % da altura de um quadro de 1080 p (54 px) ou mais, como no original. */
const TITULO_MIN_PX = 0.05 * 1080

/** Quantas letras o texto tem (com acento). */
const letras = (texto) => texto.replace(/[^\p{L}]/gu, '').length

/** Fração como porcentagem inteira ("62 %"). */
const pct = (v) => `${Math.round(v * 100)} %`

/** Pixels do quadro por pixel de um quadro de 1080 p (lado curto). */
export const escala = ({ W, H }) => Math.min(W, H) / 1080

/** Forma fora de mídia, legenda, UI do produto e cartões: as que as regras de layout olham. */
export const formaLivre = (s) => !s.midia && !s.superficie && !s.propriaSuperficie && !s.marca

/**
 * Pares de linha pequena logo acima de um título, alinhados pela esquerda ou
 * pelo centro, os dois parados. Usado em C7 e como evidência em D1.
 * @returns {Array<{ linha: Bloco, titulo: Bloco }>}
 */
export function linhasSobreTitulo(leitura, seguinte) {
  const soltos = livres(leitura)
  const pares = []
  for (const linha of soltos) {
    if (!pequeno(linha, leitura)) continue
    for (const titulo of soltos) {
      if (titulo === linha || titulo.fs < 2 * linha.fs || tamanho1080(titulo, leitura) < TITULO_MIN_PX) continue
      const vao = titulo.y0 - linha.y1
      if (!(vao > -0.01 && vao < 0.06)) continue
      const alinhados = Math.abs(linha.x0 - titulo.x0) < 0.02 || Math.abs(centro(linha).cx - centro(titulo).cx) < 0.02
      if (alinhados && estavel(linha, seguinte) && estavel(titulo, seguinte)) pares.push({ linha, titulo })
    }
  }
  return pares
}

/**
 * D1: título grande, parado, ancorado à esquerda, com o que o acompanha num
 * slide (subtítulo, linha sobre ele, cartão ou mídia à direita, 2 linhas ou
 * mais). Sem nada disso não aponta: o título solto numa linha é o aviso
 * fraco do original (frase partida), deixado de fora para não gerar ruído.
 */
function layoutDeSlide({ leitura, seguinte }) {
  const soltos = livres(leitura)
  const maior = Math.max(0, ...soltos.map((b) => b.fs))
  const sobre = linhasSobreTitulo(leitura, seguinte)
  const titulos = soltos.filter((b) => {
    const { cx } = centro(b)
    return tamanho1080(b, leitura) >= TITULO_MIN_PX && b.fs >= 0.85 * maior && b.x0 >= 0.02 && b.x0 < 0.2 && b.x1 < 0.78 && b.alinhamento !== 'center' && Math.abs(cx - 0.5) > 0.06 && estavel(b, seguinte)
  })
  return titulos.flatMap((titulo) => {
    const sub = soltos.find((c) => c !== titulo && c.fs >= 0.02 && c.fs <= 0.6 * titulo.fs && c.y0 - titulo.y1 > -0.005 && c.y0 - titulo.y1 < 0.08 && Math.abs(c.x0 - titulo.x0) < 0.03)
    const linha = sobre.find((par) => par.titulo === titulo)?.linha
    const aDireita = leitura.formas.find((f) => {
      const area = (f.x1 - f.x0) * (f.y1 - f.y0)
      return (f.midia || f.propriaSuperficie) && f.marca !== 'legenda' && area >= 0.04 && area <= 0.7 && centro(f).cx > 0.5 && f.x0 > titulo.x1 - 0.05 && f.y1 > titulo.y0 && f.y0 < titulo.y1 + 0.2
    })
    const evidencias = [
      sub && `subtítulo "${sub.texto.slice(0, 30)}"`,
      linha && `linha sobre o título "${linha.texto.slice(0, 30)}"`,
      aDireita && `${aDireita.midia ? 'mídia' : 'cartão'} à direita ${aDireita.trecho}`,
      titulo.linhas >= 2 && `${titulo.linhas} linhas`,
    ].filter(Boolean)
    return evidencias.length ? [{ bloco: titulo, nota: `título à esquerda com ${evidencias.join(', ')}` }] : []
  })
}

/**
 * T1: título que cresce letra a letra entre as duas leituras (no meio de uma
 * palavra), ou com um cursor ao lado (forma fina da altura do texto, ou o
 * texto termina em |, ▌, █, ▍ ou _).
 */
function tituloDigitado({ t, leitura, tSeguinte, seguinte }) {
  const [antes, depois] = tSeguinte >= t ? [leitura, seguinte] : [seguinte, leitura]
  const dt = num(Math.abs(tSeguinte - t), 1)
  const achados = []
  for (const b of livres(antes).filter((x) => tamanho1080(x, antes) >= TITULO_MIN_PX)) {
    const g = livres(depois).find(
      (c) =>
        Math.abs(c.y0 - b.y0) < 0.02 &&
        (Math.abs(c.x0 - b.x0) < 0.03 || Math.abs(centro(c).cx - centro(b).cx) < 0.03) &&
        c.texto.length > b.texto.length &&
        c.texto.startsWith(b.texto),
    )
    if (g) {
      const palavras = b.texto.split(/\s+/)
      const ultima = palavras.at(-1)
      const mesmaPalavraDepois = g.texto.split(/\s+/)[palavras.length - 1] ?? ''
      if (!/^\s/.test(g.texto.slice(b.texto.length)) && mesmaPalavraDepois.length > ultima.length) {
        achados.push({
          bloco: b,
          texto: `${b.texto} → ${g.texto}`,
          chave: `cresce ${b.texto.slice(0, 20)}`,
          nota: `o texto cresceu letra a letra (${b.texto.length} → ${g.texto.length} caracteres em ${dt} s)`,
        })
      }
    }
    const px = b.fs * antes.H
    const cursor = antes.formas.find(
      (f) => formaLivre(f) && f.w <= 0.012 * 1920 * escala(antes) && f.h >= px * 0.6 && f.h <= px * 2.4 && f.x0 - b.x1 > -0.006 && f.x0 - b.x1 < 0.03 && f.y0 < b.y1 && f.y1 > b.y0 && f.alfa >= 0.3,
    )
    if (cursor || /[|▌█▍_]$/.test(b.texto)) {
      achados.push({ bloco: b, chave: `cursor ${b.texto.slice(0, 20)}`, nota: 'cursor ao lado de um texto do tamanho de título' })
    }
  }
  return achados
}

/**
 * P1: barra fina, fora de cartão e de mídia, que cresce ao longo das amostras
 * (pelo menos 3 leituras, 8 % da largura ou mais, quase sempre para a frente).
 * O id da forma é o mesmo entre leituras (a extração guarda um por elemento).
 */
function barrasDeProgresso(amostras) {
  /** @type {Map<number, Array<{ t: number, batida: number|null, forma: Forma }>>} */
  const series = new Map()
  for (const { t, batida, leitura } of amostras) {
    for (const f of leitura.formas) {
      if (!formaLivre(f) || f.h > 0.016 * Math.min(leitura.W, leitura.H) || f.w < 2 || !(f.alfa >= 0.2 || f.borda)) continue
      series.set(f.id, [...(series.get(f.id) ?? []), { t, batida, forma: f }])
    }
  }
  const achados = []
  for (const [id, serie] of series) {
    if (serie.length < 3) continue
    const larguras = serie.map(({ forma }) => forma.x1 - forma.x0)
    const passos = larguras.slice(1).map((w, i) => w - larguras[i])
    const sobe = passos.filter((d) => d > 0.002).length
    const desce = passos.filter((d) => d < -0.002).length
    const menor = Math.min(...larguras)
    const maior = Math.max(...larguras)
    if (maior - menor < 0.08 || sobe < 2 || desce > Math.floor(sobe / 3)) continue
    const ultima = serie.at(-1)
    achados.push({
      forma: ultima.forma,
      texto: serie[0].forma.trecho,
      chave: `barra ${id}`,
      nota: `barra fina cresce de ${pct(menor)} a ${pct(maior)} da largura entre ${seg(serie[0].t)} e ${seg(ultima.t)}`,
      instantes: serie.map(({ t, batida }) => ({ t, batida })),
    })
  }
  return achados
}

/**
 * V5: o mesmo cartão (ou a página solta) junta dois ou mais sinais de UI
 * genérica: saudação, linha rótulo · valor, texto cinza zinc (só dentro de
 * cartão) e ponto de status ao lado de texto. Vale também dentro da UI do
 * produto redesenhada (data-ui); fica de fora a captura (data-ui="captured")
 * e a legenda.
 */
function cartoesGenericos({ leitura }) {
  /** @type {Map<number, { sinais: Set<string>, exemplos: Caixa[], textos: string[], capturada: boolean }>} */
  const grupos = new Map()
  const somar = (superficie, sinal, texto, caixa, capturada) => {
    const g = grupos.get(superficie) ?? { sinais: new Set(), exemplos: [], textos: [], capturada: false }
    grupos.set(superficie, {
      sinais: new Set([...g.sinais, sinal]),
      exemplos: [...g.exemplos, caixa],
      textos: g.textos.includes(texto) ? g.textos : [...g.textos, texto],
      capturada: g.capturada || capturada,
    })
  }
  const textos = leitura.blocos.filter((b) => b.marca !== 'legenda')
  for (const b of textos) {
    if (RX.saudacao.test(b.texto)) somar(b.superficie, 'saudação', b.texto, b, b.capturada)
    if (RX.rotuloValor.test(b.texto) && !RX.metadado.test(b.texto)) somar(b.superficie, 'rótulo · valor', b.texto, b, b.capturada)
    const zinc = ZINC.some((k) => Math.hypot(b.cor[0] - k[0], b.cor[1] - k[1], b.cor[2] - k[2]) <= 10) && b.cor[3] >= 0.5
    if (zinc && b.superficie) somar(b.superficie, 'cinza zinc', b.texto, b, b.capturada)
  }
  const k = escala(leitura)
  for (const f of leitura.formas) {
    if (f.midia || f.h < 5 * k || f.h > 15 * k || Math.abs(f.w - f.h) > 2 * k || f.raioPct < 45 || f.alfa < 0.5) continue
    const { cy } = centro(f)
    const ao = textos.find((b) => Math.abs(centro(b).cy - cy) < 0.012 && b.x0 - f.x1 > -0.002 && b.x0 - f.x1 < 0.02)
    if (ao) somar(f.superficie, 'ponto de status', ao.texto, { x0: f.x0, y0: Math.min(f.y0, ao.y0), x1: ao.x1, y1: Math.max(f.y1, ao.y1) }, ao.capturada)
  }
  const ORDEM = ['saudação', 'rótulo · valor', 'cinza zinc', 'ponto de status']
  return [...grupos]
    .filter(([, g]) => g.sinais.size >= 2 && !g.capturada)
    .map(([superficie, g]) => {
      const sinais = ORDEM.filter((x) => g.sinais.has(x))
      const daSuperficie = leitura.superficies.find((q) => q.id === superficie && superficie)
      const caixa = daSuperficie ?? {
        x0: Math.min(...g.exemplos.map((c) => c.x0)),
        y0: Math.min(...g.exemplos.map((c) => c.y0)),
        x1: Math.max(...g.exemplos.map((c) => c.x1)),
        y1: Math.max(...g.exemplos.map((c) => c.y1)),
      }
      return {
        texto: g.textos.slice(0, 4).join(' | '),
        caixa,
        chave: `${superficie} ${sinais.join('+')}`,
        nota: `${superficie ? 'cartão' : 'página'} com sinais de UI genérica: ${sinais.join(', ')}`,
      }
    })
}

/** C6, faixas e fios: forma larga no alto ou embaixo. */
function barrasDeBorda(leitura) {
  return leitura.formas.filter(formaLivre).flatMap((forma) => {
    const w = forma.x1 - forma.x0
    const h = forma.y1 - forma.y0
    const { cy } = centro(forma)
    const lado = cy < 0.5 ? 'no alto' : 'embaixo'
    const faixa = cy < 0.12 || cy > 0.88
    const perto = cy < 0.14 || cy > 0.86
    if (w >= 0.6 && h <= 0.14 && faixa && (forma.alfa >= 0.1 || forma.borda) && !(w >= 0.9 && h >= 0.9)) {
      return [{ forma, chave: `faixa ${forma.id}`, nota: `faixa de ${pct(w)} da largura ${lado} (${forma.alfa >= 0.1 ? 'preenchida' : 'com borda'})` }]
    }
    if (w >= 0.5 && forma.h <= 4 * escala(leitura) && perto) return [{ forma, chave: `fio ${forma.id}`, nota: `fio de ${pct(w)} da largura ${lado}` }]
    return []
  })
}

/** C6, linha de rótulos: texto pequeno e parado nas duas pontas da mesma linha, no alto ou embaixo. */
function linhasDeBorda(leitura, seguinte) {
  const achados = []
  for (const [lado, naFaixa] of [
    ['no alto', (cy) => cy < 0.12],
    ['embaixo', (cy) => cy > 0.88],
  ]) {
    const linha = livres(leitura).filter((b) => pequeno(b, leitura) && naFaixa(centro(b).cy))
    const esquerda = linha.filter((b) => centro(b).cx < 0.35)
    const direita = linha.filter((b) => centro(b).cx > 0.65)
    for (const a of esquerda) {
      for (const c of direita) {
        if (Math.abs(centro(a).cy - centro(c).cy) >= 0.03 || !estavel(a, seguinte) || !estavel(c, seguinte)) continue
        achados.push({
          texto: `${a.texto} | ${c.texto}`,
          caixa: { x0: a.x0, y0: Math.min(a.y0, c.y0), x1: c.x1, y1: Math.max(a.y1, c.y1) },
          nota: `rótulos pequenos à esquerda e à direita na mesma linha, ${lado}`,
        })
      }
    }
  }
  return achados
}

/** @type {Regra[]} */
export const REGRAS_DO_SLIDE = [
  {
    // C1: rótulo pequeno e parado num canto ou colado na borda do quadro.
    id: 'C1',
    nome: 'rótulo de canto',
    avaliar: ({ leitura, seguinte }) =>
      livres(leitura)
        .filter((b) => {
          const { cx, cy } = centro(b)
          const canto = (cx < 0.2 || cx > 0.8) && (cy < 0.14 || cy > 0.86)
          const borda = b.y1 < 0.07 || b.y0 > 0.93 || b.x1 < 0.05 || b.x0 > 0.95
          return pequeno(b, leitura) && (canto || borda) && estavel(b, seguinte)
        })
        .map((bloco) => ({ bloco })),
  },
  {
    // C3: índice de capítulo ou de cena ("02 / 05", "01 — PRIMEIRO ATO", "Capítulo 3", "01").
    id: 'C3',
    nome: 'contador de capítulo',
    avaliar: ({ leitura }) =>
      livres(leitura)
        .filter((b) => {
          if (tamanho1080(b, leitura) > CONTADOR_MAX_PX || RX.vinteEQuatroPorSete.test(b.texto)) return false
          return RX.contadorNumero.test(b.texto) || RX.contadorPalavra.test(b.texto) || (pequeno(b, leitura) && RX.contadorSolto.test(b.texto))
        })
        .map((bloco) => ({ bloco })),
  },
  {
    // C2: rótulo pequeno em caixa-alta com letras espaçadas (o "kicker" de página).
    id: 'C2',
    nome: 'caixa-alta espaçada',
    avaliar: ({ leitura }) =>
      livres(leitura)
        .filter((b) => b.caixaAlta && b.ls >= 0.05 && pequeno(b, leitura) && letras(b.texto) >= 2)
        .map((bloco) => ({ bloco, nota: `espaçamento entre letras de ${num(bloco.ls)} em` })),
  },
  {
    // C4: metadado de produção na tela (BPM, FPS, resolução, timecode, REC, versão, ©).
    id: 'C4',
    nome: 'metadado de produção',
    avaliar: ({ leitura }) =>
      livres(leitura)
        .filter((b) => (RX.metadado.test(b.texto) && tamanho1080(b, leitura) <= CONTADOR_MAX_PX) || (RX.versao.test(b.texto) && pequeno(b, leitura)))
        .map((bloco) => ({ bloco })),
  },
  {
    // C5: microtexto em fonte mono (o "terminal" de enfeite).
    id: 'C5',
    nome: 'microtexto mono',
    avaliar: ({ leitura }) =>
      livres(leitura)
        .filter((b) => b.mono && pequeno(b, leitura))
        .map((bloco) => ({ bloco })),
  },
  {
    // C6: faixa ou fio de largura cheia no alto ou embaixo, ou rótulos pequenos
    // nas duas pontas da mesma linha (cabeçalho e rodapé de página).
    id: 'C6',
    nome: 'barra de cabeçalho ou rodapé',
    avaliar: ({ leitura, seguinte }) => [...barrasDeBorda(leitura), ...linhasDeBorda(leitura, seguinte)],
  },
  {
    // C7: linha pequena logo acima do título (o "sobretítulo" de slide).
    id: 'C7',
    nome: 'linha pequena sobre título',
    avaliar: ({ leitura, seguinte }) =>
      linhasSobreTitulo(leitura, seguinte).map(({ linha, titulo }) => ({
        bloco: linha,
        chave: `${linha.texto}\u0000${titulo.texto}`,
        caixa: { x0: Math.min(linha.x0, titulo.x0), y0: linha.y0, x1: Math.max(linha.x1, titulo.x1), y1: titulo.y1 },
        nota: `sobre o título "${titulo.texto}"`,
      })),
  },
  {
    // D1: layout de slide (título ancorado à esquerda, com subtítulo, linha
    // sobre ele, cartão ou mídia à direita, ou em várias linhas).
    id: 'D1',
    nome: 'layout de slide',
    avaliar: layoutDeSlide,
  },
  {
    // T1: título digitado letra a letra (ou com cursor de digitação).
    id: 'T1',
    nome: 'título digitado letra a letra',
    avaliar: tituloDigitado,
  },
  {
    // P1: barra de progresso (fina, crescendo ao longo do filme).
    id: 'P1',
    nome: 'barra de progresso',
    avaliarFilme: barrasDeProgresso,
  },
  {
    // V5: cartão de UI genérico (saudação, rótulo · valor, cinza zinc, ponto de status).
    id: 'V5',
    nome: 'cartão de UI genérico',
    avaliar: cartoesGenericos,
  },
]

const r3 = (v) => Math.round(v * 1000) / 1000
const caixaDe = (c) => ({ x0: r3(c.x0), y0: r3(c.y0), x1: r3(c.x1), y1: r3(c.y1) })

/** Posição de uma caixa no quadro, em palavras ("no alto à esquerda"). */
export function posicaoNoQuadro(caixa) {
  const { cx, cy } = centro(caixa)
  const v = cy < 1 / 3 ? 'no alto' : cy > 2 / 3 ? 'embaixo' : 'no meio'
  const h = cx < 1 / 3 ? 'à esquerda' : cx > 2 / 3 ? 'à direita' : 'no centro'
  return v === 'no meio' && h === 'no centro' ? 'no centro' : `${v} ${h}`
}

/**
 * Roda as regras sobre as amostras e junta os achados por regra e chave.
 * @param {Amostra[]} amostras
 * @param {Regra[]} [regras]
 * @returns {Achado[]}
 */
export function avaliarSlide(amostras, regras = REGRAS_DO_SLIDE) {
  /** @type {Map<string, Achado>} */
  const achados = new Map()
  const somar = (regra, achado, instantes) => {
    const alvo = achado.bloco ?? achado.forma
    const texto = achado.texto ?? achado.bloco?.texto ?? achado.forma?.trecho ?? ''
    const chave = `${regra.id}\u0000${achado.chave ?? texto}`
    const antes = achados.get(chave)
    if (antes) {
      const novos = instantes.filter((i) => !antes.instantes.some((j) => j.t === i.t))
      achados.set(chave, { ...antes, instantes: [...antes.instantes, ...novos] })
      return
    }
    const caixa = caixaDe(achado.caixa ?? alvo)
    achados.set(chave, { regra: regra.id, nome: regra.nome, texto, caixa, posicao: posicaoNoQuadro(caixa), ...(achado.nota ? { nota: achado.nota } : {}), instantes })
  }
  for (const regra of regras) {
    for (const a of amostras) for (const achado of regra.avaliar?.(a) ?? []) somar(regra, achado, achado.instantes ?? [{ t: a.t, batida: a.batida }])
    for (const achado of regra.avaliarFilme?.(amostras) ?? []) somar(regra, achado, achado.instantes ?? [])
  }
  return [...achados.values()]
}
