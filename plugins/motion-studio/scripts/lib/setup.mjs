// Setup de uma máquina para o estúdio de motion: o que verificar, o que criar
// e o que instalar. Comandos externos passam por `exec` (injetável nos testes).
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

import { MARKETPLACE_OFICIAL, PLAYWRIGHT_CLI, PLUGINS, SKILLS_CLI, SKILLS_DO_ESTUDIO } from './dependencies.mjs'
import { temChaveElevenLabs } from './env.mjs'

export const PLUGIN = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..')
const MODELO = path.join(PLUGIN, 'workspace')
const NODE_MINIMO = 22
const DESABILITADO = 'instalado, mas desabilitado'

export const AGENTES = {
  claude: {
    nome: 'Claude Code', instalar: 'https://code.claude.com', regras: 'CLAUDE.md',
    pasta: '.claude', skills: 'claude-code', playwright: ['--skills', '--global'],
  },
  codex: {
    nome: 'Codex', instalar: 'https://developers.openai.com/codex/cli/', regras: 'AGENTS.md',
    pasta: '.agents', skills: 'codex', playwright: ['--skills=agents'],
  },
}

/**
 * @typedef {{ status: number|null, stdout: string, stderr: string }} Resultado
 * @typedef {(cmd: string, args: string[], opts?: { cwd?: string, mostrar?: boolean }) => Resultado} Exec
 * @typedef {{ id: string, grupo: string, nome: string, ok: boolean, obrigatorio: boolean, detalhe?: string, corrigir?: string }} Item
 */

/** @type {Exec} */
export function execReal(cmd, args, { cwd, mostrar = false } = {}) {
  const r = spawnSync(cmd, args, { cwd, encoding: 'utf8', stdio: mostrar ? ['ignore', 'inherit', 'inherit'] : 'pipe', env: { ...process.env, DO_NOT_TRACK: '1' } })
  return { status: r.error ? null : r.status, stdout: r.stdout ?? '', stderr: r.stderr ?? (r.error ? String(r.error.message) : '') }
}

const temSkill = (dir, nome) => ['SKILL.md', 'skill.md'].some((f) => fs.existsSync(path.join(dir, nome, f)))

export function skillDisponivel(nome, { home, estudio, agente = 'claude' }) {
  const { pasta } = AGENTES[agente]
  const diretorios = [path.join(home, pasta, 'skills')]
  if (estudio) diretorios.push(path.join(estudio, pasta, 'skills'))
  if (agente === 'codex') diretorios.push(path.join(process.env.CODEX_HOME || path.join(home, '.codex'), 'skills'))
  return diretorios.some((dir) => temSkill(dir, nome))
}

function consultarCodex(exec, args, cwd) {
  const resultado = exec('codex', ['plugin', ...args, '--json'], { cwd })
  if (resultado.status !== 0) return null
  try {
    return JSON.parse(resultado.stdout)
  } catch {
    return null
  }
}

const nomeMarketplace = (plugin) => plugin.id.split('@')[1]

/** Plugins instalados, vistos de dentro do estúdio: Map id → habilitado. */
export function pluginsInstalados(exec, estudio, agente = 'claude') {
  const cwd = estudio && fs.existsSync(estudio) ? estudio : undefined
  if (agente === 'codex') {
    const mapa = new Map()
    for (const nome of new Set(PLUGINS.map(nomeMarketplace))) {
      const lista = consultarCodex(exec, ['list', '--marketplace', nome], cwd)
      if (!Array.isArray(lista?.installed)) return null
      for (const plugin of lista.installed) mapa.set(plugin.pluginId, plugin.enabled === true)
    }
    return mapa
  }
  const r = exec('claude', ['plugin', 'list', '--json'], { cwd })
  if (r.status !== 0) return null
  try {
    const lista = JSON.parse(r.stdout)
    const mapa = new Map()
    for (const p of lista) mapa.set(p.id, Boolean(mapa.get(p.id) || p.enabled || p.projectEnabled))
    return mapa
  } catch {
    return null
  }
}

