import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { test } from 'node:test'

import { criarProducao, salvarProducao } from '../scripts/lib/state.mjs'

const plugin = path.resolve(import.meta.dirname, '..')
const ler = (arquivo) => JSON.parse(fs.readFileSync(path.join(plugin, arquivo), 'utf8'))

test('o marketplace do Codex oferece o mesmo plugin, versão e skills que o Claude Code', () => {
  const catalogo = ler('../../.agents/plugins/marketplace.json')
  const claude = ler('.claude-plugin/plugin.json')
  const codex = ler('.codex-plugin/plugin.json')
  assert.equal(catalogo.name, ler('../../.claude-plugin/marketplace.json').name)
  const entrada = catalogo.plugins.find(({ name }) => name === claude.name)
  assert.equal(entrada.source.source, 'local')
  assert.equal(path.resolve(plugin, '../..', entrada.source.path), plugin)
  assert.equal(codex.name, claude.name)
  assert.equal(codex.version, claude.version)
  assert.equal(path.resolve(plugin, codex.skills), path.join(plugin, 'skills'))
})

test('as skills localizam os comandos e a rubrica sem depender do PATH ou de um agente registrado', () => {
  for (const nome of ['setup', 'film', 'review', 'narration']) {
    const pasta = path.join(plugin, 'skills', nome)
    const instrucoes = fs.readFileSync(path.join(pasta, 'SKILL.md'), 'utf8')
    assert.ok(instrucoes.includes('../../bin/'), nome)
    for (const [comando] of instrucoes.matchAll(/\bmotion-(?:setup|new-film|production|check)\b/g)) {
      assert.ok(fs.existsSync(path.resolve(pasta, '../../bin', comando)), comando)
    }
    if (nome === 'setup') assert.match(instrucoes, /--agente codex/)
    if (nome === 'review') {
      const revisor = '../../agents/frame-reviewer.md'
      assert.ok(instrucoes.includes(revisor) && fs.existsSync(path.resolve(pasta, revisor)))
    }
  }
})

function hook(evento, cwd, comando) {
  const { hooks } = ler(ler('.codex-plugin/plugin.json').hooks)
  const ferramenta = comando ? 'Bash' : 'startup'
  const grupo = hooks[evento].find(({ matcher }) => new RegExp(matcher).test(ferramenta))
  const entrada = comando ? { tool_name: 'Bash', tool_input: { command: comando } } : { source: 'startup' }
  const resultado = spawnSync('sh', ['-c', grupo.hooks[0].command], {
    env: { PATH: process.env.PATH, PLUGIN_ROOT: plugin, CLAUDE_PROJECT_DIR: plugin },
    input: JSON.stringify({ hook_event_name: evento, cwd, ...entrada }),
    encoding: 'utf8',
    cwd,
  })
  assert.equal(resultado.status, 0, resultado.stderr)
  if (!resultado.stdout) return null
  const { hookSpecificOutput } = JSON.parse(resultado.stdout)
  assert.equal(hookSpecificOutput.hookEventName, evento)
  return hookSpecificOutput
}

test('SessionStart no Codex usa a pasta da sessão e indica os binários do plugin', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion codex-'))
  assert.equal(hook('SessionStart', dir), null)
  salvarProducao(dir, criarProducao({ id: 'demo', em: '2026-12-11' }))
  const { additionalContext } = hook('SessionStart', dir)
  assert.match(additionalContext, /demo: fase briefing/)
  assert.ok(additionalContext.includes(path.join(plugin, 'bin')))
  assert.match(additionalContext, /--agente codex/)
})

test('PreToolUse no Codex nega em vez de devolver ask e deixa comandos comuns passarem', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'motion codex-'))
  salvarProducao(dir, criarProducao({ id: 'demo', em: '2026-12-11' }))
  const antes = (comando) => hook('PreToolUse', dir, comando)
  assert.equal(antes('git status'), null)
  assert.equal(antes('node films/demo/audio/vo.mjs --dry-run'), null)
  assert.match(antes('node films/demo/audio/voice-test.mjs').permissionDecisionReason, /ELEVENLABS_API_KEY/)
  fs.writeFileSync(path.join(dir, '.env'), 'ELEVENLABS_API_KEY=sk_teste\n')
  for (const comando of ['node render.mjs video', 'node films/antigo/render.mjs preview', 'node films/demo/audio/vo.mjs --force']) {
    const saida = antes(comando)
    assert.equal(saida.permissionDecision, 'deny', comando)
    assert.match(saida.permissionDecisionReason, /usuário.*terminal/)
    assert.doesNotMatch(saida.permissionDecisionReason, /sk_teste/)
  }
  assert.equal(antes('node films/demo/render.mjs video').permissionDecision, 'deny')
  assert.equal(antes('node films/demo/audio/vo.mjs'), null)
})
