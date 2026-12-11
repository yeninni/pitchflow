// Loopback-only. Requires the already loaded KBO API and a local HTTPS listener on that API.
import assert from "node:assert/strict";
import { chromium } from "playwright";

const ui = "http://127.0.0.1:3001/pitchflow/";
const api = "http://127.0.0.1:8100/api/v1/";
const tls = "https://127.0.0.1:8443/api/v1";
async function get(path) {
  const response = await fetch(new URL(path, api));
  assert.ok(response.ok, path);
  return response.json();
}
const { items: [season] } = await get("ui/catalog?league=KBO");
const { items: [game] } = await get(`games?league=KBO&game_date=${season.latest_date}&limit=1`);
const { items } = await get(`ui/pitches?league=KBO&season=${season.season}&game_id=${game.game_id}&limit=10`);
const entries = [];
for (const pitch of items.filter((row) => row.replay_candidate)) {
  const reply = await get(`pitches/${pitch.pitch_id}/trajectory?league=KBO`);
  if (reply.trajectory.status === "ready") entries.push(reply);
  if (entries.length === 2) break;
}
assert.equal(entries.length, 2);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  for (const [mode, data] of [["snapshot", { entries }], ["api", { baseUrl: tls }]]) {
    const page = await browser.newPage({ ignoreHTTPSErrors: true });
    const errors = [], apiTraffic = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("response", (response) => { if (response.url().startsWith(tls)) apiTraffic.push(response.status()); });
    await page.route("**/public-replay.json", (route) => route.fulfill({
      json: { version: 1, mode, approval: "Local test using existing PostgreSQL", ...data },
    }));
    await page.goto(new URL("#/tracking?league=KBO", ui).href);
    await page.getByRole("heading", { name: "실제 선수 3D 리플레이" }).waitFor();
    await page.locator("canvas[data-ready=true]").waitFor();
    await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
    assert.equal(await page.getByLabel("궤적 JSON 선택").isVisible(), false);
    assert.equal(await page.getByRole("heading", { name: "시뮬레이션 투구장" }).count(), 0);
    const { pitcher_id, pitch_id } = entries[0].pitch;
    await page.getByLabel("투수", { exact: true }).selectOption(String(pitcher_id));
    await page.waitForURL(new RegExp(`player=${pitcher_id}`));
    const pitch = page.locator(".pitch-list button").filter({ hasText: `#${pitch_id}` }).first();
    await pitch.waitFor();
    assert.match(await pitch.textContent(), /상대 타자 .*결과/);
    await pitch.click();
    await page.locator(".pitch-detail").getByRole("heading", { name: new RegExp(`#${pitch_id}$`) }).waitFor();
    await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
    if (mode === "api") assert.ok(apiTraffic.length >= 5 && apiTraffic.every((status) => status === 200));
    else assert.deepEqual(apiTraffic, []);
    assert.deepEqual(errors, []);
    await page.close();
    console.log(`${mode}: live KBO selection, on-load 3D playback and on-click replay passed on loopback.`);
  }
} finally {
  await browser.close();
}
