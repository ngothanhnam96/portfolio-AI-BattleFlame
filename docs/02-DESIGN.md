# 02 · Design

## Layers

```
input.js ──▶ main.js ──step(game, input, 1/60)──▶ core/game.js ──▶ game.events
                │                                                     │
                ├── renderer (gl.js) ◀── game state ─────────────────┤
                ├── fx.js / audio.js / hud.js ◀── drained events ─────┘
```

`src/core` has no DOM, WebGL or timers. `main.js` turns the frame's input into one input object
and steps the simulation at a fixed 1/60 s, applying mouse look and one-shot presses only in the
first step of a frame. It then drains the events the simulation emitted (`shot`, `hitmarker`,
`hurt`, `kill`, `explosion`, `capture`, `waveStart` and others) into particles, sound and HUD
updates.

## Simulation (`game.js`)

- **Actors:** the player and the bots share one shape: feet position, velocity, radius, height, yaw and pitch, health, armour, team, burn state and kills. Bots add a brain, a path and a gun.
- **Hit boxes:** a head sphere at 95.5% of the height, and a body capsule from the feet to the shoulders. A ray takes the nearer of the two, which is how headshots work.
- **Shots:** a hitscan ray marches through the grid to find the first wall, crate or floor, then tests every enemy. Spread is a random direction inside a cone, drawn from the match's seeded generator. Teammates are skipped, so there is no friendly fire.
- **Flame:** every 0.06 s, every enemy inside the 9 m cone with line of sight takes damage and is set burning.
- **Grenades:** a small body under gravity with bounce and ground friction. The blast damages everyone in a 5.5 m radius with a line of sight from the blast to their chest or feet. The thrower takes half.
- **Armour:** absorbs 60% of each hit until it runs out.
- **Noise:** gunfire and blasts leave noise records that bots within hearing range pick up.

## Collision (`collision.js`)

The arena is a grid of 2 m cells, and each solid cell is one axis-aligned box: walls 4.5 m,
stacked crates or containers 2.4 m, crates 0.9 m. Bodies are boxes too. `moveBody` moves along
x, then z, then y, and pushes back out of any overlap on that axis. Doing the axes separately is
what makes a body slide along a wall. It steps up ledges below 0.3 m, and lands on crate tops.
Rays use a 2D DDA (digital differential analyser) over the cells a ray's ground shadow crosses
and a slab test against each solid it meets. That is exact, and cheap enough for a dozen bots
checking line of sight several times a second.

## AI (`ai.js`, `path.js`)

`decide(brain, sense, now, rng, difficulty, type)` is a pure state machine:

| State | Does | Leaves when |
|---|---|---|
| patrol | walks to its objective (a capture point, or near the player in waves) | sees an enemy or hears a shot → alert |
| alert | turns toward the threat; does **not** fire | reaction time passes → shoot (in sight) or chase |
| shoot | faces the target, fires in bursts, strafes; brutes and out-of-range bots close in | lost sight 0.8 s → chase; hurt below 45% → cover (chance by difficulty, 8 s cooldown) |
| cover | runs to a nearby cell hidden from the threat, crouches | timer ends → shoot or chase; still seen at the spot → shoot |
| chase | paths to the last known position | sees the target → shoot; reaches the spot → patrol |

**Senses** refresh every 0.12 s, staggered across bots. A bot sees an enemy when it is within
sight range, inside a 120° field of view (360° once it is alert, or within 4 m), and in line of
sight of the chest or head. **Paths** come from A* over walkable cells, with 8-way moves,
diagonals that never cut a corner, and an octile heuristic. A path is recomputed when the goal
cell changes or every 2.5 s. **Cover** checks the cells within 5 cells for one where a crouched
eye (1.05 m) is hidden from the threat.

## Renderer (`gl.js`)

