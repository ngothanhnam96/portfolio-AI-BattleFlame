<p align="center">
  <img src="docs/banner.svg" alt="BattleFlame" width="100%">
</p>

<p align="center">
  <b>A top-down robot battle game: wave survival, capture and more, with three difficulty levels.</b>
</p>

<p align="center">
  <img alt="dependencies" src="https://img.shields.io/badge/dependencies-0-3f9a2f?style=flat-square"> <img alt="tests" src="https://img.shields.io/badge/tests-74%20passing-3f9a2f?style=flat-square"> <img alt="JavaScript" src="https://img.shields.io/badge/JavaScript-ES%20modules-f6c445?style=flat-square">
</p>

<p align="center">
  <img src="docs/screens/title.png" alt="Choosing a mode, a battlefield and a difficulty" width="88%">
</p>

A first-person shooter for the browser, written from scratch. The year is 2091: a swarm of
scrap-salvage robots, the **Quân Tro** (Ash Legion), has taken the fuel stations of the Mekong
delta. You are one of the **Hộ Lửa** (Ember Wardens), the small squad sent to bring the fire
back.

Zero dependencies and no build step. The 3D is hand-written WebGL: no three.js, no image or
model files. Every wall, crate, robot and weapon is built from code. The textures are painted
on a canvas at start-up and the sound is synthesised with WebAudio.

## Screenshots

<table>
  <tr>
    <td width="50%"><img src="docs/screens/title.png" alt="Mode and map"><br><b>Mode and map</b><br><sub>Wave survival, capture and more, on several maps.</sub></td>
  </tr>
</table>

## The game

| | |
|---|---|
| **Modes** | **Sinh Tồn** (wave survival): hold out alone against waves that grow bigger and tougher. **Giành Cứ Điểm** (capture skirmish): you and 3 bot allies against 5 Quân Tro over 3 capture points; the first team to 100 points wins |
| **Arenas** | **Nhà Máy Lọc Cồn Than**, an abandoned refinery with narrow lanes · **Cảng Sương Mù**, a fog-bound container port with short sight lines · **Đồi Phong Điện**, an open wind-farm ridge with long sight lines |
| **Difficulty** | Tân Binh · Chiến Binh · Huyền Thoại: bots react faster, aim better, hit harder, take cover more often and see further |
| **Enemies** | Lính Tro (rifle), Én Tro (fast scout, rapid bursts), Khổng Tro (heavy brute that walks you down with a slug gun) |

### Weapons

| Slot | Weapon | How it plays |
|---|---|---|
| 1 | **Tia Chớp R-3** rifle | Hitscan, 600 rpm, 30-round magazine. Spread blooms while you hold the trigger and recovers when you stop. Crouching steadies it, running and jumping spoil it. Headshots ×1.8, damage falls off past 40 m |
| 2 | **Sóng Dữ S-8** shotgun | 9 pellets per shot, devastating up close, weak past 30 m |
| 3 | **Hỏa Long F-1** flamer | A 9 m cone of fire that sets targets alight. Burning bots keep losing health for 2.5 s |
| 4 | **Hạt Lửa G-2** grenade | Thrown in an arc, bounces off walls, explodes after 2.2 s. Walls block the blast; it hurts you too |

### Features

- **Movement:** pointer-lock mouse look, WASD, sprint (wider FOV), crouch (smaller and steadier, cannot stand up under cover), jump onto 0.9 m crates. The body slides along walls instead of sticking.
- **Bots:** each has a state machine (patrol → alert → shoot ⇄ cover → chase). They need line of sight and a field of view to spot you, react after a delay set by difficulty, hear gunfire, find a crouch spot hidden from you when hurt, and move with A* path finding on the arena grid. In skirmish they choose capture points to attack and defend.
- **HUD:** health and armour, ammo and reload bar, a crosshair that opens with spread, hit markers (headshot and kill variants), red arcs showing where damage came from, a rotating minimap, a compass, a kill feed, capture-point bars, wave banners and a Tab scoreboard.
- **Feel:** muzzle flashes that light up the walls (one dynamic point light), tracers, sparks, oil sprays from robots, flame and smoke particles, explosions with screen shake, a weapon that bobs, sways, kicks and dips to reload, and robots that flash when hit, burn and collapse.
- **Pickups:** med kits (+40 health, +15 armour) and ammo crates (refill reserves, +2 grenades). Both respawn.
- **Menus:** pause, settings (sensitivity, horizontal FOV, volume, invert Y, light graphics), a controls sheet, a result card with stars, and best scores and rank in `localStorage`.
- **Phones:** a twin-stick touch mode (move stick, drag to look, fire, jump, crouch, reload, swap, grenade) with a note that a mouse plays best. With **light graphics** on, the game renders at a lower resolution with fewer particles.
- **No WebGL?** A clear message explains how to turn it on.

## Run it

