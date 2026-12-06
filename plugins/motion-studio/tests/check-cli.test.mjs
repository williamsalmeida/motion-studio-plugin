// motion-check --final de ponta a ponta: um estúdio temporário, vídeos gerados
// pelo ffmpeg e os binários reais do plugin. Pula se o ffmpeg faltar.
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { describe, test } from 'node:test'
import { fileURLToPath } from 'node:url'

import { decisoesDa } from '../scripts/lib/catalog.mjs'
import { aprovar, criarProducao, decidir, salvarProducao } from '../scripts/lib/state.mjs'
import { aprovarFase } from './apoio/producao.mjs'

const BIN = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'bin')
const run = (bin, args, cwd, env = process.env) => spawnSync(process.execPath, [path.join(BIN, bin), ...args], { cwd, encoding: 'utf8', env })
const SEM_FFMPEG = spawnSync('ffmpeg', ['-version']).status !== 0 || spawnSync('ffprobe', ['-version']).status !== 0
const skip = SEM_FFMPEG && 'ffmpeg/ffprobe ausente'

const W = 320
const H = 180
const FPS = 30
const DUR = 3
const EM = '2026-12-06 10:00'

/** Estúdio com o filme `demo` no animatic aprovado e uma timeline mínima (3 s, 30 fps). */
function estudio({ formatos = { '16x9': { W, H } }, timeline } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'estudio-check-'))
  const film = path.join(dir, 'films', 'demo')
  fs.mkdirSync(film, { recursive: true })
  fs.writeFileSync(path.join(dir, 'films', 'package.json'), '{ "type": "module" }\n')
  fs.writeFileSync(
    path.join(film, 'timeline.js'),
    timeline ?? `export const FPS = ${FPS}\nexport const DURATION = ${DUR}\nexport const FORMATS = ${JSON.stringify(formatos)}\n`,
  )
  const responder = (e, fase) => decisoesDa(fase, false).reduce((x, d) => decidir(x, { chave: d.chave, valor: d.chave === 'narracao' ? 'sem narração' : `valor de ${d.chave}`, em: EM }), e)
  const estado = ['briefing', 'roteiro', 'estilo', 'animatic'].reduce((e, fase) => aprovarFase(responder(e, fase), { fase, nota: 'ok', em: EM }), criarProducao({ id: 'demo', em: EM }))
  salvarProducao(dir, estado)
  fs.mkdirSync(path.join(dir, 'out', 'demo'), { recursive: true })
  return dir
}

const producao = (dir) => JSON.parse(fs.readFileSync(path.join(dir, 'films', 'demo', 'production.json'), 'utf8'))
const sha1 = (file) => crypto.createHash('sha1').update(fs.readFileSync(file)).digest('hex')

/**
 * Gera um vídeo de teste.
 * @param {string} arquivo
 * @param {{ video?: string, duracao?: number, audio?: boolean, ganho?: number, cor?: 'bt709'|'bt601', tom?: number, w?: number, h?: number }} o
 *   video: grafo lavfi que termina num stream de vídeo (padrão: testsrc2 em movimento)
 */
function gerar(arquivo, { video, duracao = DUR, audio = true, ganho = 7.8, cor = 'bt709', tom = 440, w = W, h = H } = {}) {
  const src = (d) => `testsrc2=s=${w}x${h}:r=${FPS}:d=${d}`
  const matriz = cor === 'bt709' ? 'scale=out_color_matrix=bt709:out_range=tv,setparams=color_primaries=bt709:color_trc=bt709:colorspace=bt709' : 'scale=out_color_matrix=bt601:out_range=tv,setparams=color_primaries=bt470bg:color_trc=smpte170m:colorspace=bt470bg'
  const grafo = `${video ?? src(duracao)},${matriz}[v]`
  const args = ['-v', 'error', '-y', '-filter_complex', grafo]
  if (audio) args.push('-f', 'lavfi', '-i', `sine=f=${tom}:d=${duracao},volume=${ganho}dB`)
  args.push('-map', '[v]', ...(audio ? ['-map', '0:a', '-c:a', 'aac'] : []), '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-t', String(duracao), arquivo)
  const r = spawnSync('ffmpeg', args, { encoding: 'utf8' })
  assert.equal(r.status, 0, r.stderr)
  return arquivo
}
const mp4 = (dir, fmt = '16x9') => path.join(dir, 'out', 'demo', `demo-${fmt}.mp4`)
const check = (dir, ...args) => run('motion-check', ['demo', '--final', ...args], dir)

