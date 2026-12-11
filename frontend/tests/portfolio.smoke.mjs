import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { chromium, webkit } from "playwright";

const base = process.env.PITCHFLOW_PUBLIC_URL ?? "http://127.0.0.1:3001/";
const artifactDir = process.env.PITCHFLOW_VISUAL_DIR;
const engine = process.env.PITCHFLOW_BROWSER ?? "chromium";
const allowedWidths = process.env.PITCHFLOW_WIDTHS?.split(",").map(Number);
const browser = engine === "webkit" ? await webkit.launch({ executablePath: process.env.WEBKIT_PATH }) : await chromium.launch({
  executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
});
if (artifactDir) await mkdir(artifactDir, { recursive: true });
const to = (hash) => new URL(`#${hash}`, base).href;
const combinations = [[1440, 950], [375, 667], [390, 844], [430, 932], [820, 1180]];
try {
  for (const [width, height] of combinations) {
    if (allowedWidths && !allowedWidths.includes(width)) continue;
    const mobile = width < 900;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile });
    page.setDefaultTimeout(24000);
    const errors = [], wrongRequests = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (message) => { if (message.text().includes("two children with the same key")) errors.push(message.text()); });
    page.on("response", (response) => {
      if (response.status() >= 400 && response.url().startsWith(base)) wrongRequests.push(`${response.status()} ${response.url()}`);
    });
    if (process.env.PITCHFLOW_LOCAL_SUMMARY) await page.route("**/summary.json", (route) =>
      route.fulfill({ path: process.env.PITCHFLOW_LOCAL_SUMMARY, contentType: "application/json" }));
    const title = (name) => page.getByRole("heading", { name, exact: true });
    const capture = async (name) => {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px ${name} overflows`);
      if (artifactDir) {
        await page.evaluate(() => window.scrollTo(0, 0));
        await page.screenshot({ path: join(artifactDir, `${engine}-${width}-${name}.png`), fullPage: true, animations: "disabled" });
      }
    };
    const nav = async (label) => {
      const mobileMenu = page.getByRole("button", { name: "☰ 메뉴" });
      if (await mobileMenu.isVisible()) await mobileMenu.click();
      await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: label }).click();
      await title(label).waitFor();
    };
    if (process.env.PITCHFLOW_SOURCE_SHA) {
      const response = await page.request.get(new URL("build-info.json", base).href);
      assert.equal(response.status(), 200);
      assert.equal((await response.json()).source_commit, process.env.PITCHFLOW_SOURCE_SHA);
    }
    const response = await page.request.get(new URL("college-scrimmages.json", base).href);
    assert.equal(response.status(), 200);
    const data = await response.json();
    const pitch = data.pitches[0];
    assert.equal(data.quality.rows, 3344);
    assert.equal(data.quality.ready, 3339);
    const replay = page.getByRole("img", { name: "3D 재구성 궤적" });

    await page.goto(base);
    await title("Overview").waitFor();
    await page.getByRole("link", { name: /실측 3D 리플레이 열기/ }).waitFor();
    await page.getByRole("region", { name: "연도별 평균 구속" }).locator(".main-svg").first().waitFor();
    await page.getByRole("region", { name: "투구 위치 분포" }).locator(".hm image").waitFor();
    await capture("overview");

    await nav("Player Lab");
    await page.getByRole("searchbox", { name: "투수 검색" }).fill(pitch.pitcher);
    await page.getByLabel("투수", { exact: true }).selectOption(pitch.pitcher);
    await title(`선수 ID ${pitch.pitcher}`).waitFor();
    await page.getByRole("img", { name: "선수 기본 실루엣" }).evaluate((img) => img.decode());
    await page.getByRole("region", { name: "구종별 구속 분포" }).locator(".box").first().waitFor();
    await page.getByRole("region", { name: "스트라이크존 히트맵" }).locator(".hm image").waitFor();
    await page.getByRole("region", { name: "릴리스 산점도" }).locator(".scatterlayer .point").first().waitFor();
    const pitcherRows = data.pitches.filter((row) => row.pitcher === pitch.pitcher && data.games.find((g) => g.id === row.game).date.startsWith("2023"));
    assert.equal(await page.locator(".metric dd").first().textContent(), pitcherRows.length.toLocaleString("ko-KR"));
    await capture("player-lab");

    await nav("Game Analysis");
    await page.getByLabel("경기", { exact: true }).selectOption(String(data.games[1].id));
    await page.waitForURL(new RegExp(`game=${data.games[1].id}(?:&|$)`));
    await title(`팀 ${data.games[1].teams[0].slice(-1)} vs 팀 ${data.games[1].teams[1].slice(-1)}`).waitFor();
    await title("이닝별 경기 타임라인").waitFor();
    await title("타석 투구 시퀀스").waitFor();
    await page.getByRole("region", { name: "경기 투구 순번별 구속" }).locator(".scatterlayer .point").first().waitFor();
    await capture("game-analysis");
    const firstReplay = page.getByRole("link", { name: "3D 재생", exact: true }).first();
    const gamePitch = Number(new URL(await firstReplay.getAttribute("href"), base).hash.match(/pitch=(\d+)/)[1]);
    await firstReplay.click();
    await page.locator("canvas[data-ready=true]").waitFor();
    await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]")?.value) > .03);
    assert.ok(await replay.isVisible());
    await page.getByRole("heading", { name: new RegExp(`#${gamePitch}$`) }).waitFor();
    assert.equal(await page.locator("input[type=file]").count(), 0);
    await page.getByRole("button", { name: "포수 시점", exact: true }).click();
    assert.equal(await page.getByRole("button", { name: "포수 시점", exact: true }).getAttribute("aria-pressed"), "true");
    const beforeZoom = await replay.getAttribute("data-camera");
    await page.getByRole("button", { name: "확대", exact: true }).click();
    assert.notEqual(await replay.getAttribute("data-camera"), beforeZoom);
    await page.getByRole("button", { name: "자유 시점", exact: true }).click();
    const candidates = page.locator(".pitch-list button:not([aria-pressed=true])");
    await candidates.first().click();
    await page.waitForURL(/picks=/);
    await page.waitForFunction(() => document.querySelectorAll(".flight-legend li").length === 2);
    await page.locator("canvas[data-ready=true]").waitFor();
    await page.getByRole("button", { name: "투구 시퀀스 재생" }).click();
    await page.getByText(/시퀀스 2\//).waitFor();
    await page.getByRole("button", { name: "시퀀스 종료" }).click();
    await page.locator("canvas[data-ready=true]").waitFor();
    await title("홈플레이트 통과 위치").waitFor();
    const frame = await replay.screenshot();
    const hasField = await page.evaluate(async (base64) => {
      const image = new Image();
      image.src = `data:image/png;base64,${base64}`;
      await image.decode();
      const canvas = document.createElement("canvas");
      canvas.width = image.width;
      canvas.height = image.height;
      const ctx = canvas.getContext("2d");
      ctx.drawImage(image, 0, 0);
      const { data } = ctx.getImageData(0, 0, image.width, image.height);
      let grass = 0;
      for (let i = 0; i < data.length; i += 4) {
        if (data[i + 1] > data[i] + 10 && data[i + 1] > data[i + 2] + 7) grass++;
      }
      return grass / (image.width * image.height) > .05;
    }, frame.toString("base64"));
    assert.equal(hasField, true, "3D replay produced visible grass pixels");
    await capture("pitch-tracking");
    await replay.evaluate((canvas) => canvas.dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
    await page.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();

    await nav("Matchup");
    await page.getByRole("searchbox", { name: "투수 검색" }).fill(pitch.pitcher);
    await page.getByLabel("투수", { exact: true }).selectOption(pitch.pitcher);
    await page.getByRole("searchbox", { name: "타자 검색" }).fill(pitch.batter);
    await page.getByLabel("타자", { exact: true }).selectOption(pitch.batter);
    await title("구종별 상대 성적").waitFor();
    await title("볼카운트별 구종 선택").waitFor();
    const pair = pitcherRows.filter((p) => p.batter === pitch.batter);
    await page.locator(".metric dd").first().filter({ hasText: new RegExp(`^${pair.length}$`) }).waitFor();
    await page.getByRole("link", { name: "선택 투구 3D 재생" }).waitFor();
    await capture("matchup");

    await nav("Data Engineering");
    await title("DB와 API 대사").waitFor();
    await title("원본 컬럼별 결측률").waitFor();
    await title("SQL 실행 계획").waitFor();
    await title("ETL 실행 이력").waitFor();
    await capture("data-engineering");

    await page.goto(to("/players?league=MLB"));
    await page.getByRole("searchbox", { name: "투수 이름 검색" }).fill("Gerrit Cole");
    await page.getByLabel("투수", { exact: true }).selectOption("coleg001");
    await title("Gerrit Cole").waitFor();
    await layouts();
    assert.deepEqual(errors, []);
    assert.deepEqual(wrongRequests, []);
    console.log(`${engine} ${browser.version()} ${width}×${height}: all six public flows and Retrosheet name search passed`);
    await page.close();

    async function layouts() {
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    }
  }
} finally {
  await browser.close();
}