/** Abre e fecha o Chromium do Playwright do estúdio: é o teste que vale (o headless usa outro binário que o executablePath). */
async function chromiumInstalado(estudio) {
  try {
    const resolvido = createRequire(path.join(estudio, 'package.json')).resolve('playwright')
    // O playwright é CommonJS: importado por ESM, o chromium vem em `default`.
    const mod = await import(pathToFileURL(resolvido).href)
    const browser = await (mod.chromium ?? mod.default.chromium).launch({ timeout: 30_000 })
    await browser.close()
    return true
  } catch {
    return false
  }
}

const playwrightResolve = (estudio) => {
  try {
    createRequire(path.join(estudio, 'package.json')).resolve('playwright')
    return true
  } catch {
    return false
  }
}

/**
 * Checklist da máquina e do estúdio. Não instala nada.
 * @param {{ estudio: string|null, agente?: keyof typeof AGENTES, home?: string, exec?: Exec, versaoNode?: string }} opts
 * @returns {Promise<Item[]>}
 */
export async function verificar({ estudio, agente = 'claude', home = os.homedir(), exec = execReal, versaoNode = process.versions.node }) {
  const ambiente = AGENTES[agente]
  const comandoInstalar = agente === 'codex' ? 'motion-setup instalar --agente codex' : 'motion-setup instalar'
  const tem = (nome) => skillDisponivel(nome, { home, estudio, agente })
  /** @type {Item[]} */
  const itens = []
  const add = (item) => itens.push({ obrigatorio: true, ...item })
  const roda = (cmd, args) => exec(cmd, args).status === 0

  // ---------- máquina ----------
  const major = Number(versaoNode.split('.')[0])
  add({ id: 'node', grupo: 'máquina', nome: `Node ${NODE_MINIMO}+`, ok: major >= NODE_MINIMO, detalhe: `v${versaoNode}`, corrigir: 'instale o Node 22+ (brew install node, ou nvm install 22) e rode o setup de novo' })
  for (const bin of ['ffmpeg', 'ffprobe']) {
    add({ id: bin, grupo: 'máquina', nome: bin, ok: roda(bin, ['-version']), corrigir: `${comandoInstalar} (no macOS usa o Homebrew)` })
  }
  add({ id: agente, grupo: 'máquina', nome: `${ambiente.nome} (CLI ${agente})`, ok: roda(agente, ['--version']), corrigir: `instale o ${ambiente.nome}: ${ambiente.instalar}` })

  // ---------- estúdio ----------
  const temEstudio = Boolean(estudio && fs.existsSync(path.join(estudio, 'films')))
  add({ id: 'estudio', grupo: 'estúdio', nome: 'pasta do estúdio (com films/)', ok: temEstudio, detalhe: estudio ?? '(não encontrado)', corrigir: `${comandoInstalar} --estudio <pasta>` })
  if (temEstudio) {
    add({ id: 'regras', grupo: 'estúdio', nome: `regras em ${ambiente.regras}`, ok: fs.existsSync(path.join(estudio, ambiente.regras)), corrigir: comandoInstalar })
    const esm = (() => {
      try {
        return JSON.parse(fs.readFileSync(path.join(estudio, 'films', 'package.json'), 'utf8')).type === 'module'
      } catch {
        return false
      }
    })()
    add({ id: 'films-esm', grupo: 'estúdio', nome: 'films/ como ESM', ok: esm, corrigir: comandoInstalar })
    const pw = playwrightResolve(estudio)
    add({ id: 'playwright', grupo: 'estúdio', nome: 'playwright no estúdio', ok: pw, corrigir: `${comandoInstalar} (roda npm install)` })
    add({ id: 'chromium', grupo: 'estúdio', nome: 'Chromium do Playwright', ok: pw && (await chromiumInstalado(estudio)), corrigir: `${comandoInstalar} (roda npx playwright install chromium)` })
    const ignore = fs.existsSync(path.join(estudio, '.gitignore')) ? fs.readFileSync(path.join(estudio, '.gitignore'), 'utf8') : ''
    add({ id: 'gitignore', grupo: 'estúdio', nome: '.env fora do git', ok: /^\.env$/m.test(ignore), corrigir: `${comandoInstalar} (completa o .gitignore)` })
    add({ id: 'voz', grupo: 'estúdio', nome: 'chave da ElevenLabs (só para filme narrado)', obrigatorio: false, ok: temChaveElevenLabs(estudio), corrigir: 'quando houver narração: o usuário preenche ELEVENLABS_API_KEY no .env; confira com motion-setup voz' })
  }

  // ---------- plugins e skills ----------
  const plugins = pluginsInstalados(exec, estudio, agente)
  if (!plugins && agente === 'codex') {
    add({ id: 'codex-plugins', grupo: 'plugins', nome: 'não consegui listar os plugins do Codex', ok: false, corrigir: 'confira se o Codex CLI aceita codex plugin list --json' })
  } else {
    for (const plugin of PLUGINS) {
      const porSkill = plugin.skillEquivalente && tem(plugin.skillEquivalente)
      const habilitado = plugins?.get(plugin.id)
      const detalhe = porSkill ? `skill ${plugin.skillEquivalente}` : habilitado === false ? DESABILITADO : undefined
      const ativar = agente === 'codex' ? `habilite ${plugin.id} em /plugins no Codex` : `claude plugin enable ${plugin.id}`
      add({ id: `plugin:${plugin.id}`, grupo: 'plugins', nome: `${plugin.id} (${plugin.para})`, ok: Boolean(porSkill || habilitado), detalhe, corrigir: habilitado === false ? ativar : comandoInstalar })
    }
  }
  for (const s of SKILLS_DO_ESTUDIO) {
    add({ id: `skills:${s.fonte}`, grupo: 'skills', nome: `${s.fonte} (${s.para})`, ok: tem(s.marca), corrigir: temEstudio ? comandoInstalar : `${comandoInstalar} --estudio <pasta>` })
  }
  const cli = roda(PLAYWRIGHT_CLI.binario, ['--version'])
  add({ id: 'playwright-cli', grupo: 'skills', nome: `${PLAYWRIGHT_CLI.binario} + skill (${PLAYWRIGHT_CLI.para})`, ok: cli && tem(PLAYWRIGHT_CLI.skill), detalhe: cli ? undefined : 'binário ausente', corrigir: comandoInstalar })
  return itens
}

