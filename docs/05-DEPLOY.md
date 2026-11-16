# 05 · Deploy

- **GitHub Pages:** `.github/workflows/pages.yml` runs the tests on every push to `main`, then publishes `index.html`, `styles.css`, `favicon.svg` and `src/`. In the repo settings, set **Pages → Source** to **GitHub Actions**.
- **CI:** `.github/workflows/ci.yml` syntax-checks every source and test file and runs the tests on Node 20, 22 and 24.
- **Local:** `npm start` serves on http://127.0.0.1:5173 (set `PORT` to change it). ES modules do not load from `file://`.
- **Pointer lock** needs a user click and a secure context (`https://` or `localhost`), which GitHub Pages provides.
- **Storage:** settings and records are kept in `localStorage` under the `battleflame:` prefix (`settings`, `records`). Clearing them resets the menu's stars and rank.
- **URL options:**
  - `?play=<arena>,<mode>,<difficulty>` starts a match straight away, for example `?play=ridge,waves,hard`.
  - `?seed=<n>` fixes the match seed.
  - `?debug` adds `window.__bf`:

| Call | Does |
|---|---|
| `__bf.god()` | the player cannot die |
| `__bf.killAll()` | sets every Quân Tro alight with lethal burn, and empties the wave queue |
| `__bf.die()` | the player falls (ends a waves run) |
| `__bf.tickets(a, b)` | sets skirmish tickets |
| `__bf.face(id?)` | turns the camera toward a bot |
| `__bf.hold({ fire: true, … })` | holds simulated input |
| `__bf.glError()` | the WebGL error flag |
