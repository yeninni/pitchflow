import assert from "node:assert/strict";
import { lstatSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";

const root = process.argv[2];
function directory(path, expected) {
  assert.ok(lstatSync(path).isDirectory());
  assert.deepEqual(readdirSync(path).sort(), [...expected].sort());
}
function json(dir, name, keys) {
  const path = join(dir, `${name}.json`);
  assert.ok(lstatSync(path).isFile());
  const value = JSON.parse(readFileSync(path, "utf8"));
  assert.deepEqual(Object.keys(value).sort(), [...keys].sort());
  return value;
}
const index = json(root, "index", ["version", "reference", "seasons"]);
assert.equal(index.version, 1);
assert.ok(typeof index.reference === "string" && index.reference.trim() && index.seasons.length);
directory(root, ["index.json", ...index.seasons]);
for (const year of index.seasons) {
  assert.match(year, /^20[0-9]{2}$/);
  const season = join(root, year);
  const { teams } = json(season, "index", ["teams"]);
  directory(season, ["index.json", ...teams]);
  for (const team of teams) {
    assert.match(team, /^[A-Z]{2}$/);
    const dir = join(season, team);
    const { players } = json(dir, "index", ["players"]);
    directory(dir, ["index.json", ...players.map(({ id }) => `${id}.json`)]);
    for (const player of players) {
      assert.deepEqual(Object.keys(player).sort(), ["id", "name", "pitches"]);
      assert.ok(Number.isSafeInteger(player.id) && player.id > 0);
      const stats = json(dir, player.id, ["name", "pitches", "groups"]);
      assert.equal(stats.name, player.name);
      assert.equal(stats.pitches, player.pitches);
      assert.ok(stats.name === null || typeof stats.name === "string");
      let count = 0;
      for (const group of stats.groups) {
        assert.deepEqual(Object.keys(group).sort(), ["average", "maximum", "measured", "pitches", "type"]);
        assert.ok(group.type === null || typeof group.type === "string");
        assert.ok(Number.isSafeInteger(group.pitches) && group.pitches > 0);
        assert.ok(Number.isSafeInteger(group.measured) && group.measured >= 0 && group.measured <= group.pitches);
        assert.ok([group.average, group.maximum].every((v) => group.measured ? Number.isFinite(v) : v === null));
        count += group.pitches;
      }
      assert.equal(count, player.pitches);
    }
  }
}
