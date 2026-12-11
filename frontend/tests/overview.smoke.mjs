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
    if (!artifacts) return;
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(artifacts, filename), animations: "disabled" });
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
  await page.locator(".scene canvas[data-ready=true]").waitFor();
  await page.getByRole("heading", { name: "실제 선수 3D 리플레이" }).waitFor();
  assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), "light");
  for (const field of ["선수", "구단", "경기 날짜", "상대팀", "구종", "구속", "볼카운트", "이닝", "타자", "투구 결과"]) {
    await page.locator(".replay-details dt").getByText(field, { exact: true }).first().waitFor();
  }
  assert.equal(await page.locator(".pitch-detail h3").count(), 2);
  const slider = page.getByRole("slider", { name: "비행 시간" });
  await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
  await page.getByRole("button", { name: "처음으로", exact: true }).click();
  assert.equal(await slider.inputValue(), "0");
  for (const rate of ["1", "2", "0.5"]) {
    await page.getByLabel("재생 속도", { exact: true }).selectOption(rate);
    assert.equal(await page.getByLabel("재생 속도", { exact: true }).inputValue(), rate);
  }
  for (const name of ["포수 시점", "투수 시점", "1루 측면 시점", "3루 측면 시점", "상단 시점", "자유 시점"]) {
    const camera = page.getByRole("button", { name, exact: true });
    await camera.click();
    assert.equal(await camera.getAttribute("aria-pressed"), "true");
  }
  await capture("tracking.png");
  await page.getByRole("button", { name: "2D", exact: true }).click();
  await page.getByRole("img", { name: "2D 측면 투구 궤적" }).first().waitFor();
  await page.getByRole("button", { name: "포수", exact: true }).click();
  await page.getByRole("img", { name: "2D 포수 시점 투구 궤적" }).waitFor();
  assert.equal(await slider.count(), 1);
  await page.reload();
  await page.getByRole("heading", { name: "Pitch Tracking" }).waitFor();
  await page.waitForFunction(() => document.querySelectorAll(".pitch-detail").length === 2);

  const pitcherTeam = first.inning_topbot === "Top" ? first.home_team : first.away_team;
  await navigate(`/tracking?league=KBO&season=${kbo.season}`);
  await page.getByLabel("구단", { exact: true }).selectOption(pitcherTeam);
  await page.waitForURL(new RegExp(`team=${pitcherTeam}`));
  await page.getByLabel("투수", { exact: true }).selectOption(String(first.pitcher_id));
  await page.waitForURL(new RegExp(`player=${first.pitcher_id}`));
  await page.locator(".scene canvas[data-ready=true]").waitFor();
  const trackingRequests = [];
  page.on("request", (request) => {
    if (/\/pitches\/\d+\/trajectory/.test(request.url())) trackingRequests.push(request.url());
  });
  const choices = page.locator(".pitch-list button[aria-pressed=false]");
  for (let count = 2; count <= 5; count++) {
    await choices.first().click();
    await page.waitForFunction((expected) => document.querySelectorAll(".replay-details h3").length === expected, count);
  }
  assert.equal(await choices.first().isDisabled(), true);
  const uniqueRequests = new Set(trackingRequests);
  assert.equal(trackingRequests.length, uniqueRequests.size, "never request an already selected trajectory");
  assert.ok(uniqueRequests.size >= 2 && uniqueRequests.size <= 4, "request only newly selected, uncached pitches");
  const requestsBeforeReselect = uniqueRequests.size;
  const picked = page.locator(".pitch-list button[aria-pressed=true]").last();
  const text = await picked.locator("span").textContent();
  const pickedId = text.match(/#(\d+)/)[1];
  await page.getByRole("button", { name: `투구 ${pickedId} 선택 해제` }).click();
  await page.waitForFunction(() => document.querySelectorAll(".replay-details h3").length === 4);
  await page.locator(".pitch-list button").filter({ hasText: text }).click();
  await page.waitForFunction(() => document.querySelectorAll(".replay-details h3").length === 5);
  assert.equal(trackingRequests.length, requestsBeforeReselect, "cached trajectory is reused after selection is restored");
  await page.getByRole("button", { name: "처음으로", exact: true }).click();
  await page.locator(".pitch-list button").filter({ hasText: text }).click();
  await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
  assert.equal(await page.locator(".replay-details h3").count(), 5);
  await page.getByText("경기·날짜·구종 필터", { exact: true }).click();
  await page.getByLabel("경기", { exact: true }).selectOption(String(game.game_id));
  await page.waitForURL(new RegExp(`game=${game.game_id}`));
  await page.getByLabel("구종", { exact: true }).selectOption(first.pitch_type);
  await page.waitForFunction((type) => {
    const choices = [...document.querySelectorAll(".pitch-list button span")];
    return choices.length && choices.every((choice) => choice.textContent.startsWith(`${type} ·`));
  }, first.pitch_type);

  const { items: pitchers } = await get(`analytics/pitchers?league=KBO&season=${kbo.season}&limit=2`);
  await navigate(`/players?league=KBO&season=${kbo.season}&player=${pitchers[0].player_id}&compare=${pitchers[1].player_id}`);
  await page.getByRole("heading", { name: "구종별 상세 지표" }).waitFor();
  const detailPanel = page.locator(".panel").filter({ has: page.getByRole("heading", { name: "구종별 상세 지표" }) });
  const compared = await detailPanel.locator("table tbody tr td:first-child").allTextContents();
  assert.equal(new Set(compared).size, 2);
  await page.getByRole("img", { name: "선수 기본 실루엣" }).waitFor();
  const playerPitchLink = page.getByRole("link", { name: /^투구 \d+ 리플레이 열기$/ }).first();
  const playerPitch = new URL(await playerPitchLink.getAttribute("href"), base).hash.split("pitch=").at(-1);
  await playerPitchLink.click();
  await page.locator(".pitch-detail h3").getByText(`#${playerPitch}`, { exact: false }).waitFor();
  await page.waitForFunction(() => scrollY < 2);

  await navigate(`/matchup?league=KBO&season=${kbo.season}&player=${first.pitcher_id}&batter=${first.batter_id}`);
  await page.getByRole("heading", { name: "최근 맞대결 투구" }).waitFor();
  const matchup = await get(`ui/matchup?season=${kbo.season}&pitcher_id=${first.pitcher_id}&batter_id=${first.batter_id}`);
  assert.equal(await page.locator(".metric dd").first().textContent(), matchup.summary.pa.toLocaleString("ko-KR"));

  await navigate(`/games?league=KBO&season=${kbo.season}&date=${game.game_date}&game=${game.game_id}`);
  await page.getByRole("heading", { name: "투구 로그" }).waitFor();
  const firstPitchLink = page.getByRole("link", { name: `투구 ${first.pitch_id} 리플레이 열기` });
  await firstPitchLink.click();
  await page.getByRole("heading", { name: "Pitch Tracking" }).waitFor();
  await page.locator(".scene canvas[data-ready=true]").waitFor();
  await page.locator(".pitch-detail h3").getByText(`#${first.pitch_id}`, { exact: false }).waitFor();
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

  await navigate(`/tracking?league=MLB&season=${mlb.season}`);
  await page.getByText(/선택한 투구는 3D 재구성을 지원하지 않습니다/).waitFor();
  assert.equal(await page.locator(".scene canvas").count(), 0);
  await page.locator(".replay-details dt").getByText("상대팀", { exact: true }).waitFor();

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

  console.log("Live six-page UI, KBO/MLB parity, team/pitcher filters, five real trajectories, cache, playback and MLB unsupported state, mobile controls, history and error states passed.");
  console.log(`First desktop load: KPIs ${Math.round(metricsTime)} ms, first Plotly SVG ${Math.round(chartTime)} ms.`);
} finally {
  await browser.close();
}
