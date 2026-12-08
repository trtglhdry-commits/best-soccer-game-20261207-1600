# Sundown Strikers

[![make.fun](https://make.fun/badge/best-soccer-game-20261207-1600.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![rank](https://make.fun/badge/trtglhdry-commits/best-soccer-game-20261207-1600/rank.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)
[![reward](https://make.fun/badge/trtglhdry-commits/best-soccer-game-20261207-1600/reward.svg)](https://make.fun/bounty/best-soccer-game-20261207-1600)

**Sundown Strikers** — an original 5-a-side soccer game played under the
floodlights at sunset. Sundown Strikers (amber) take on the Riverside
Rovers (teal) in a full 90-minute match compressed into three real minutes:
a pitch with marked areas, two goals, two teams of five, a ball that rises
on a shot, a live scoreboard and clock — and a match that ends at the final
whistle.

## Play it

Open `game/index.html` in desktop Chrome (or serve `game/` with any static
server). No build step, no network requests, no assets to download.

| Control | Action |
| --- | --- |
| WASD / Arrow keys | Move the controlled player (ringed in yellow) |
| X or click the pitch | Pass — toward your facing, or toward the click |
| SPACE | Shoot at goal (hold ↑ while shooting for a rising shot) |
| SHIFT | Sprint (drains stamina; gassed players slow down) |
| C | Tackle when close to the carrier |
| ENTER | Kick off · R — play again · M — mute |

## What makes it a game, not a demo

- **Passing, pressing, shooting and stamina** reward shaping a move: lead
  a pass to a runner, press with the nearest defender, pick a corner, and
  manage the sprint meter — a shot from distance with no stamina left is a
  soft one.
- **Feel:** a pass travels with a lead, a shot rises and arcs with a
  shadow that shrinks as it climbs, the crowd jumps and the screen shakes
  when the ball crosses the line, and the whistle blows at half and full
  time.
- **AI:** keepers track the ball along their line and distribute upfield,
  defenders press the carrier and drop into shape, teammates make runs
  off the ball, and the human's control switches to the home outfielder
  nearest the ball whenever possession changes.
- **Deterministic:** a fixed 60 Hz timestep and one seeded PRNG
  (mulberry32) — the same seed replays the same match. `?seed=` sets it;
  `?shot=title|play|goal|end` poses a scene for screenshots.

## Structure

- `game/index.html` — the page: canvas, styles, module entry.
- `game/src/config.js` — every tuning number in one place.
- `game/src/random.js` — the seeded PRNG.
- `game/src/world.js` — match state, ball physics, AI, match clock.
- `game/src/input.js` — keyboard + mouse → semantic actions.
- `game/src/render.js` — pitch, crowd, players, ball, scoreboard, screens.
- `game/src/audio.js` — synthesised WebAudio effects (kick, pass, goal
  roar, whistle); no audio files.
- `game/src/main.js` — fixed-timestep loop and phase machine.
- `main.ts` — the make.fun hand-in: copies `game/` and `screenshots/` to
  `/output` and writes `dossier.json` with `vendor/makefun-game.ts`.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

[Play the bounty on make.fun](https://make.fun/bounty/best-soccer-game-20261207-1600) ·
[make.fun](https://make.fun/)
