# 03 · Tasks

## Done

- [x] Vector and matrix maths, first-person camera
- [x] Grid arenas: refinery, harbour, ridge, with palettes, fog and scenery
- [x] Collision: move and slide, step-up, crates you can jump onto, ray march, line of sight
- [x] Hit boxes: head sphere and body capsule, headshots
- [x] Weapons: rifle, shotgun, flamer (burning), grenades (bounce, blast, walls block it)
- [x] Bots: three types, five-state brain, senses, hearing, cover search, A* paths, three difficulties
- [x] Modes: wave survival with growing waves; capture skirmish with allies, tickets, respawns
- [x] WebGL renderer: lit and fog shader, particles, tracers, dynamic light, first-person weapon
- [x] Procedural textures and synthesised sound
- [x] HUD: vitals, ammo, crosshair, hit markers, damage arcs, minimap, compass, kill feed, points, scoreboard
- [x] Menus: modes, arenas, difficulty, name, settings, controls, pause, result with stars; records
- [x] Touch twin-stick mode; light graphics option; no-WebGL message
- [x] 74 tests; browser check on desktop and phone (see 04-TESTING)

## Next

- [ ] Tune bot difficulty with real players. The numbers come from simulated fights, not human playtests.
- [ ] A fourth enemy that flanks (uses side paths instead of the shortest one)
- [ ] Footstep sounds that let you hear bots behind you; directional audio with a panner node per bot
- [ ] Ladders and a second floor (the grid would need per-cell floor heights)
- [ ] Gamepad support (Gamepad API)
- [ ] Sky gradient and a moving sun per arena
- [ ] Save a match in progress when the tab is closed (today it pauses, but a reload starts over)
- [ ] Online play is out of scope for a static site; a WebRTC duel could be a later experiment
