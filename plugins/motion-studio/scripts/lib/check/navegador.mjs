// O Chromium do Playwright do estúdio (o plugin não tem dependências npm: o
// Playwright mora em <estudio>/node_modules, como para o render.mjs do kit) e
// um servidor estático local, só leitura, preso à raiz do estúdio.
import fs from 'node:fs'
import http from 'node:http'
import { createRequire } from 'node:module'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const INSTALAR = 'motion-setup instalar (ou, na pasta do estúdio: npm install playwright && npx playwright install chromium)'

/**
 * O que o motion-check usa do Playwright (um recorte de Page e Browser).
 * @typedef {{
 *   goto: (url: string) => Promise<unknown>,
 *   waitForFunction: (fn: () => unknown, arg: unknown, opcoes: { timeout: number }) => Promise<unknown>,
 *   evaluate: <T, A>(fn: (arg: A) => T | Promise<T>, arg?: A) => Promise<T>,
 *   close: () => Promise<void>,
 * }} Pagina
 * @typedef {{
 *   newPage: (opcoes: { viewport: { width: number, height: number }, deviceScaleFactor: number }) => Promise<Pagina>,
 *   close: () => Promise<void>,
 * }} Navegador
 * @typedef {{ ok: true, navegador: Navegador }} NavegadorOk
 * @typedef {{ ok: false, motivo: string, comoResolver: string }} NavegadorAusente
 */

/**
 * Abre o Chromium do Playwright do estúdio. Nunca lança: sem Playwright, volta
 * com o motivo e o comando de instalação.
 * @param {string} estudio
 * @returns {Promise<NavegadorOk|NavegadorAusente>}
 */
export async function abrirNavegador(estudio) {
  let resolvido
  try {
    resolvido = createRequire(path.join(estudio, 'package.json')).resolve('playwright')
  } catch {
    return { ok: false, motivo: `o Playwright não está no estúdio (${path.join(estudio, 'node_modules')})`, comoResolver: `instale: ${INSTALAR}` }
  }
  try {
    // O playwright é CommonJS: importado por ESM, o chromium vem em `default`.
    const mod = await import(pathToFileURL(resolvido).href)
    const navegador = await (mod.chromium ?? mod.default.chromium).launch({ timeout: 30_000, args: ['--font-render-hinting=none', '--disable-lcd-text'] })
    return { ok: true, navegador }
  } catch (error) {
    const msg = error instanceof Error ? error.message.split('\n')[0] : String(error)
    return { ok: false, motivo: `o Chromium do Playwright não abre: ${msg}`, comoResolver: `instale o navegador: ${INSTALAR}` }
  }
}

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wav': 'audio/wav',
}

/**
 * Serve a raiz do estúdio em 127.0.0.1 numa porta livre (como o render.mjs do
 * kit). Fora da raiz, inexistente ou pasta: 404. Rejeita se a porta não abre.
 * @param {string} estudio
 * @param {{ porta?: number }} [opcoes] porta: 0 (padrão) pede uma livre ao sistema
 * @returns {Promise<{ base: string, fechar: () => Promise<void> }>}
 */
export async function servirEstudio(estudio, { porta = 0 } = {}) {
  const raiz = path.resolve(estudio)
  const servidor = http.createServer((req, res) => {
    let arquivo
    try {
      arquivo = path.resolve(raiz, `.${decodeURIComponent(new URL(req.url ?? '/', 'http://localhost').pathname)}`)
    } catch {
      res.writeHead(400).end()
      return
    }
    if (!arquivo.startsWith(raiz + path.sep) || !fs.existsSync(arquivo) || fs.statSync(arquivo).isDirectory()) {
      res.writeHead(404).end()
      return
    }
    res.writeHead(200, { 'content-type': MIME[path.extname(arquivo)] ?? 'application/octet-stream', 'cache-control': 'no-store' })
    fs.createReadStream(arquivo).pipe(res)
  })
  await new Promise((resolve, reject) => {
    servidor.once('error', (error) => reject(new Error(`não consegui servir o estúdio em 127.0.0.1:${porta}: ${error.message}`)))
    servidor.listen(porta, '127.0.0.1', resolve)
  })
  return {
    base: `http://127.0.0.1:${servidor.address().port}`,
    fechar: () =>
      new Promise((resolve) => {
        servidor.close(() => resolve())
        servidor.closeAllConnections()
      }),
  }
}
