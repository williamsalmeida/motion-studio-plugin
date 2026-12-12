# Motion studio rules

## Render contract
- Every film is a pure function of time: `window.seek(t)` paints frame t.
- No CSS transitions, no setTimeout, no requestAnimationFrame in render mode,
  no state carried between frames. Seeded noise only (mulberry32), never Math.random.
- Render with `node render.mjs`, encode H.264 yuv420p, CRF 16.

## Look
- Banned defaults: centered title on gradient, everything fading in,
  corner labels and frame borders, glow on UI chrome, generic particle bursts.
- One display face, one UI face. One accent color unless the brief says otherwise.
- Every 2 to 4 seconds something new must happen on screen.

## Sound
- Score and SFX are synthesized in code unless a track is supplied.
- Place hits on the measured beat grid (beats.json). Loudness -14 LUFS.

## Loop before you show me anything
1. Render one frame per beat as a contact sheet and LOOK at it.
2. Follow `motion-studio:review`: require 17/20 or more and no blocking bugs.
3. Only render the final video after explicit animatic approval.

## Fluxo
- Use a skill `motion-studio:film` para criar ou retomar e `motion-studio:setup` para conferir a máquina.
- No Codex, localize os comandos `motion-*` em `../../bin/` a partir da pasta da skill. Use o caminho absoluto e passe `--agente codex` ao `motion-setup`.
- Estado de cada filme (decisões, aprovações, rodadas): `films/<id>/production.json`, via `motion-production`.
