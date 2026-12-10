// Live UI tests use previously imported datasets and the real PostgreSQL API.
// Only empty and HTTP error responses are simulated after the real checks.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium } from "playwright";

const base = process.env.PITCHFLOW_UI_URL ?? "http://127.0.0.1:3000/";
const api = process.env.PITCHFLOW_TEST_API ?? new URL("/api/v1/", base).href;
const artifacts = process.env.PITCHFLOW_UI_ARTIFACTS;
if (artifacts) await mkdir(artifacts, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
try {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(20000);
  const errors = [];
  page.on("pageerror", (error) => errors.push(error.message));
  const get = async (path) => {
    const response = await page.request.get(new URL(path, api).href);
    assert.equal(response.status(), 200, path);
    return response.json();
  };
  const navigate = async (hash) => page.goto(new URL(`#${hash}`, base).href);
  const capture = async (filename) => {
    if (artifacts) await page.screenshot({ path: resolve(artifacts, filename), animations: "disabled" });
  };
  const launchTime = performance.now();
  await page.goto(base);
  await page.getByRole("heading", { name: "Overview", exact: true }).waitFor();
  const league = page.getByRole("group", { name: "리그", exact: true });
  assert.equal(await league.getByRole("link", { name: "KBO", exact: true }).getAttribute("aria-current"), "true");
  const { items: [kbo] } = await get("ui/catalog?league=KBO");
  await page.locator(".metric dd").first().waitFor();
  const metricsTime = performance.now() - launchTime;
  await page.locator(".plot-wrap .main-svg").first().waitFor();
  const chartTime = performance.now() - launchTime;
  const summary = await get(`ui/overview?league=KBO&season=${kbo.season}`);
  const metrics = await page.locator(".metric dd").allTextContents();
  assert.equal(metrics[1], summary.metrics.pitch_count.toLocaleString("ko-KR"));
  const team = summary.teams[0].team;
  await page.getByLabel("구단", { exact: true }).selectOption(team);
  const filtered = await get(`ui/overview?league=KBO&season=${kbo.season}&team=${team}`);
  await page.waitForFunction((expected) => document.querySelectorAll(".metric dd")[1]?.textContent === expected,
    filtered.metrics.pitch_count.toLocaleString("ko-KR"));
  await navigate("/?league=KBO");
  await page.locator(".plot-wrap .main-svg").first().waitFor();
  await capture("overview.png");

  const { items: [game] } = await get(`games?league=KBO&game_date=${kbo.latest_date}&limit=1`);
  const { items: pitches } = await get(`ui/pitches?league=KBO&season=${kbo.season}&game_id=${game.game_id}&limit=30`);
  const good = [];
  for (const pitch of pitches) {
    const result = await get(`pitches/${pitch.pitch_id}/trajectory?league=KBO`);
    if (result.trajectory.status === "ready") good.push(pitch);
    if (good.length === 2) break;
  }
  assert.equal(good.length, 2);
  const [first, second] = good;
  await navigate(`/tracking?league=KBO&season=${kbo.season}&game=${game.game_id}&picks=${first.pitch_id},${second.pitch_id}`);
  await page.getByRole("heading", { name: "Pitch Tracking" }).waitFor();
  await page.locator(".scene canvas").first().waitFor();
  assert.equal(await page.locator(".pitch-detail h3").count(), 2);
  const slider = page.getByRole("slider", { name: "비행 시간" });
  await page.getByRole("button", { name: "재생", exact: true }).click();
  await page.waitForFunction(() => Number(document.querySelector("input[type=range]").value) > 0);
  await page.getByRole("button", { name: "포수 시점", exact: true }).click();
  await page.getByRole("button", { name: "자유 시점", exact: true }).click();
  await capture("tracking.png");
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await page.getByRole("img", { name: "2D 측면 투구 궤적" }).first().waitFor();
  assert.equal(await slider.count(), 1);
  await page.reload();
  await page.getByRole("heading", { name: "Pitch Tracking" }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".pitch-detail").length === 2);

  const { items: pitchers } = await get(`analytics/pitchers?league=KBO&season=${kbo.season}&limit=2`);
  await navigate(`/players?league=KBO&season=${kbo.season}&player=${pitchers[0].player_id}&compare=${pitchers[1].player_id}`);
  await page.getByRole("heading", { name: "구종별 상세 지표" }).waitFor();
  const compared = await page.locator("table tbody tr td:first-child").allTextContents();
  assert.equal(new Set(compared).size, 2);

  await navigate(`/matchup?league=KBO&season=${kbo.season}&player=${first.pitcher_id}&batter=${first.batter_id}`);
  await page.getByRole("heading", { name: "최근 맞대결 투구" }).waitFor();
  const matchup = await get(`ui/matchup?season=${kbo.season}&pitcher_id=${first.pitcher_id}&batter_id=${first.batter_id}`);
  assert.equal(await page.locator(".metric dd").first().textContent(), matchup.summary.pa.toLocaleString("ko-KR"));

  await navigate(`/games?league=KBO&season=${kbo.season}&date=${game.game_date}&game=${game.game_id}`);
  await page.getByRole("heading", { name: "투구 로그" }).waitFor();
  const firstPitchLink = page.locator("table a").first();
  await firstPitchLink.click();
  await page.getByRole("heading", { name: "Pitch Tracking" }).waitFor();
  await page.goBack();
  await page.getByRole("heading", { name: "Game Analysis" }).waitFor();

  await navigate("/data?league=KBO");
  await page.getByRole("heading", { name: "원본 → 적재 대사" }).waitFor();
  assert.equal(await page.getByRole("cell", { name: "386", exact: true }).count(), 1);
  await page.getByRole("button", { name: /^#\d+$/ }).first().click();
  await page.getByRole("heading", { name: /품질 결과/ }).waitFor();

  await navigate("/?league=MLB");
  await page.locator(".metric dd").first().waitFor();
  const { items: [mlb] } = await get("ui/catalog?league=MLB");
  assert.equal(await league.getByRole("link", { name: "MLB", exact: true }).getAttribute("aria-current"), "true");
  const mlbSummary = await get(`ui/overview?league=MLB&season=${mlb.season}`);
  assert.equal(await page.locator(".metric dd").nth(1).textContent(), mlbSummary.metrics.pitch_count.toLocaleString("ko-KR"));

  const overviewPath = /\/api\/v1\/ui\/overview/;
  const fakeHeaders = { "access-control-allow-origin": new URL(base).origin };
  await page.route(overviewPath, (route) => route.fulfill({ headers: fakeHeaders, json: { metrics: { pitch_count: 0 } } }));
  await navigate("/?league=KBO");
  await page.getByText("선택한 범위에 투구가 없습니다.").waitFor();
  assert.equal(await page.locator(".metric dd").count(), 0);
  await page.unroute(overviewPath);
  await page.route(overviewPath, (route) => route.fulfill({ headers: fakeHeaders, status: 503 }));
  await navigate("/?league=MLB");
  await page.getByRole("alert").waitFor();
  assert.equal(await page.locator(".metric dd").count(), 0);
  assert.deepEqual(errors, []);

  const phone = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await phone.goto(new URL(`#/tracking?league=KBO&season=${kbo.season}&pitch=${first.pitch_id}`, base).href);
  await phone.getByRole("heading", { name: "Pitch Tracking" }).waitFor();
  const catcherView = phone.getByRole("button", { name: "포수 시점", exact: true });
  await catcherView.tap();
  assert.equal(await catcherView.getAttribute("aria-pressed"), "true");
  await phone.getByRole("button", { name: "2D", exact: true }).tap();
  await phone.getByRole("img", { name: "2D 측면 투구 궤적" }).first().waitFor();
  assert.equal(await phone.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  await phone.getByRole("button", { name: /메뉴/ }).tap();
  await phone.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: "Overview" }).tap();
  await phone.getByRole("heading", { name: "Overview", exact: true }).waitFor();

  console.log("Live six-page UI, KBO/MLB parity, two real trajectories, playback, mobile controls, history and error states passed.");
  console.log(`First desktop load: KPIs ${Math.round(metricsTime)} ms, first Plotly SVG ${Math.round(chartTime)} ms.`);
} finally {
  await browser.close();
}