- **Lit shader:** hemisphere ambient, a sun, one dynamic point light (muzzle flash, flamer or explosion), fake ambient occlusion at the foot of walls, distance fog, and an optional texture.
- **Sky shader:** one triangle over the whole screen with no geometry behind it. Each pixel is
  shaded by the direction it looks in: haze at the horizon lifting to open sky overhead, with
  the sun burning through where you look straight at it. It replaces a flat clear in the fog
  colour, which made every arena end in the same wall of paint.
- **Height fog:** the haze lies on the ground. What stands more than two metres up keeps a
  third of its colour, so chimneys, cranes and container stacks read above the murk instead of
  dissolving into it at the same rate as the floor.
- **Sun sheen:** a broad specular highlight along the sun direction, gated by the same term as
  the diffuse light, so steel and pipes catch the light instead of reading as matte paper.
- **Particle shader:** soft round sprites and thin camera-facing tracer quads, drawn with alpha blending for smoke and additive blending for fire and sparks.
- **Static meshes:** one per texture (concrete, container steel, crate, floor). A wall face that a taller or equal neighbour hides is never emitted. Distant scenery is added outside the walls: refinery tanks and chimneys, harbour cranes and container stacks, ridge rocks.
- **Robots:** about ten scaled unit cubes each, with glowing team visors. Legs swing with speed, the gun arm follows the aim pitch, robots flash white when hit and flicker while burning, and they topple when killed.
- **The weapon:** drawn last, on a cleared depth buffer, with its own projection. It keeps a fixed horizontal angle so it stays in the corner on any screen shape.
- **FOV:** the setting is horizontal and converted to a vertical angle for the screen's shape. Portrait phones keep it as a vertical angle so the view does not get too tall.
- **Attribute slots:** each program enables exactly the attribute slots it reads. A leftover slot would point at a short buffer and make draws fail silently; this happened during development.

## The kill

A robot going down is the moment the whole loop pays off, so it is built out of five things
that arrive at once rather than one puff of fire:

- A short flash light a metre above the body, so the floor and the nearest wall are lit by the
  death instead of only the particles being lit.
- Hot sparks in the victim's own visor colour, so you can tell at a glance whose machine broke.
- Nine heavy dark chunks that bounce once and settle: debris with weight, not glitter.
- A low ring of dust thrown out along the ground where the body hit.
- Six slow smoke puffs that rise and widen, which is what you still see a second later when you
  turn back to look at the yard.

Camera shake is scaled by distance, so a kill at your feet is felt and one across the arena is
not. Everything here is particles and one light, so it costs nothing when it is far away.

## Arenas (`levels.js`)

Character grids, one character per cell: `#` wall, `C` stack, `c` crate, `S`/`E` spawns,
`1 2 3` points, `h` med kit, `m` ammo. Each arena has its own palette and fog range: warm
refinery dusk, grey harbour fog that hides everything past 48 m, and bright ridge light with
long sight lines.

## UX

- Clicking the view locks the pointer. Losing the lock (Esc), switching tabs or pressing P pauses the game.
- **Crosshair:** opens with spread and turns into an orange bracket for the flamer.
- **Hit marker:** orange for a headshot, red for a kill.
- **Damage:** red arcs point to where the damage came from. A red vignette grows as health falls, and a fire glow shows while you are burning.
- **Minimap:** turns with you and shows walls, points and allies. An enemy appears only for 1.5 s after it fires.
- **Touch:** the left part of the screen is a floating move stick and the right part drags the view. Buttons cover fire, jump, crouch (toggle), reload, swap, grenade and pause.

## The after-action card

The result screen is the last thing a run says, so it is read back rather than printed. Earned
stars stamp in one at a time with a rising chime, the stat tiles rise in sequence, every number
rolls up from zero on an ease-out (score with its thousands separator, accuracy as a percent,
time as a clock), and a new personal record lands last, after the numbers have settled, so it
is not lost in the noise. Under `prefers-reduced-motion` the card is simply there, finished.