/**
 * Cria o que falta no estúdio a partir do modelo, sem sobrescrever nada.
 * @returns {string[]} o que foi feito
 */
export function prepararEstudio(estudio, { agente = 'claude' } = {}) {
  const feito = []
  for (const dir of ['films', 'assets', 'out']) {
    if (!fs.existsSync(path.join(estudio, dir))) {
      fs.mkdirSync(path.join(estudio, dir), { recursive: true })
      feito.push(`criada ${dir}/`)
    }
  }
  const copias = [
    ['package.json', 'package.json'],
    ['films/package.json', 'films/package.json'],
    ['CLAUDE.md', AGENTES[agente].regras],
    ['env.example', '.env.example'],
    ['env.example', '.env'],
  ]
  for (const [de, para] of copias) {
    const destino = path.join(estudio, para)
    if (fs.existsSync(destino)) continue
    fs.copyFileSync(path.join(MODELO, de), destino)
    feito.push(`criado ${para}`)
  }
  // .gitignore: acrescenta só as linhas que faltam.
  const ignore = path.join(estudio, '.gitignore')
  const atual = fs.existsSync(ignore) ? fs.readFileSync(ignore, 'utf8') : ''
  const faltam = fs.readFileSync(path.join(MODELO, 'gitignore'), 'utf8').split('\n').filter((l) => l && !atual.split('\n').includes(l))
  if (faltam.length) {
    fs.writeFileSync(ignore, `${atual}${atual && !atual.endsWith('\n') ? '\n' : ''}${faltam.join('\n')}\n`)
    feito.push(`.gitignore: + ${faltam.join(', ')}`)
  }
  return feito
}

