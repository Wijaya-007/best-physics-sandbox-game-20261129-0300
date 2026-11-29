[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Wijaya-007/best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Wijaya-007/best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

# QUAKEWRIGHT — Build. Shake. Survive.

An original physics sandbox game that plays offline in a desktop browser from
its own static files. Build a little town out of beams, braced blocks and
anchor pins — a tower on the west pier, a truss bridge across the bay, whatever
you can dream up — then hit it with a quake (or a wrecking ball, or a wind
gust) and see what is still standing. Beams are real verlet sticks: wood snaps
first under strain, steel holds longer, and a shaking joint fatigues and gives
way. Keep 70% of your structure intact through the quake to win the round.

## How to play

Open `game/index.html` in desktop Chrome. No install, no network.

- **Beam (1):** drag from one joint to another — joints snap together.
  Hold `Shift` while dragging for a steel beam.
- **Block (2):** click to drop a braced crate. Stack them into towers.
- **Wrecking Ball (3):** click to drop a heavy steel ball. It smashes beams
  on impact.
- **Pin (4):** click a joint to anchor it to the ground (red). Click again
  to free it.
- **Eraser (5):** click a beam or joint to remove it.
- **QUAKE (Q) / MEGA QUAKE (E):** shake the whole town. The quake meter
  shows how much shaking is left.
- **Wind Gust (W):** shove everything sideways. **Drop Ball:** a wrecking
  ball from the sky. **Rebuild Town (R):** start over. **Space:** pause.

The HUD shows parts built, structural integrity, tallest standing point and
quakes survived. After each quake a banner reports the verdict: **STRUCTURE
HELD** (70%+ intact) or **COLLAPSED** — rebuild and try again.

## How it works

Vanilla JavaScript canvas, no libraries: a small verlet solver (`game/game.js`)
integrates point masses, resolves stick constraints with per-material break
limits (wood 1.18× rest length, steel 1.32×), accumulates fatigue on joints
under sustained strain during a quake, and collides balls, points and ground.
The starter town (two towers + a truss bridge) is built by the same
`addPoint` / `addStick` / `addBlock` calls the player uses. Screenshots are
scripted deterministic runs of the game's own code (`?shot=1..4`, seeded RNG,
fixed steps), rendered with headless Chromium by `main.ts`.

## Build

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts   # Node 22, no arguments, any cwd
```

`main.ts` copies `game/` to the output, re-renders the four screenshots from
the game's own code when Playwright is available (otherwise it uses the
committed `screenshots/`), and writes `dossier.json`.
