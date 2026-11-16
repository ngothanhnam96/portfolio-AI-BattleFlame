import test from "node:test";
import assert from "node:assert/strict";
import { SETTINGS_DEFAULT, bestOn, cleanRecords, cleanSettings, emptyRecords, rankFor, recordResult } from "../src/core/save.js";
import { cleanName, clock, esc } from "../src/core/text.js";

const wavesResult = (score, wave, arena = "refinery", difficulty = "normal") => ({ mode: "waves", arena, difficulty, score, wave, kills: 10 });

test("settings: defaults, clamping and junk", () => {
  assert.deepEqual(cleanSettings(null), { ...SETTINGS_DEFAULT });
  const s = cleanSettings({ sensitivity: 99, fov: 10, volume: -1, invertY: "yes", quality: "ultra", name: "   " });
  assert.equal(s.sensitivity, 4);
  assert.equal(s.fov, 60);
  assert.equal(s.volume, 0);
  assert.equal(s.invertY, false);
  assert.equal(s.quality, "high");
  assert.equal(s.name, SETTINGS_DEFAULT.name);
  assert.equal(cleanSettings({ quality: "low", invertY: true }).quality, "low");
  assert.equal(cleanSettings({ sensitivity: "abc" }).sensitivity, 1);
});

test("records: a save survives a JSON round trip", () => {
  let r = emptyRecords();
  r = recordResult(r, wavesResult(4200, 6)).records;
  r = recordResult(r, { mode: "skirmish", arena: "harbour", difficulty: "hard", winner: "A", tickets: { A: 100, B: 40 }, score: 3000, kills: 12 }).records;
  const back = cleanRecords(JSON.parse(JSON.stringify(r)));
  assert.deepEqual(back, r);
  assert.equal(back.totals.matches, 2);
  assert.equal(back.totals.wins, 1);
  assert.equal(back.totals.kills, 22);
});

test("records only improve: best score and wave are kept, 'best' flags a new record", () => {
  let out = recordResult(emptyRecords(), wavesResult(4000, 5));
  assert.equal(out.best, true);
  out = recordResult(out.records, wavesResult(2500, 7));
  assert.equal(out.best, false);
  assert.deepEqual(out.records.waves["refinery:normal"], { score: 4000, wave: 7, stars: 2 });
  assert.deepEqual(bestOn(out.records, "refinery"), { score: 4000, wave: 7, stars: 2 });
  assert.deepEqual(bestOn(out.records, "ridge"), { score: 0, wave: 0, stars: 0 });
});

test("hand-edited or broken saves are cleaned, never trusted", () => {
  const r = cleanRecords({
    waves: { "refinery:normal": { score: "999999999999", wave: -4, stars: 9 }, "moon:normal": { score: 5 }, "refinery:godmode": { score: 5 }, "harbour:easy": "x" },
    skirmish: { "ridge:hard": { wins: 5, played: 2 } },
    totals: { matches: NaN, kills: "12", wins: null },
  });
  assert.deepEqual(Object.keys(r.waves), ["refinery:normal"]);
  assert.equal(r.waves["refinery:normal"].score, 1e9);
  assert.equal(r.waves["refinery:normal"].wave, 0);
  assert.equal(r.waves["refinery:normal"].stars, 3);
  assert.equal(r.skirmish["ridge:hard"].played, 5, "played is at least wins");
  assert.deepEqual(r.totals, { matches: 0, kills: 12, wins: 0 });
  assert.deepEqual(cleanRecords("garbage"), emptyRecords());
});

test("ranks climb with kills", () => {
  assert.equal(rankFor(0), "Tân Binh");
  assert.equal(rankFor(80), "Trung Sĩ");
  assert.equal(rankFor(10000), "Ngọn Lửa Huyền Thoại");
});

test("player text is escaped and names are tidied", () => {
  assert.equal(esc(`<img src=x onerror="alert('x')">&`), "&lt;img src=x onerror=&quot;alert(&#39;x&#39;)&quot;&gt;&amp;");
  assert.equal(esc(null), "");
  assert.equal(cleanName("  Nam\u0000  Ngô\n "), "Nam Ngô");
  assert.equal(cleanName("a".repeat(40)).length, 16);
  assert.equal(cleanName(""), "Chiến Binh");
  assert.equal(clock(65), "1:05");
  assert.equal(clock(-3), "0:00");
});
