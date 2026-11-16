// The three arenas, drawn as character grids. One character is one 2 m × 2 m cell.
//
//   #  wall (4.5 m)          C  stacked crates / container (2.4 m, cover you cannot jump)
//   c  crate (0.9 m, jump on it, crouch behind it)
//   .  floor                 S  Hộ Lửa (player team) spawn     E  Quân Tro spawn
//   1 2 3  capture points    h  med kit                        m  ammo crate
//
// Everything outside the grid counts as wall.

export const CELL = 2;
export const HEIGHTS = { "#": 4.5, C: 2.4, c: 0.9 };
export const WALKABLE = new Set([".", "S", "E", "1", "2", "3", "h", "m"]);

export const ARENAS = [
  {
    id: "refinery",
    name: "Nhà Máy Lọc Cồn Than",
    nameEn: "Cồn Than Refinery",
    blurb: "Một nhà máy lọc dầu bỏ hoang giữa châu thổ. Bể chứa, ống thép và những lối đi hẹp.",
    palette: { fog: [0.42, 0.33, 0.30], sky: [0.55, 0.40, 0.33], sun: [1.0, 0.82, 0.62], wall: [0.78, 0.72, 0.66], floor: [0.60, 0.56, 0.52] },
    fog: [18, 70],
    map: [
      "###########################",
      "#SS...c....#.......#....EE#",
      "#S.........#...h...#.....E#",
      "#...cc.....#.......#..cc..#",
      "#.....##.......##.......c.#",
      "#.....##.......##.........#",
      "#.........................#",
      "###..#####...C...#####..###",
      "#........#.......#........#",
      "#..m.....#...2...#.....m..#",
      "#...1....c.......c....3...#",
      "#........#.......#........#",
      "#........#...C...#........#",
      "###..#####.......#####..###",
      "#.........................#",
      "#....cc.......h.......cc..#",
      "#.....C...##.....##.......#",
      "#S........##.....##......E#",
      "#SS.....................EE#",
      "###########################",
    ],
  },
  {
    id: "harbour",
    name: "Cảng Sương Mù",
    nameEn: "Fog Harbour",
    blurb: "Bãi container ngập sương ở cửa sông. Hành lang dài, góc khuất và tầm nhìn ngắn.",
    palette: { fog: [0.52, 0.58, 0.62], sky: [0.62, 0.68, 0.72], sun: [0.92, 0.95, 1.0], wall: [0.62, 0.66, 0.70], floor: [0.48, 0.50, 0.52] },
    fog: [10, 48],
    map: [
      "##############################",
      "#SS..........m.............EE#",
      "#S...CCCC..........CCCC.....E#",
      "#..........c....c............#",
      "#...CC.....CCCCCC.....CC.....#",
      "#...CC................CC..c..#",
      "#.......1.............3......#",
      "#..c.......CC....CC..........#",
      "#.....CCC..CC....CC..CCC.....#",
      "#.............2..............#",
      "#.....CCC..CC....CC..CCC.....#",
      "#..........CC....CC.......c..#",
      "#...CC................CC.....#",
      "#...CC.....CCCCCC.....CC.....#",
      "#..c.......h.................#",
      "#S...CCCC..........CCCC.....E#",
      "#SS.............m..........EE#",
      "##############################",
    ],
  },
  {
    id: "ridge",
    name: "Đồi Phong Điện",
    nameEn: "Wind Farm Ridge",
    blurb: "Cao nguyên lộng gió dưới hàng tua-bin. Trống trải, ít chỗ nấp, bắn xa.",
    palette: { fog: [0.70, 0.62, 0.50], sky: [0.86, 0.72, 0.52], sun: [1.0, 0.9, 0.7], wall: [0.70, 0.66, 0.58], floor: [0.58, 0.52, 0.40] },
    fog: [26, 95],
    map: [
      "########################",
      "#SS..................EE#",
      "#S.....c........c.....E#",
      "#...#.....#..#.....#...#",
      "#......cc......cc......#",
      "#..c.................c.#",
      "#.....#....m.....#.....#",
      "#..1.......cc.......3..#",
      "#.......#......#.......#",
      "#...cc......2......cc..#",
      "#.......#......#.......#",
      "#..........cc..........#",
      "#.....#....h.....#.....#",
      "#..c.................c.#",
      "#......cc......cc......#",
      "#...#.....#..#.....#...#",
      "#S.....c........c.....E#",
      "#SS..................EE#",
      "########################",
    ],
  },
];

export const arenaById = (id) => ARENAS.find((a) => a.id === id) ?? ARENAS[0];

/** World position (feet, y = 0) of the centre of a cell. */
export const cellCenter = (cx, cz) => [(cx + 0.5) * CELL, 0, (cz + 0.5) * CELL];
export const worldToCell = (p) => [Math.floor(p[0] / CELL), Math.floor(p[2] / CELL)];

/** Turn an arena definition into the data the simulation uses. */
export function parseArena(def) {
  const h = def.map.length;
  const w = def.map[0].length;
  const grid = def.map.map((row) => row.split(""));
  const height = new Float32Array(w * h);
  const solids = [];
  const spawns = { A: [], B: [] };
  const points = [];
  const pickups = [];
  for (let z = 0; z < h; z++) {
    for (let x = 0; x < w; x++) {
      const ch = grid[z][x];
      const top = HEIGHTS[ch] ?? 0;
      height[z * w + x] = top;
      if (top > 0) {
        solids.push({ cx: x, cz: z, kind: ch, min: [x * CELL, 0, z * CELL], max: [(x + 1) * CELL, top, (z + 1) * CELL] });
      }
      const at = cellCenter(x, z);
      if (ch === "S") spawns.A.push(at);
      if (ch === "E") spawns.B.push(at);
      if (ch >= "1" && ch <= "3") points.push({ id: Number(ch), cell: [x, z], pos: at });
      if (ch === "h" || ch === "m") pickups.push({ kind: ch === "h" ? "health" : "ammo", cell: [x, z], pos: at });
    }
  }
  points.sort((a, b) => a.id - b.id);
  return {
    id: def.id, def, w, h, grid, height, solids, spawns, points, pickups,
    /** Height of the solid in a cell; outside the grid is a wall. */
    heightAt(cx, cz) {
      if (cx < 0 || cz < 0 || cx >= w || cz >= h) return HEIGHTS["#"];
      return height[cz * w + cx];
    },
    walkable(cx, cz) {
      if (cx < 0 || cz < 0 || cx >= w || cz >= h) return false;
      return WALKABLE.has(grid[cz][cx]);
    },
    solidAt(cx, cz) {
      const top = this.heightAt(cx, cz);
      if (top <= 0) return null;
      return { cx, cz, min: [cx * CELL, 0, cz * CELL], max: [(cx + 1) * CELL, top, (cz + 1) * CELL] };
    },
  };
}
