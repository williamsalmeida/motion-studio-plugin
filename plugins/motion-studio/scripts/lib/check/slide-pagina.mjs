// Leitura da página do filme para o verificador de slide (porta de
// `window.__lintScan` de `scripts/lint.mjs` do motionmaxxing; ver
// LICENSES.md). Abre films/<id>/index.html?fmt=<fmt> no tamanho do formato,
// espera window.__ready (ou window.__error), e em cada instante chama
// window.seek(t), espera dois quadros pintados e lê textos e formas visíveis.
// O formato da leitura está em slide-regras.mjs (Leitura, Bloco, Forma).
//
// Marcas que o filme usa para isentar texto das regras de rótulo e layout:
// - data-ui: UI do produto redesenhada em DOM (data-ui="captured": captura);
// - data-legenda: legenda da narração (o kit marca as dele).
// Elementos marcados contam como superfície, como os cartões que a extração acha.

/**
 * Roda no navegador (o Playwright serializa a função: nada de fora dela).
 * Devolve a leitura do quadro pintado agora.
 * @returns {import('./slide-regras.mjs').Leitura}
 */
export function lerQuadro() {
  const W = innerWidth
  const H = innerHeight
  // Ids estáveis entre leituras: o mesmo elemento mantém o id (séries, como a barra que cresce).
  const ids = (window.__slideIds ??= { mapa: new WeakMap(), n: 0 })
  const id = (e) => {
    if (!ids.mapa.has(e)) ids.mapa.set(e, ++ids.n)
    return ids.mapa.get(e)
  }
  const cs = (e) => getComputedStyle(e)
  const rgba = (c) => {
    let m = /^rgba?\(([^)]+)\)/.exec(c || '')
    if (m) {
      const p = m[1].split(/[ ,/]+/).filter(Boolean).map(parseFloat)
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1]
    }
    m = /^color\(srgb ([^)]+)\)/.exec(c || '')
    if (m) {
      const p = m[1].split(/[ /]+/).filter(Boolean).map(parseFloat)
      return [p[0] * 255, p[1] * 255, p[2] * 255, p.length > 3 ? p[3] : 1]
    }
    return [0, 0, 0, 0]
  }
  const trecho = (e, txt) => {
    const cls = (typeof e.className === 'string' ? e.className : '').trim().split(/\s+/).filter(Boolean).slice(0, 2).join('.')
    return `<${e.tagName.toLowerCase()}${e.id ? `#${e.id}` : ''}${cls ? `.${cls}` : ''}>${txt ? ` ${JSON.stringify(txt.slice(0, 40))}` : ''}`
  }
  const escondido = (e) => {
    for (let n = e; n && n !== document.body; n = n.parentElement) if (cs(n).display === 'none') return true
    return false
  }
  const opacidade = (e) => {
    let o = 1
    for (let n = e; n && n.nodeType === 1; n = n.parentElement) o *= parseFloat(cs(n).opacity)
    return o
  }
  // Fração do retângulo que sobra depois do recorte pelo quadro e pelo overflow dos ancestrais.
  const fracaoVisivel = (e, r) => {
    let x0 = r.left
    let y0 = r.top
    let x1 = r.right
    let y1 = r.bottom
    const a0 = Math.max(1, (x1 - x0) * (y1 - y0))
    x0 = Math.max(x0, 0)
    y0 = Math.max(y0, 0)
    x1 = Math.min(x1, W)
    y1 = Math.min(y1, H)
    for (let n = e.parentElement; n && n !== document.documentElement; n = n.parentElement) {
      const s = cs(n)
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue
      const q = n.getBoundingClientRect()
      x0 = Math.max(x0, q.left)
      y0 = Math.max(y0, q.top)
      x1 = Math.min(x1, q.right)
      y1 = Math.min(y1, q.bottom)
    }
    return x1 <= x0 || y1 <= y0 ? 0 : ((x1 - x0) * (y1 - y0)) / a0
  }
  const marcaDe = (e) => (!e?.closest ? null : e.closest('[data-legenda]') ? 'legenda' : e.closest('[data-ui]') ? 'ui' : null)
  // Superfície: marcada (data-ui, data-legenda) ou um cartão (fundo, canto arredondado, 2,5 % do quadro ou mais).
  const cacheSuperficie = new Map()
  const ehSuperficie = (a) => {
    if (cacheSuperficie.has(a)) return cacheSuperficie.get(a)
    let res = false
    if (a.hasAttribute && (a.hasAttribute('data-ui') || a.hasAttribute('data-legenda'))) res = true
    else if (a !== document.body && a !== document.documentElement) {
      const s = cs(a)
      const preenchido = rgba(s.backgroundColor)[3] >= 0.3 || (s.backgroundImage && s.backgroundImage !== 'none')
      const rad = s.borderTopLeftRadius || '0px'
      const raio = rad.endsWith('%') ? parseFloat(rad) * 3 : parseFloat(rad)
      if (preenchido && raio >= 6) {
        const r = a.getBoundingClientRect()
        const area = (r.width * r.height) / (W * H)
        const cheio = r.width >= 0.9 * W && r.height >= 0.9 * H
        const cy = (r.top + r.bottom) / 2 / H
        const barra = r.width >= 0.6 * W && r.height <= 0.14 * H && (cy < 0.12 || cy > 0.88)
        res = area >= 0.025 && !cheio && !barra
      }
    }
    cacheSuperficie.set(a, res)
    return res
  }
  const superficieDe = (e) => {
    for (let n = e; n && n !== document.body; n = n.parentElement) if (ehSuperficie(n)) return n
    return null
  }

  // Nós de texto visíveis agrupados pelo ancestral de bloco mais próximo.
  function agruparTextos() {
    const grupos = new Map()
    const tw = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    for (let n = tw.nextNode(); n; n = tw.nextNode()) {
      const p = n.parentElement
      if (!p || /^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|TITLE)$/.test(p.tagName)) continue
      const txt = n.textContent.replace(/\s+/g, ' ').trim()
      if (!txt) continue
      if (escondido(p) || cs(p).visibility === 'hidden' || opacidade(p) < 0.05) continue
      const rg = document.createRange()
      rg.selectNodeContents(n)
      const rs = [...rg.getClientRects()].filter((q) => q.width > 0.5 && q.height > 0.5)
      if (!rs.length) continue
      let x0 = 1e9
      let y0 = 1e9
      let x1 = -1e9
      let y1 = -1e9
      for (const q of rs) {
        x0 = Math.min(x0, q.left)
        y0 = Math.min(y0, q.top)
        x1 = Math.max(x1, q.right)
        y1 = Math.max(y1, q.bottom)
      }
      if (x1 < 0 || x0 > W || y1 < 0 || y0 > H) continue
      if (fracaoVisivel(p, { left: x0, top: y0, right: x1, bottom: y1 }) < 0.5) continue
      let c = p
      while (c.parentElement && c !== document.body && /^(inline|contents)/.test(cs(c).display)) c = c.parentElement
      const g = grupos.get(c) ?? { partes: [], x0: 1e9, y0: 1e9, x1: -1e9, y1: -1e9, topos: new Set(), maior: null }
      g.partes.push(txt)
      g.x0 = Math.min(g.x0, x0)
      g.y0 = Math.min(g.y0, y0)
      g.x1 = Math.max(g.x1, x1)
      g.y1 = Math.max(g.y1, y1)
      for (const q of rs) g.topos.add(Math.round(q.top / 4))
      if (!g.maior || txt.length > g.maior.len) g.maior = { len: txt.length, p }
      grupos.set(c, g)
    }
    return grupos
  }

  // Um bloco de texto da leitura a partir de um grupo (null se o texto some depois de limpo).
  function blocoDe(c, g) {
    const texto = g.partes.join(' ').replace(/\s+([.,;:!?])/g, '$1').trim()
    if (!texto) return null
    const p = g.maior.p
    const s = cs(p)
    const fonte = parseFloat(s.fontSize) || 16
    const ls = s.letterSpacing === 'normal' ? 0 : parseFloat(s.letterSpacing) || 0
    const letras = texto.replace(/[^\p{L}]/gu, '')
    const sf = superficieDe(c)
    const cor = rgba(s.color)
    return {
      id: id(c),
      texto: texto.slice(0, 120),
      x0: g.x0 / W,
      y0: g.y0 / H,
      x1: g.x1 / W,
      y1: g.y1 / H,
      fs: fonte / H,
      ls: ls / fonte,
      caixaAlta: s.textTransform === 'uppercase' || (letras.length >= 3 && letras === letras.toUpperCase() && letras !== letras.toLowerCase()),
      mono: /mono|menlo|courier|consolas/i.test(s.fontFamily),
      peso: Number(s.fontWeight) || 400,
      cor: [Math.round(cor[0]), Math.round(cor[1]), Math.round(cor[2]), Number((cor[3] * opacidade(p)).toFixed(2))],
      alinhamento: cs(c).textAlign,
      linhas: g.topos.size,
      superficie: sf ? id(sf) : 0,
      capturada: Boolean(sf?.closest('[data-ui="captured"]')),
      marca: marcaDe(c),
      trecho: trecho(c, texto),
    }
  }

  // Formas: caixas com fundo ou borda, mídia, pontos; e as superfícies entre elas.
  function lerFormas() {
    const formas = []
    const superficies = []
    for (const e of document.body.querySelectorAll('*')) {
      const tag = e.tagName.toLowerCase()
      if (e.closest('svg') && tag !== 'svg') continue
      if (/^(script|style|noscript|template|br|source|track|link|meta)$/.test(tag)) continue
      if (escondido(e)) continue
      const s = cs(e)
      if (s.visibility === 'hidden' && !/^(svg|img|video|canvas)$/.test(tag)) continue
      const r = e.getBoundingClientRect()
      if (r.width < 1 || r.height < 1 || r.right < 0 || r.left > W || r.bottom < 0 || r.top > H) continue
      const op = opacidade(e)
      if (op < 0.05) continue
      const fundo = rgba(s.backgroundColor)
      const midia = /^(img|video|canvas|svg|picture|iframe)$/.test(tag) || Boolean(s.backgroundImage && /url\(/.test(s.backgroundImage))
      const bordas = [s.borderTopWidth, s.borderBottomWidth].map((v) => parseFloat(v) || 0)
      const preenchida = fundo[3] * op >= 0.05 || Boolean(s.backgroundImage && s.backgroundImage !== 'none')
      const borda = (bordas[0] >= 1 || bordas[1] >= 1) && rgba(s.borderTopColor)[3] > 0.05
      if (!preenchida && !midia && !borda) continue
      const rad = s.borderTopLeftRadius || '0px'
      const raio = rad.endsWith('%') ? parseFloat(rad) : (parseFloat(rad) / Math.max(1, Math.min(r.width, r.height))) * 100
      const sf = superficieDe(e.parentElement || e)
      const propria = ehSuperficie(e)
      formas.push({
        id: id(e),
        tag,
        trecho: trecho(e),
        x0: r.left / W,
        y0: r.top / H,
        x1: r.right / W,
        y1: r.bottom / H,
        w: r.width,
        h: r.height,
        preenchida,
        alfa: Number((fundo[3] * op).toFixed(2)),
        fundo: fundo.slice(0, 3).map(Math.round),
        borda,
        midia,
        raioPct: Math.round(raio),
        superficie: sf ? id(sf) : 0,
        propriaSuperficie: propria,
        marca: marcaDe(e),
      })
      if (propria) superficies.push({ id: id(e), x0: r.left / W, y0: r.top / H, x1: r.right / W, y1: r.bottom / H })
      if (formas.length > 2500) break
    }
    return { formas, superficies }
  }

  const blocos = [...agruparTextos()].map(([c, g]) => blocoDe(c, g)).filter(Boolean)
  const { formas, superficies } = lerFormas()
  return { W, H, blocos, formas, superficies }
}

