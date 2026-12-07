// O Playwright dos testes de integração vem do estúdio de trabalho (o plugin
// não tem dependências npm). Um estúdio temporário ganha um node_modules
// simbólico para ele.
//
// Onde procurar, em ordem: MOTION_STUDIO_NODE_MODULES (o node_modules exato),
// MOTION_STUDIO_DIR/node_modules (o mesmo estúdio que os bin/ usam) e, sem
// nenhum dos dois, ~/projects/motion-studio/node_modules, que é o estúdio que
// a skill setup e o README recomendam criar.
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** Estúdio padrão da skill setup (`motion-setup instalar --estudio ~/projects/motion-studio`). */
export const ESTUDIO_PADRAO = path.join('projects', 'motion-studio')

/**
 * node_modules do estúdio de trabalho (de onde vem o Playwright).
 * @param {NodeJS.ProcessEnv} env
 * @param {string} home
 */
export function nodeModulesDoEstudio(env, home) {
  if (env.MOTION_STUDIO_NODE_MODULES) return env.MOTION_STUDIO_NODE_MODULES
  if (env.MOTION_STUDIO_DIR) return path.join(env.MOTION_STUDIO_DIR, 'node_modules')
  return path.join(home, ESTUDIO_PADRAO, 'node_modules')
}

export const NODE_MODULES = nodeModulesDoEstudio(process.env, os.homedir())

/** `false` se o Chromium do Playwright abre; senão, o motivo (para o `skip` dos testes). */
export async function semPlaywright() {
  try {
    const resolvido = createRequire(path.join(NODE_MODULES, '..', 'package.json')).resolve('playwright')
    const mod = await import(pathToFileURL(resolvido).href)
    const browser = await (mod.chromium ?? mod.default.chromium).launch({ timeout: 30_000 })
    await browser.close()
    return false
  } catch (error) {
    return `Playwright do estúdio indisponível (${NODE_MODULES}): ${error instanceof Error ? error.message.split('\n')[0] : error}`
  }
}