function instalarPluginsCodex({ estudio, exec, passo, antes, manual }) {
  const erro = antes.get('codex-plugins')
  if (erro) {
    manual.push(`${erro.nome}: ${erro.corrigir}`)
    return
  }

  const faltantes = []
  for (const plugin of PLUGINS) {
    const status = antes.get(`plugin:${plugin.id}`)
    if (status.ok) continue
    if (status.detalhe === DESABILITADO) manual.push(status.corrigir)
    else faltantes.push(plugin)
  }
  if (!faltantes.length) return

  const lista = consultarCodex(exec, ['marketplace', 'list'], estudio)
  if (!Array.isArray(lista?.marketplaces)) {
    manual.push('Não consegui listar os marketplaces. Confira codex plugin marketplace list --json.')
    return
  }
  const cadastrados = new Set(lista.marketplaces.map(({ name }) => name))
  for (const [nome, plugins] of Object.entries(Object.groupBy(faltantes, nomeMarketplace))) {
    const fonte = plugins[0].marketplace ?? MARKETPLACE_OFICIAL
    if (!cadastrados.has(nome) && !passo(`marketplace ${fonte}`, 'codex', ['plugin', 'marketplace', 'add', fonte], { cwd: estudio })) continue
    for (const plugin of plugins) passo(`plugin ${plugin.id}`, 'codex', ['plugin', 'add', plugin.id], { cwd: estudio })
  }
}

/**
 * Instala o que a verificação apontou como faltando. Idempotente.
 * @param {{ estudio: string, agente?: keyof typeof AGENTES, home?: string, exec?: Exec, semSistema?: boolean, semClaude?: boolean, log?: (s: string) => void }} opts
 * @returns {Promise<{ feito: string[], manual: string[] }>}
 */