describe('motion-check --final', { skip }, () => {
  test('vídeo bom: sai 0, grava a verificação com marca, arquivo, medições e relatório, e o render conclui', () => {
    const dir = estudio()
    gerar(mp4(dir))
    const r = check(dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /16x9/)
    assert.match(r.stdout, /video\s+ok/)

    const v = producao(dir).verificacoes.final
    assert.equal(v.perfil, 'filme')
    const f = v.formatos['16x9']
    assert.equal(f.marca, sha1(mp4(dir)))
    assert.equal(f.arquivo, 'out/demo/demo-16x9.mp4')
    assert.deepEqual(Object.keys(f.medicoes).sort(), ['final', 'vazios', 'video'])
    assert.equal(f.medicoes.video.estado, 'ok')
    assert.equal(f.medicoes.vazios.estado, 'ok')
    assert.ok(['ok', 'aviso'].includes(f.medicoes.final.estado))
    const rel = JSON.parse(fs.readFileSync(path.join(dir, f.relatorio), 'utf8'))
    assert.equal(rel.formato, '16x9')
    assert.equal(rel.medicoes.video.numeros.largura, W)
    assert.ok(rel.medicoes.video.numeros.pico <= -1.5, `pico ${rel.medicoes.video.numeros.pico}`)
    assert.match(r.stdout, /pico -\d+,\d dBTP/)

    const c = run('motion-production', ['concluir', 'demo', 'render'], dir)
    assert.equal(c.status, 0, c.stderr)
    assert.match(c.stdout, /concluído render/)
  })

  test('tela preta no meio: vazios falha, diz onde, e concluir render recusa', () => {
    const dir = estudio()
    const s = (d) => `testsrc2=s=${W}x${H}:r=${FPS}:d=${d}`
    gerar(mp4(dir), { video: `${s(1)}[a];color=black:s=${W}x${H}:r=${FPS}:d=1[b];${s(1)}[c];[a][b][c]concat=n=3:v=1:a=0` })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /vazios\s+falha.*1,00–2,00 s/)
    assert.match(r.stdout, /como resolver/)
    assert.equal(producao(dir).verificacoes.final.formatos['16x9'].medicoes.vazios.estado, 'falha')

    const c = run('motion-production', ['concluir', 'demo', 'render'], dir)
    assert.equal(c.status, 1)
    assert.match(c.stderr, /16x9: vazios falha/)
    assert.match(c.stderr, /motion-check demo --final/)
  })

  test('com BEAT na timeline, o "onde" das que bloqueiam vem também em batidas', () => {
    const dir = estudio({ timeline: `export const FPS = ${FPS}\nexport const BEAT = 0.5\nexport const DURATION = ${DUR}\nexport const FORMATS = ${JSON.stringify({ '16x9': { W, H } })}\n` })
    const s = (d) => `testsrc2=s=${W}x${H}:r=${FPS}:d=${d}`
    gerar(mp4(dir), { video: `${s(1)}[a];color=black:s=${W}x${H}:r=${FPS}:d=1[b];${s(1)}[c];[a][b][c]concat=n=3:v=1:a=0` })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /vazios\s+falha.*1,00–2,00 s \(b2,0–b4,0\)/)
    const rel = JSON.parse(fs.readFileSync(path.join(dir, 'out', 'demo', 'check', 'final-16x9.json'), 'utf8'))
    assert.deepEqual(rel.medicoes.vazios.onde, [{ de: 1, ate: 2, batidas: [2, 4] }])
  })

  test('imagem parada no fim: final falha', () => {
    const dir = estudio()
    gerar(mp4(dir), { video: `testsrc2=s=${W}x${H}:r=${FPS}:d=1,tpad=stop_mode=clone:stop_duration=2` })
    const r = check(dir)
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /final\s+falha.*parado/)
  })

  const ruins = [
    ['duração errada', { duracao: 2 }, /duração 2,00 s/],
    ['sem áudio', { audio: false }, /sem áudio/],
    ['cor errada', { cor: 'bt601' }, /bt709/],
    ['loudness errada', { ganho: -4 }, /loudness -25/],
    ['tamanho errado', { w: 640, h: 360 }, /640×360/],
  ]
  for (const [nome, opcoes, mensagem] of ruins) {
    test(`${nome}: vídeo falha`, () => {
      const dir = estudio()
      gerar(mp4(dir), opcoes)
      const r = check(dir)
      assert.equal(r.status, 1, r.stdout + r.stderr)
      assert.match(r.stdout, /video\s+falha/)
      assert.match(r.stdout, mensagem)
    })
  }

  test('--mudo aceita um filme sem áudio de propósito', () => {
    const dir = estudio()
    gerar(mp4(dir), { audio: false })
    const r = check(dir, '--mudo')
    assert.equal(r.status, 0, r.stdout + r.stderr)
  })

  test('MP4 refeito depois da verificação: concluir render recusa até verificar de novo', () => {
    const dir = estudio()
    gerar(mp4(dir))
    assert.equal(check(dir).status, 0)
    gerar(mp4(dir), { tom: 660 })
    const c = run('motion-production', ['concluir', 'demo', 'render'], dir)
    assert.equal(c.status, 1)
    assert.match(c.stderr, /16x9: o arquivo mudou depois da verificação/)
    assert.equal(check(dir).status, 0)
    assert.equal(run('motion-production', ['concluir', 'demo', 'render'], dir).status, 0)
  })

  test('--arquivo mede o arquivo indicado e a conclusão confere esse arquivo', () => {
    const dir = estudio()
    const entrega = gerar(path.join(dir, 'entrega.mp4'))
    const r = check(dir, '--arquivo', 'entrega.mp4')
    assert.equal(r.status, 0, r.stdout + r.stderr)
    const f = producao(dir).verificacoes.final.formatos['16x9']
    assert.equal(f.arquivo, 'entrega.mp4')
    assert.equal(f.marca, sha1(entrega))
    assert.equal(run('motion-production', ['concluir', 'demo', 'render'], dir).status, 0)
  })

  test('mede todos os formatos da timeline; com um só verificado, concluir render recusa', () => {
    const dir = estudio({ formatos: { '16x9': { W, H }, '9x16': { W: H, H: W } } })
    gerar(mp4(dir, '16x9'))
    const antes = producao(dir)
    const faltando = check(dir)
    assert.equal(faltando.status, 2, 'arquivo de um formato faltando é erro de uso')
    assert.match(faltando.stderr, /demo-9x16\.mp4/)
    assert.deepEqual(producao(dir), antes, 'nada gravado')

    assert.equal(check(dir, '--fmt', '16x9').status, 0)
    const c = run('motion-production', ['concluir', 'demo', 'render'], dir)
    assert.equal(c.status, 1)
    assert.match(c.stderr, /9x16: sem verificação final/)

    gerar(mp4(dir, '9x16'), { w: H, h: W })
    const ambos = check(dir)
    assert.equal(ambos.status, 0, ambos.stdout + ambos.stderr)
    assert.match(ambos.stdout, /9x16/)
    assert.equal(run('motion-production', ['concluir', 'demo', 'render'], dir).status, 0)
  })

  test('timeline fora do contrato: as três que bloqueiam saem nao-mediu, com o motivo, e sai 1', () => {
    const dir = estudio({ timeline: 'export const BPM = 120\n' })
    gerar(mp4(dir))
    const r = check(dir, '--fmt', '16x9')
    assert.equal(r.status, 1, r.stdout + r.stderr)
    assert.match(r.stdout, /nao-mediu.*DURATION/)
    const f = producao(dir).verificacoes.final.formatos['16x9']
    assert.deepEqual(Object.values(f.medicoes).map((m) => m.estado), ['nao-mediu', 'nao-mediu', 'nao-mediu'])
  })

  test('status e relatorio do filme mostram as verificações', () => {
    const dir = estudio()
    gerar(mp4(dir))
    check(dir)
    const s = run('motion-production', ['status', 'demo'], dir)
    assert.match(s.stdout, /verificação final/)
    assert.match(s.stdout, /16x9 \(.*, perfil filme\): video ok · vazios ok/)
    const md = run('motion-production', ['relatorio', 'demo'], dir)
    assert.match(md.stdout, /## Verificações/)
  })
})