/**
 * Abre a página do filme num formato e lê cada instante e a leitura seguinte.
 * Lança se a página falha no setup (window.__error) ou não fica pronta.
 * @param {{ navegador: import('./navegador.mjs').Navegador, base: string, id: string, fmt: string, W: number, H: number, instantes: Array<{ t: number, batida: number|null, tSeguinte: number }> }} entrada
 * @returns {Promise<{ amostras: import('./slide-regras.mjs').Amostra[], imagensQuebradas: string[] }>}
 *   imagensQuebradas: endereços das imagens da página que não decodificaram
 */
export async function lerAmostras({ navegador, base, id, fmt, W, H, instantes }) {
  const pagina = await navegador.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })
  try {
    await pagina.goto(`${base}/films/${encodeURIComponent(id)}/index.html?fmt=${encodeURIComponent(fmt)}`)
    await pagina.waitForFunction(() => window.__ready || window.__error, null, { timeout: 60_000 })
    const erro = await pagina.evaluate(() => window.__error)
    if (erro) throw new Error(`a página do filme falhou no setup (${fmt}): ${erro}`)
    if (!(await pagina.evaluate(() => typeof window.seek === 'function'))) throw new Error('a página do filme não expõe window.seek(t) (contrato do kit)')
    // Uma imagem que não decodifica não impede ler o texto, mas o texto sobre
    // ela foi lido sem ela: guarda quais foram, para o relatório.
    const imagensQuebradas = await pagina.evaluate(async () => {
      await document.fonts.ready
      const imagens = [...document.images]
      const decodificadas = await Promise.allSettled(imagens.map((i) => i.decode()))
      return imagens.filter((_, k) => decodificadas[k].status === 'rejected').map((i) => i.currentSrc || i.src)
    })
    // seek(t) e dois quadros pintados antes de ler, como o frameAt do render.mjs.
    const ler = async (t) => {
      await pagina.evaluate(async (tempo) => {
        window.seek(tempo)
        await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)))
      }, t)
      return pagina.evaluate(lerQuadro)
    }
    const amostras = []
    for (const { t, batida, tSeguinte } of instantes) {
      const leitura = await ler(t)
      const seguinte = await ler(tSeguinte)
      amostras.push({ t, batida, leitura, tSeguinte, seguinte })
    }
    return { amostras, imagensQuebradas }
  } finally {
    await pagina.close()
  }
}