export async function instalar({ estudio, agente = 'claude', home = os.homedir(), exec = execReal, semSistema = false, semClaude = false, log = () => {} }) {
  const ambiente = AGENTES[agente]
  const feito = []
  const manual = []
  const passo = (titulo, cmd, args, opts) => {
    log(`→ ${titulo}`)
    const r = exec(cmd, args, { mostrar: true, ...opts })
    if (r.status === 0) feito.push(titulo)
    else manual.push(`${titulo}: falhou (${cmd} ${args.join(' ')}). ${r.stderr.trim().split('\n').at(-1) ?? ''}`.trim())
    return r.status === 0
  }
  const antes = new Map((await verificar({ estudio, agente, home, exec })).map((item) => [item.id, item]))
  const falta = (id) => antes.get(id) && !antes.get(id).ok

  if (falta('node')) {
    manual.push(`Node ${NODE_MINIMO}+ é preciso (${antes.get('node').detalhe}): ${antes.get('node').corrigir}`)
    return { feito, manual }
  }

  // ---------- máquina ----------
  if (falta('ffmpeg') || falta('ffprobe')) {
    if (semSistema) manual.push('ffmpeg: instale o ffmpeg (inclui o ffprobe)')
    else if (process.platform === 'darwin' && exec('brew', ['--version']).status === 0) passo('ffmpeg (Homebrew)', 'brew', ['install', 'ffmpeg'])
    else if (process.platform === 'darwin') manual.push('ffmpeg: instale o Homebrew (https://brew.sh) e rode brew install ffmpeg')
    else manual.push('ffmpeg: rode `sudo apt-get install -y ffmpeg` (ou o gerenciador da sua distribuição)')
  }

  // ---------- estúdio ----------
  feito.push(...prepararEstudio(estudio, { agente }))
  if (!playwrightResolve(estudio)) passo('dependências do estúdio (npm install)', 'npm', ['install', '--no-fund', '--no-audit'], { cwd: estudio })
  if (!(await chromiumInstalado(estudio))) passo('Chromium do Playwright', 'npx', ['playwright', 'install', 'chromium'], { cwd: estudio })
  for (const s of SKILLS_DO_ESTUDIO) {
    if (falta(`skills:${s.fonte}`)) passo(`skills ${s.fonte} no estúdio`, 'npx', ['-y', SKILLS_CLI, 'add', s.fonte, '-a', ambiente.skills, '--skill', '*', '-y'], { cwd: estudio })
  }

  // ---------- playwright-cli ----------
  if (falta('playwright-cli')) {
    if (exec(PLAYWRIGHT_CLI.binario, ['--version']).status !== 0) passo(`${PLAYWRIGHT_CLI.pacote} (npm global)`, 'npm', ['install', '-g', `${PLAYWRIGHT_CLI.pacote}@latest`])
    if (!skillDisponivel(PLAYWRIGHT_CLI.skill, { home, estudio, agente })) passo('skill playwright-cli', PLAYWRIGHT_CLI.binario, ['install', ...ambiente.playwright], { cwd: estudio })
  }

  // ---------- plugins ----------
  if (agente === 'codex') {
    instalarPluginsCodex({ estudio, exec, passo, antes, manual })
  } else if (semClaude) {
    for (const p of PLUGINS) if (falta(`plugin:${p.id}`)) manual.push(`plugin ${p.id}: claude plugin install ${p.id}`)
  } else {
    for (const p of PLUGINS) {
      if (!falta(`plugin:${p.id}`)) continue
      if (antes.get(`plugin:${p.id}`).detalhe === DESABILITADO) {
        passo(`habilitar ${p.id}`, 'claude', ['plugin', 'enable', p.id])
        continue
      }
      if (p.marketplace) passo(`marketplace ${p.marketplace}`, 'claude', ['plugin', 'marketplace', 'add', p.marketplace])
      passo(`plugin ${p.id}`, 'claude', ['plugin', 'install', p.id])
    }
  }
  return { feito, manual }
}

/**
 * Confere a chave da ElevenLabs na API (só leitura: assinatura e cota).
 * @returns {Promise<{ estado: 'ok'|'sem-permissao'|'invalida'|'erro', texto: string }>}
 */
export async function conferirChave(chave, { fetchImpl = fetch } = {}) {
  try {
    const res = await fetchImpl('https://api.elevenlabs.io/v1/user/subscription', { headers: { 'xi-api-key': chave }, signal: AbortSignal.timeout(15_000) })
    const corpo = await res.json().catch(() => ({}))
    if (res.ok) {
      const resta = corpo.character_limit - corpo.character_count
      const renova = corpo.next_character_count_reset_unix ? new Date(corpo.next_character_count_reset_unix * 1000).toISOString().slice(0, 10) : '?'
      return { estado: 'ok', texto: `chave ok · plano ${corpo.tier} · ${corpo.character_count}/${corpo.character_limit} caracteres usados (restam ${resta}) · renova em ${renova}` }
    }
    const status = corpo?.detail?.status
    if (status === 'missing_permissions') return { estado: 'sem-permissao', texto: 'chave presente, mas sem a permissão "User: read": não dá para ver a cota. A geração de voz pode funcionar.' }
    if (res.status === 401) return { estado: 'invalida', texto: 'a ElevenLabs recusou a chave (401). Peça ao usuário para conferir o valor no .env.' }
    return { estado: 'erro', texto: `ElevenLabs respondeu HTTP ${res.status}` }
  } catch (error) {
    return { estado: 'erro', texto: `não consegui falar com a ElevenLabs: ${error instanceof Error ? error.message : error}` }
  }
}
