---
name: setup
description: Use ao preparar uma máquina nova para o estúdio de motion, quando o usuário pedir para configurar ou conferir o ambiente, quando o contexto da sessão disser "setup incompleto", ou quando render, trilha ou captura falharem por falta de ffmpeg, Playwright, Chromium, plugin ou skill.
argument-hint: "[pasta do estúdio]"
---

# Setup do estúdio de motion

O `motion-setup` só cria ou instala o que falta. Nunca substitui os arquivos
de configuração do usuário.

**No Codex:** resolva `../../bin/` a partir da pasta deste `SKILL.md`, não
da pasta de trabalho. Use o caminho absoluto em cada chamada, por exemplo
`node "<plugin>/bin/motion-setup" verificar --agente codex`. Passe
`--agente codex` também ao instalar. Não presuma que o plugin alterou o PATH.
No Claude Code, use os comandos abaixo como estão.

## Passos

1. Rode `motion-setup verificar`, ou `motion-setup verificar --estudio <pasta>`
   se a sessão não estiver dentro do estúdio. Mostre ao usuário o que falta,
   em poucas linhas.
2. Se não existir estúdio, pergunte onde criar. Sugira
   `~/projects/motion-studio`.
3. Rode `motion-setup instalar --estudio <pasta>`. Ele faz:
   - **máquina:** ffmpeg pelo Homebrew no macOS. Node 22+ e a instalação do
     Homebrew ficam com o usuário; o script diz como.
   - **estúdio:** `films/`, `assets/`, `out/`, `package.json` com Playwright,
     `films/` como ESM, regras em `AGENTS.md` (Codex) ou `CLAUDE.md` (Claude
     Code), `.gitignore` com `.env` e `.env`/`.env.example`. Depois roda
     `npm install` e instala o Chromium.
   - **skills:** Remotion no estúdio (`npx skills`), `playwright-cli` (npm
     global com a skill). No Codex, as skills do estúdio vão para `.agents/skills/`.
   - **plugins:** `superpowers`, `frontend-design` (se não houver uma skill
     pessoal com esse nome) e `claude-animation`.
4. Passe ao usuário o bloco "falta fazer à mão". Se um comando exigir senha,
   peça que ele o execute no terminal.
5. Mostre a verificação final. Se precisar repetir, use `motion-setup verificar --estudio <pasta>`.
6. Oriente o usuário a abrir uma nova sessão no estúdio. No Codex CLI, peça
   que revise e autorize os dois hooks do Motion Studio em `/hooks`. Até lá,
   eles não rodam. No Claude Code, também é possível usar `/reload-plugins`.

## Chave da ElevenLabs (só para filme narrado)

A chave só é pedida quando um filme é narrado. Ela fica em `<estúdio>/.env`,
na linha `ELEVENLABS_API_KEY=`.

- Quem preenche é o usuário. Peça que ele crie a chave em
  elevenlabs.io → Developers → API Keys, cole no `.env` e avise.
- Nunca peça a chave no chat, nunca leia nem mostre o `.env` (`cat`, `grep`,
  Read) e nunca grave a chave em outro arquivo.
- Confira com `motion-setup voz`. Ele diz se a chave existe, se a API aceita e
  quanto da cota mensal resta, sem mostrar o valor.
- O hook nega `vo.mjs` e `voice-test.mjs` enquanto a chave faltar. O
  `vo.mjs --dry-run` funciona sem ela e mostra o custo em caracteres.
