# 01 · Spec

## Goal

A first-person shooter that runs in any modern browser with nothing to install, and shows
that real 3D, bot AI and polished game feel are possible without an engine. It has an original
setting: a near-future Mekong delta where a small squad, the Hộ Lửa, fights a swarm of scrap
robots, the Quân Tro. It does not borrow names, maps, weapons, characters or art from any
existing shooter.

## Game loop

1. On the menu, pick a mode (Sinh Tồn or Giành Cứ Điểm), an arena and a difficulty, and type a name.
2. **Sinh Tồn** (waves): a short countdown, then a wave of Quân Tro hunts you down. Clear it to get a bonus, armour and a grenade. A 6 s break follows, then a bigger wave. One life.
3. **Giành Cứ Điểm** (skirmish): you and 3 allies against 5 Quân Tro. Standing on a point fills it toward your team. Owned points earn a ticket every 2.5 s, and each kill earns one. The first team to 100 wins, or the leader when 8 minutes run out. Fallen fighters respawn after 4 s.
4. The result card shows score, waves or tickets, kills, deaths, accuracy, headshots, time and 0–3 stars. Records are saved.

## Requirements

| # | Requirement |
|---|-------------|
| R1 | Real 3D in hand-written WebGL with lighting and fog; a clear message when WebGL is missing |
| R2 | Pointer-lock mouse look, WASD, sprint, crouch, jump, gravity, collision that slides along walls |
| R3 | At least 3 original weapons, with reload, ammo, spread, recoil, muzzle flash and hit markers |
| R4 | Bots with a state machine (patrol, alert, chase, cover, shoot) using line of sight and A* path finding; 3 difficulty levels |
| R5 | 2–3 arenas; a wave survival mode and a capture-point skirmish against bots |
| R6 | HUD: health and armour, ammo, crosshair, minimap or compass, kill feed, scoreboard; pause and settings (sensitivity, FOV, volume); best scores in `localStorage` |
| R7 | A touch mode for phones, with a note that a mouse plays best |
| R8 | Pure game logic separated from rendering and input, tested deterministically |
| R9 | No dependencies, no build step, no image or model files; deployable as static files |
