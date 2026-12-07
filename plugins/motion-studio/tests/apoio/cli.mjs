// Apoio dos testes que rodam os binários do plugin num estúdio temporário.
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

/** Pasta dos binários do plugin. */
export const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', '..', 'bin')

/** Roda um binário do plugin com o Node atual, na pasta `cwd`. */
export const run = (bin, args, cwd, env = process.env) => spawnSync(process.execPath, [path.join(BIN, bin), ...args], { cwd, encoding: 'utf8', env })

/** ffmpeg ou ffprobe faltando no PATH (as medições precisam dos dois). */
export const SEM_FFMPEG = spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0

/** Para o `skip` de testes que precisam do ffmpeg: o motivo, ou false. */
export const PULAR_SEM_FFMPEG = SEM_FFMPEG && 'ffmpeg/ffprobe ausente'

/** O production.json gravado de um filme do estúdio. */
export const producao = (dir, id = 'demo') => JSON.parse(fs.readFileSync(path.join(dir, 'films', id, 'production.json'), 'utf8'))
