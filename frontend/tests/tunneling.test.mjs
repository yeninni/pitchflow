// Compares the browser calculation with the Python output stored in every published file.
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import test from "node:test";
import { DEFAULT_DEPTH_FT, FEET_TO_M, compare, representative, separationCurve, timeAtDepth, toTrack } from "../src/analysis/tunneling.js";

const root = new URL("../public/data/tunneling/", import.meta.url);
const files = (await readdir(root)).filter((name) => name.endsWith(".json"));
const close = (actual, expected, tolerance, label) => {
  if (expected == null) return assert.equal(actual, null, label);
  assert.ok(Math.abs(actual - expected) <= tolerance, `${label}: ${actual} vs ${expected}`);
};

test("every published pair matches Python", async () => {
  let pairs = 0;
  for (const name of files) {
    const data = JSON.parse(await readFile(new URL(name, root)));
    const items = Object.fromEntries(data.groups.map((g) => [g.type, {
      velocity: g.avg_velocity, path: representative(g.pitches.map((p) => p.arc), data.plane_m) }]));
    for (const expected of data.pairs) {
      const actual = compare(items[expected.first], items[expected.second], data.plane_m, DEFAULT_DEPTH_FT * FEET_TO_M);
      for (const key of Object.keys(actual)) close(actual[key], expected[key], 0.01, `${name} ${expected.first}/${expected.second} ${key}`);
      pairs += 1;
    }
  }
  assert.ok(pairs > 100);
});

test("vector paths reach the measured plate location", async () => {
  for (const name of files.slice(0, 20)) {
    const data = JSON.parse(await readFile(new URL(name, root)));
    for (const p of data.groups.flatMap((g) => g.pitches)) {
      const end = toTrack(p, data.plane_m).points.at(-1);
      close(end.x_m * 100, p.plate[0], 2, `${name} #${p.id} x`);
      close(end.z_m * 100, p.plate[1], 2, `${name} #${p.id} z`);
    }
  }
});

test("known pair", () => {
  const arc = (vx) => ({ origin: [0, 16, 1.8], velocity: [vx, -40, 0], acceleration: [0, 0, 0] });
  const result = compare({ arc: arc(0), velocity: 144 }, { arc: arc(2), velocity: 130 }, 0.4, 8.4);
  close(result.tunnel_distance_cm, 38, 1e-9, "tunnel");
  close(result.plate_distance_cm, 78, 1e-9, "plate");
  close(result.separation_cm, 40, 1e-9, "separation");
  assert.equal(result.velocity_difference_kmh, -14);
  assert.equal(separationCurve({ arc: arc(0) }, { arc: arc(2) }, 0.4)[0].gap, 0);
  assert.equal(timeAtDepth({ ...arc(0), velocity: [0, 5, 0] }, 1), null);
});
