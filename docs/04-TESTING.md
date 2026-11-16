# 04 · Testing

`npm test` runs `node --test`: 74 tests across 9 files in about 2 seconds, no dependencies.

| Suite | What it proves |
|-------|----------------|
| `math.test.js` | Multiply and identity, inverse round trip and singular matrices, perspective depth range, the first-person view puts the eye at the origin looking along the aim, yaw 0 faces north, `angleDiff` wraps |
| `collision.test.js` | Ray vs box (hit, miss, inside, parallel, beyond range), sphere, capsule (side, cap, axis, graze); grid ray march against walls, crates, stacks and the floor; line of sight over a crate standing but not crouched; sliding along a wall; landing; jumping onto a crate but not a stack; 3,000 random steps in the harbour never inside a wall |
| `path.test.js` | Straight paths, no corner cutting, A* cost equals Dijkstra on every arena, unreachable goals give null, wall goals snap to floor, arenas are closed rectangles with 3 points, spawns and pickups, no floor islands, every spawn reaches every point and pickup, spawns far apart, middle point fair |
| `weapons.test.js` | Exact fire rate, empty magazine starts a reload, reload refills from the reserve and never takes more than it, cancelled reloads give nothing, spread blooms, caps and recovers, movement, crouch and air modifiers, damage falloff, ammo crates up to the grenade limit |
| `ai.test.js` | patrol → alert → shoot only after the reaction time; noise → alert → chase; shoot → chase after losing sight; chase → shoot → patrol; cover when hurt (with dice and cooldown), crouching at the spot, peeking out; damage alerts; dead bots inert; brutes close in; out-of-range targets are approached; each difficulty is harder in every parameter |
| `modes.test.js` | Waves grow, scouts from wave 2, brutes from wave 3, difficulty changes the size; capture speed scales with numbers; contested points stall; a point drains to neutral before it changes hands; tickets, wins, time limit, draw; stars |
| `game.test.js` | Mode setup; holding the trigger kills a bot; headshot multiplier; no friendly fire, walls stop bullets; armour; grenade radius and wall shielding; flamer burn over time; med kits heal and respawn, ammo refills; a wave clears, pays its bonus and the next starts; the player's death ends waves; holding all points wins a skirmish; respawning; **determinism** (same seed and inputs give the same fingerprint, a different seed differs); **150 s of bot-only skirmish on each arena**: kills, captures, finite positions, nobody inside a wall; in waves, bots reach and attack the player on each arena |
| `render.test.js` | Level meshes are valid triangle lists with finite vertices; hidden wall faces are culled; box triangles face their normals (back-face culling is safe); every weapon model has finite matrices; particles, tracers and the light expire; horizontal FOV maths; favicon well-formed; every `$("id")` in `main.js` exists in `index.html`; no image, model or audio files |
| `save.test.js` | Settings defaults and clamping; records survive JSON; best scores only improve; hand-edited saves are cleaned; ranks; text escaping, name cleaning, clock |

A bug the tests caught: a wave was counted as cleared in the same tick its last bot spawned.
The check now recounts the living bots after spawning.

## Browser playthrough

Headless Chrome with SwiftShader WebGL, driven over the DevTools protocol. The `?debug` hook
`window.__bf` holds inputs (`hold`), turns the camera toward a bot (`face`) and forces
outcomes (`die`, `tickets`).

| Step | Result |
|------|--------|
| Menu: modes, arenas with records, difficulty, attract fly-over behind | ✅ |
| Refinery, waves: spawn, HUD, compass, minimap, wave countdown → "Đợt 1" | ✅ |
| Holding fire and walking; flamer; quick grenade | ✅ particles and muzzle light visible after a fix (stale vertex attribute slots made particle draws fail) |
| Ridge, waves: five robots close in and shoot; aiming and firing kills two; collapse animation; kill feed and score | ✅ |
| Harbour, skirmish: capture beams, point bars, tickets, "Quân Tro đã chiếm cứ điểm C" | ✅ |
| Death in waves → result card with stars and record saved to `localStorage` | ✅ |
| Phone 390 × 760, touch emulation: device note, touch buttons, stick moves the player, fire button shoots, no horizontal scroll | ✅ after a fix (the weapon was off-screen in portrait) |
| `gl.getError()` after each run | 0 |
| Console errors | none |
