// A prévia do modo revisão: renderizada de novo a cada verificação, pelo
// próprio renderer do filme, para nunca medir uma prévia velha.
//
//   node films/<id>/render.mjs preview --from 0 --to <DURATION> --tag check --fmt <fmt>
//
// (No kit: 960 px, 30 fps, com o mix quando há audio/mix.wav.) Renderers
// antigos ou adaptados gravam a prévia com outro nome (<tag>.mp4,
// <tag>-<variante>.mp4): sem o arquivo esperado, vale o único MP4 com a
// etiqueta que este render gravou ou reescreveu. Este processo
// chama o renderer direto, sem passar pelo hook de portões: quem confere o
// portão de prévia antes é o motion-check.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'

import { caminhoDaPrevia, renderDoFilme, TAG_DA_PREVIA } from './filme.mjs'

/** Linhas finais do stderr do renderer que entram no motivo de uma falha. */
const LINHAS_DO_ERRO = 6

/** MP4 da pasta de prévias com a etiqueta do motion-check → mtime, para saber o que um render gravou. */
function previasComEtiqueta(pasta) {
  if (!fs.existsSync(pasta)) return new Map()
  return new Map(
    fs.readdirSync(pasta)
      .filter((nome) => nome.startsWith(TAG_DA_PREVIA) && nome.endsWith('.mp4'))
      .map((nome) => [nome, fs.statSync(path.join(pasta, nome)).mtimeMs]),
  )
}

/** Os MP4 com a etiqueta que surgiram ou mudaram entre duas leituras da pasta. */
const gravadasEntre = (antes, depois) => [...depois].filter(([nome, mtime]) => antes.get(nome) !== mtime).map(([nome]) => nome).sort()

/**
 * @typedef {{ ok: true, arquivo: string }} PreviaOk  arquivo: caminho absoluto do MP4
 * @typedef {{ ok: false, motivo: string, comoResolver: string }} PreviaFalhou
 */

/** O comando que renderiza a prévia de um formato, para rodar à mão. */
export const comandoDaPrevia = (id, fmt, duracao) => `node ${renderDoFilme(id).split(path.sep).join('/')} preview --from 0 --to ${duracao} --tag ${TAG_DA_PREVIA} --fmt ${fmt}`

/**
 * Renderiza a prévia do filme inteiro num formato. Nunca lança: um renderer
 * ausente ou que falha volta com o motivo (o filme sai `nao-mediu`).
 * @param {{ estudio: string, id: string, fmt: string, duracao: number, log?: (msg: string) => void }} entrada
 * @returns {PreviaOk|PreviaFalhou}
 */
export function renderizarPrevia({ estudio, id, fmt, duracao, log = () => {} }) {
  const comando = comandoDaPrevia(id, fmt, duracao)
  const render = path.join(estudio, renderDoFilme(id))
  const contrato = 'contrato mínimo: o modo preview com --from, --to, --tag e --fmt'
  if (!fs.existsSync(render)) {
    return { ok: false, motivo: `${renderDoFilme(id)} não existe (${contrato})`, comoResolver: 'filme sem o renderer do kit (antigo ou de outra técnica): mostre o filme ao usuário e registre a liberação dele.' }
  }
  const arquivo = path.join(estudio, caminhoDaPrevia(id, fmt))
  const pasta = path.dirname(arquivo)
  fs.rmSync(arquivo, { force: true })
  const antes = previasComEtiqueta(pasta)
  log(`renderizando a prévia ${fmt}: ${comando}`)
  const r = spawnSync(process.execPath, [render, 'preview', '--from', '0', '--to', String(duracao), '--tag', TAG_DA_PREVIA, '--fmt', fmt], {
    cwd: estudio,
    encoding: 'utf8',
    maxBuffer: 64 * 1024 * 1024,
  })
  const comoResolver = `rode à mão para ver o erro: ${comando}. Se o filme não tem esse modo (${contrato}), mostre-o ao usuário e registre a liberação dele.`
  if (r.error || r.status !== 0) {
    const erro = (r.stderr ?? '').split('\n').map((l) => l.trim()).filter(Boolean).slice(-LINHAS_DO_ERRO).join(' | ')
    return { ok: false, motivo: `o render da prévia falhou (${r.error ? r.error.message : `código ${r.status}`}): ${erro || 'sem mensagem'}`, comoResolver }
  }
  if (fs.existsSync(arquivo)) return { ok: true, arquivo }
  const gravadas = gravadasEntre(antes, previasComEtiqueta(pasta))
  if (gravadas.length === 1) return { ok: true, arquivo: path.join(pasta, gravadas[0]) }
  const relPasta = path.relative(estudio, pasta).split(path.sep).join('/')
  if (gravadas.length > 1) {
    return { ok: false, motivo: `o render da prévia gravou mais de um arquivo com a etiqueta ${TAG_DA_PREVIA} em ${relPasta} (${gravadas.join(', ')}); não dá para saber qual é a do formato ${fmt}`, comoResolver }
  }
  return { ok: false, motivo: `o render da prévia terminou sem gravar ${caminhoDaPrevia(id, fmt)} (nem outro MP4 com a etiqueta ${TAG_DA_PREVIA} em ${relPasta})`, comoResolver }
}
