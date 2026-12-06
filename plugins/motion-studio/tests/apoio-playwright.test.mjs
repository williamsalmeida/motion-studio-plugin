// Onde os testes de integração procuram o Playwright do estúdio.
import assert from 'node:assert/strict'
import { test } from 'node:test'

import { nodeModulesDoEstudio } from './apoio/playwright.mjs'

test('MOTION_STUDIO_NODE_MODULES vale como está', () => {
  assert.equal(nodeModulesDoEstudio({ MOTION_STUDIO_NODE_MODULES: '/x/nm', MOTION_STUDIO_DIR: '/y' }, '/home/u'), '/x/nm')
})

test('sem ela, usa o node_modules de MOTION_STUDIO_DIR', () => {
  assert.equal(nodeModulesDoEstudio({ MOTION_STUDIO_DIR: '/y/estudio' }, '/home/u'), '/y/estudio/node_modules')
})

test('sem variáveis, usa o estúdio padrão da skill setup na pasta do usuário', () => {
  assert.equal(nodeModulesDoEstudio({}, '/home/u'), '/home/u/projects/motion-studio/node_modules')
})