describe('motion-production liberar', { skip }, () => {
  const s = (d) => `testsrc2=s=${W}x${H}:r=${FPS}:d=${d}`
  const telaPreta = `${s(1)}[a];color=black:s=${W}x${H}:r=${FPS}:d=1[b];${s(1)}[c];[a][b][c]concat=n=3:v=1:a=0`
  const NOTA = 'a tela preta é a pausa dramática, pode seguir'
  const liberarCli = (dir, ...args) => run('motion-production', ['liberar', 'demo', '--modo', 'final', ...args], dir)
  const concluirRender = (dir) => run('motion-production', ['concluir', 'demo', 'render'], dir)

  test('verificação com falha, liberação com as palavras do usuário e conclusão do render', () => {
    const dir = estudio()
    gerar(mp4(dir), { video: telaPreta })
    const verificado = check(dir)
    assert.equal(verificado.status, 1)
    assert.match(verificado.stdout, /alarme falso[\s\S]*motion-production liberar demo --modo final --formato 16x9 --medicao vazios --nota/)
    const recusa = concluirRender(dir)
    assert.equal(recusa.status, 1)
    assert.match(recusa.stderr, /motion-production liberar demo --modo final --medicao <medição>/)

    const semNota = liberarCli(dir, '--medicao', 'vazios')
    assert.equal(semNota.status, 1)
    assert.match(semNota.stderr, /liberar exige --nota/)
    const semFalha = liberarCli(dir, '--medicao', 'video', '--nota', NOTA)
    assert.equal(semFalha.status, 1)
    assert.match(semFalha.stderr, /video está ok/)
    assert.equal(producao(dir).liberacoes, undefined, 'recusas não gravam nada')

    const l = liberarCli(dir, '--medicao', 'vazios', '--nota', NOTA)
    assert.equal(l.status, 0, l.stderr)
    assert.match(l.stdout, /liberado vazios \(final, 16x9\)/)
    assert.deepEqual(producao(dir).liberacoes.map((x) => [x.modo, x.formato, x.medicao, x.marca, x.nota]), [['final', '16x9', 'vazios', sha1(mp4(dir)), NOTA]])

    const st = run('motion-production', ['status', 'demo'], dir)
    assert.match(st.stdout, /16x9 \(.*\): video ok · vazios falha \(liberado\)/)
    assert.match(st.stdout, new RegExp(`vazios liberado pelo usuário em .*"${NOTA}"`))
    assert.match(run('motion-production', ['relatorio', 'demo'], dir).stdout, new RegExp(`- vazios liberado pelo usuário em .*"${NOTA}"`))

    const c = concluirRender(dir)
    assert.equal(c.status, 0, c.stderr)
    assert.match(c.stdout, /concluído render/)
  })

  test('medir de novo o mesmo arquivo depois da liberação: a falha liberada não bloqueia (a mesma regra do concluir render)', () => {
    const dir = estudio()
    gerar(mp4(dir), { video: telaPreta })
    assert.equal(check(dir).status, 1)
    assert.equal(liberarCli(dir, '--medicao', 'vazios', '--nota', NOTA).status, 0)
    const r = check(dir)
    assert.equal(r.status, 0, r.stdout + r.stderr)
    assert.match(r.stdout, /vazios\s+falha/)
    assert.doesNotMatch(r.stdout, /BLOQUEIA/)
    assert.match(r.stdout, /nenhuma falha bloqueante/)
  })

  test('MP4 refeito e verificado de novo: a liberação antiga não vale, é preciso liberar de novo', () => {
    const dir = estudio()
    gerar(mp4(dir), { video: telaPreta })
    check(dir)
    assert.equal(liberarCli(dir, '--medicao', 'vazios', '--nota', NOTA).status, 0)
    gerar(mp4(dir), { video: telaPreta, tom: 660 })
    assert.equal(check(dir).status, 1)
    const recusa = concluirRender(dir)
    assert.equal(recusa.status, 1)
    assert.match(recusa.stderr, /16x9: vazios falha/)
    assert.equal(liberarCli(dir, '--medicao', 'vazios', '--nota', 'continua de propósito').status, 0)
    assert.equal(concluirRender(dir).status, 0)
  })

  test('filme com dois formatos exige --formato; sem verificação ou sem --modo recusa', () => {
    const dir = estudio({ formatos: { '16x9': { W, H }, '9x16': { W: H, H: W } } })
    const semVerificacao = liberarCli(dir, '--medicao', 'vazios', '--nota', NOTA)
    assert.equal(semVerificacao.status, 1)
    assert.match(semVerificacao.stderr, /não há verificação final registrada/)
    const semModo = run('motion-production', ['liberar', 'demo', '--medicao', 'vazios', '--nota', NOTA], dir)
    assert.equal(semModo.status, 1)
    assert.match(semModo.stderr, /--modo/)

    gerar(mp4(dir, '16x9'), { video: telaPreta })
    assert.equal(check(dir, '--fmt', '16x9').status, 1)
    const semFormato = liberarCli(dir, '--medicao', 'vazios', '--nota', NOTA)
    assert.equal(semFormato.status, 1)
    assert.match(semFormato.stderr, /mais de um formato \(16x9, 9x16\): passe --formato/)
    assert.equal(liberarCli(dir, '--formato', '16x9', '--medicao', 'vazios', '--nota', NOTA).status, 0)
  })
})