```bash
npm start    # http://127.0.0.1:5173  (PORT=5501 npm start to change it)
npm test     # 74 tests, about 2 s, no dependencies
```

ES modules do not load from `file://`, so open the game through the server.

**URL options:**
- `?play=harbour,skirmish,hard` jumps straight into a match.
- `?seed=42` replays the same match.
- `?debug` exposes `window.__bf` in the console, with `god()`, `killAll()`, `die()`, `tickets(a, b)`, `face()`, `hold({...})` and `glError()`.

## How it is built

```
src/core/   pure game logic, no DOM, run by the tests
  math.js       vectors, mat4, perspective, first-person view
  collision.js  ray–box, ray–sphere, ray–capsule, grid ray march, move-and-slide
  levels.js     the three arenas as character grids
  path.js       A* (8-way, no corner cutting), flood fill
  weapons.js    fire rate, magazines, reloads, spread, recoil, falloff
  ai.js         bot types, difficulty, the decision state machine
  modes.js      waves, capture points, tickets, stars
  game.js       the match simulation: player, bots, grenades, pickups, scoring
  save.js       settings and records, cleaned on load
src/ui/     browser side
  gl.js         WebGL renderer (lit shader with fog, particle shader, meshes)
  textures.js   procedural canvas textures
  viewmodel.js  the first-person weapon
  fx.js         particles, tracers, flash light
  hud.js        HUD, minimap, scoreboard
  input.js      keyboard, mouse, pointer lock, touch
  audio.js      WebAudio sound effects
src/main.js  menus, frame loop, glue
```

The simulation runs at a fixed 60 steps per second, and every random choice goes through a
seeded generator. The same seed with the same inputs replays the same match, which the tests
check.

## What the tests prove

- **Maths:** matrix multiply and inverse, perspective depth, and that the first-person view puts the eye at the origin looking where the aim points.
- **Hits:**
  - Ray vs box (including inside, parallel and out of range), sphere and capsule (side, cap and along the axis).
  - The grid ray march stops at walls, crates and the floor.
  - Crates block a crouched line of sight but not a standing one.
- **Movement:** sliding along walls; jumping onto a crate but not onto a 2.4 m stack; a body driven randomly through the harbour for 3,000 steps never ends up inside a wall.
- **Path finding:**
  - A* paths are shortest (checked against Dijkstra) and never cut corners.
  - Every arena is a closed rectangle with no unreachable floor islands.
  - Every spawn reaches every capture point and pickup.
  - The middle point is fair to both teams.
- **Weapons:** exact fire rate, magazine and reserve accounting, reloads that cannot take more than the reserve, cancelled reloads, spread bloom, cap and recovery, damage falloff, restocking up to the grenade limit.
- **AI:**
  - Every state transition.
  - No firing during the reaction delay.
  - Cover when hurt, with its cooldown.
  - Brutes closing in.
  - Dead bots stay inert.
  - Each difficulty is harder in every parameter.
- **Modes:** waves grow and add scouts then brutes; capture speed scales with numbers; equal numbers stall a point; a point must pass through neutral; ticket wins, time-limit wins and draws; stars.
- **The match:**
  - Holding the trigger kills a bot.
  - Headshots apply their multiplier.
  - No friendly fire, and walls stop bullets.
  - Armour absorbs damage.
  - Grenades are blocked by walls.
  - The flamer burns over time.
  - Pickups heal, then respawn.
  - Waves clear and the next one starts.
  - The player's death ends a waves run.
  - Holding all points wins a skirmish, and the player respawns.
- **Determinism:** the same seed and inputs give an identical match; a different seed gives a different one.
- **Bots on their own:**
  - In 150 s of skirmish on every arena, bots fight and capture points.
  - No bot ever ends up inside a wall.
  - In waves, Quân Tro find and attack the player on every arena.
- **Rendering data:** level meshes are valid triangle lists with hidden faces removed, box faces wind the right way for back-face culling, and every weapon model has finite matrices. Particles expire, the FOV maths is right for landscape and portrait, the favicon is well-formed, every element `main.js` uses exists in `index.html`, and no image, model or audio files are used.
- **Saves and text:** settings are clamped; records survive a JSON round trip and only improve; hand-edited saves are cleaned; player names are escaped and tidied.

## Docs

| | |
|---|---|
| [01-SPEC](docs/01-SPEC.md) | Goal, game loop, requirements |
| [02-DESIGN](docs/02-DESIGN.md) | Architecture, simulation, renderer, AI, arenas |
| [03-TASKS](docs/03-TASKS.md) | What was built, what comes next |
| [04-TESTING](docs/04-TESTING.md) | Test suites and the browser playthrough |
| [05-DEPLOY](docs/05-DEPLOY.md) | GitHub Pages, CI, debug options |
| [Script.md](Script.md) | Presentation script for demos |

## Licence

Apache-2.0 — see [LICENSE](LICENSE).
