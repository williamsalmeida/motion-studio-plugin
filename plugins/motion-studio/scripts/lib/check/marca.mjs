// Marca de uma verificação: o que prova que o arquivo atual é o arquivo medido.
// No modo final, é o sha1 do próprio arquivo entregue. (O modo revisão vai somar
// aqui o sha1 dos arquivos do filme e dos assets.)
import crypto from 'node:crypto'
import fs from 'node:fs'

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
