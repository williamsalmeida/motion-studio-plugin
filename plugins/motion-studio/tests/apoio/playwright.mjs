// O Playwright dos testes de integração vem do estúdio de trabalho (o plugin
// não tem dependências npm). Um estúdio temporário ganha um node_modules
// simbólico para ele.
import { createRequire } from 'node:module'
import os from 'node:os'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

/** node_modules do estúdio de trabalho (de onde vem o Playwright). */
export const NODE_MODULES = process.env.MOTION_STUDIO_NODE_MODULES ?? path.join(os.homedir(), 'projects', 'motion-studio', 'node_modules')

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
