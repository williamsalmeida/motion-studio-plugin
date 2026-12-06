// Marca de uma verificação: o que prova que o que existe agora é o que foi medido.
// - Modo final: o sha1 do próprio arquivo entregue.
// - Modo revisão: o sha1 dos fontes do filme (films/<id>/ e assets/<id>/), sem
//   o registro de produção, os textos em Markdown e as dependências instaladas.
//   Editar uma cena, a timeline ou um asset invalida a verificação; editar o
//   roteiro em Markdown ou o production.json, não.
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'

/**
 * sha1 do arquivo, lido em stream (um MP4 final pode ter centenas de MB).
 * @param {string} arquivo
 * @returns {Promise<string>}
 */
export function sha1DoArquivo(arquivo) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha1')
    fs.createReadStream(arquivo)
      .on('data', (b) => hash.update(b))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')))
  })
}

/**
 * sha1 do arquivo, ou null quando ele não existe.
 * @param {string} arquivo
 * @returns {Promise<string|null>}
 */
export async function marcaDoArquivo(arquivo) {
  return fs.existsSync(arquivo) ? sha1DoArquivo(arquivo) : null
}

/**
 * Fica fora da marca dos fontes: o registro (muda a cada decisão), textos em
 * Markdown (roteiro, notas), dependências instaladas, e o .DS_Store que o Finder
 * cria ao abrir a pasta.
 * @param {string} nome nome do arquivo ou pasta
 * @param {boolean} pasta
 */
const ignorado = (nome, pasta) => (pasta ? nome === 'node_modules' : nome === 'production.json' || nome === '.DS_Store' || nome.toLowerCase().endsWith('.md'))

/**
 * Caminhos (relativos ao estúdio, com /) dos arquivos de uma pasta, em ordem.
 * Segue links simbólicos, sem entrar duas vezes na mesma pasta real.
 * @param {string} estudio
 * @param {string} pasta
 * @param {Set<string>} [vistas]
 * @returns {string[]}
 */
function arquivosDe(estudio, pasta, vistas = new Set()) {
  if (!fs.existsSync(pasta)) return []
  const real = fs.realpathSync(pasta)
  if (vistas.has(real)) return []
  vistas.add(real)
  const saida = []
  for (const nome of fs.readdirSync(pasta).sort()) {
    const caminho = path.join(pasta, nome)
    const stat = fs.statSync(caminho, { throwIfNoEntry: false })
    if (!stat) continue // link quebrado
    if (ignorado(nome, stat.isDirectory())) continue
    if (stat.isDirectory()) saida.push(...arquivosDe(estudio, caminho, vistas))
    else if (stat.isFile()) saida.push(path.relative(estudio, caminho).split(path.sep).join('/'))
  }
  return saida
}

/**
 * Marca dos fontes do filme: sha1 sobre o caminho e o sha1 do conteúdo de cada
 * arquivo de films/<id>/ e assets/<id>/, em ordem de caminho (ver `ignorado`).
 * @param {string} estudio
 * @param {string} id
 * @returns {Promise<string>}
 */
export async function marcaDosFontes(estudio, id) {
  const arquivos = [...arquivosDe(estudio, path.join(estudio, 'films', id)), ...arquivosDe(estudio, path.join(estudio, 'assets', id))]
  const hash = crypto.createHash('sha1')
  for (const rel of arquivos) hash.update(`${rel}\0${await sha1DoArquivo(path.join(estudio, rel))}\n`)
  return hash.digest('hex')
}