describe('motion-check: erros de uso e de ambiente saem com 2 e não gravam nada', () => {
  test('sem ffmpeg: mostra o comando de instalação', () => {
    const dir = estudio()
    const antes = producao(dir)
    fs.writeFileSync(mp4(dir), 'qualquer coisa')
    const r = run('motion-check', ['demo', '--final'], dir, { ...process.env, PATH: path.join(dir, 'sem-bin') })
    assert.equal(r.status, 2, r.stdout + r.stderr)
    assert.match(r.stderr, /ffmpeg/)
    assert.match(r.stderr, /brew install ffmpeg|apt-get install -y ffmpeg|motion-setup/)
    assert.deepEqual(producao(dir), antes)
  })

  test('render final ainda não existe: diz como renderizar', { skip }, () => {
    const dir = estudio()
    const antes = producao(dir)
    const r = check(dir)
    assert.equal(r.status, 2)
    assert.match(r.stderr, /out\/demo\/demo-16x9\.mp4/)
    assert.match(r.stderr, /render\.mjs video/)
    assert.deepEqual(producao(dir), antes)
  })

  test('filme sem registro de produção ou formato desconhecido', { skip }, () => {
    const dir = estudio()
    gerar(mp4(dir))
    const antes = producao(dir)
    assert.equal(run('motion-check', ['outro', '--final'], dir).status, 2)
    const fmt = check(dir, '--fmt', '4x3')
    assert.equal(fmt.status, 2)
    assert.match(fmt.stderr, /4x3/)
    assert.equal(run('motion-check', [], dir).status, 2)
    assert.deepEqual(producao(dir), antes)
  })
})
