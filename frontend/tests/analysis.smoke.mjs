// Pitch Lab, Scouting Report (with a real PDF download) and Data Quality on the public build.
import assert from "node:assert/strict";
import { mkdir, readFile } from "node:fs/promises";
import { join } from "node:path";
import { chromium } from "playwright";

const base = process.env.PITCHFLOW_PUBLIC_URL ?? "http://127.0.0.1:3001/";
const artifactDir = process.env.PITCHFLOW_VISUAL_DIR;
const allowed = process.env.PITCHFLOW_WIDTHS?.split(",").map(Number);
const sizes = [[1920, 1080], [1440, 950], [1024, 768], [768, 1024], [430, 932], [390, 844], [375, 667]].filter(([w]) => !allowed || allowed.includes(w));
if (artifactDir) await mkdir(artifactDir, { recursive: true });
const args = ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"];
const launch = (extra = args) => chromium.launch({ executablePath: process.env.CHROMIUM_PATH, args: extra });
const read = async (path) => { const r = await fetch(new URL(path, base)); assert.equal(r.status, 200, path); return r.json(); };
const to = (hash) => new URL(`#${hash}`, base).href;
const pitcher = (await read("data/players/index.json")).items.filter((p) => p.season === "2023").sort((a, b) => b.pitch_count - a.pitch_count)[0];
const report = await read(`data/reports/2023-${pitcher.player_id}.json`);
const tunnel = await read(`data/tunneling/2023-${pitcher.player_id}.json`);
const quality = await read("data/quality/COLLEGE.json");
let checks = 0;
const ok = (value, message) => { assert.ok(value, message); checks += 1; };

const browser = await launch();
try {
  for (const [width, height] of sizes) {
    const mobile = width < 900;
    const page = await browser.newPage({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, acceptDownloads: true });
    page.setDefaultTimeout(30000);
    const errors = [];
    page.on("pageerror", (error) => errors.push(error.message));
    page.on("console", (m) => { if (m.type() === "error" && !m.text().includes("accounts.google")) errors.push(m.text()); });
    page.on("response", (r) => { if (r.status() >= 400 && r.url().startsWith(base)) errors.push(`${r.status()} ${r.url()}`); });
    const capture = async (name) => {
      ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${width}px ${name} overflows`);
      if (artifactDir) await page.screenshot({ path: join(artifactDir, `${width}-${name}.png`), fullPage: true, animations: "disabled" });
    };
    const nav = async (label) => {
      const menu = page.getByRole("button", { name: "☰ 메뉴" });
      if (await menu.isVisible()) await menu.click();
      await page.getByRole("navigation", { name: "주 메뉴" }).getByRole("link", { name: label, exact: true }).click();
      await page.getByRole("heading", { name: label, exact: true, level: 1 }).waitFor();
    };
    const group = (name) => page.getByRole("group", { name });

    // Pitch Lab
    await page.goto(to("/?league=COLLEGE"));
    await nav("Pitch Lab");
    const canvas = page.locator("canvas.flight-canvas");
    await page.locator('canvas[data-ready="true"]').waitFor();
    await page.getByRole("searchbox", { name: "투수 검색" }).fill(String(pitcher.player_id).slice(-5));
    await page.getByLabel("투수", { exact: true }).selectOption(String(pitcher.player_id));
    const value = (key) => page.locator(`[data-metric="${key}"] dd`).innerText();
    const expected = tunnel.pairs[0];
    for (const key of ["release_distance_cm", "tunnel_distance_cm", "plate_distance_cm", "separation_cm"]) {
      ok(Math.abs(parseFloat(await value(key)) - expected[key]) <= 0.06, `${key} differs from the published value`);
    }
    const before = await value("tunnel_distance_cm");
    await page.getByLabel("터널링 기준 거리").fill("40");
    ok(before !== await value("tunnel_distance_cm"), "reference distance has no effect");
    await page.getByRole("button", { name: "23.8 ft로 되돌리기" }).click();
    assert.equal(await value("tunnel_distance_cm"), before);
    for (const view of ["포수 시점", "투수 시점", "1루 측면 시점", "상단 시점", "우타자 시점"]) {
      await page.getByRole("button", { name: view }).click();
      ok(await page.getByRole("button", { name: view }).getAttribute("aria-pressed") === "true", view);
    }
    if (width === 1440 && artifactDir) await canvas.screenshot({ path: join(artifactDir, "1440-batter-view.png") });
    await page.getByLabel("재생 속도").selectOption("0.1");
    await group("시간 맞춤").getByRole("button", { name: "같은 진행률" }).click();
    await page.getByRole("button", { name: "재생", exact: true }).click();
    await page.waitForFunction(() => Number(document.querySelector(".playback output").textContent.split("/")[0]) > 15);
    await page.getByRole("button", { name: "일시정지" }).click();
    await page.getByRole("button", { name: "카메라 초기화" }).click();
    await group("비교 방식").getByRole("button", { name: "궤적 분포" }).click();
    await page.locator('canvas[data-ready="true"]').waitFor();
    if (width === 1440 && artifactDir) await canvas.screenshot({ path: join(artifactDir, "1440-spread.png") });
    await group("비교 방식").getByRole("button", { name: "개별 투구" }).click();
    await page.getByRole("checkbox").and(page.locator(":not(:checked)")).first().check();
    ok(await page.locator(".flight-legend").first().locator("li").count() === 3, "third pitch was not added");
    await group("비교 방식").getByRole("button", { name: "한 투구 재생" }).click();
    ok(await page.locator(".flight-legend").first().locator("li").count() === 1, "single mode shows one pitch");
    await group("비교 방식").getByRole("button", { name: "대표 궤적" }).click();
    await page.getByLabel("볼카운트").selectOption("0-0");
    const opening = tunnel.groups.flatMap((g) => g.pitches).filter((p) => p.balls === 0 && p.strikes === 0 && p.type === tunnel.groups[0].type).length;
    ok((await group("구종 표시").getByRole("button").first().innerText()).endsWith(` ${opening}`), "count filter differs from the data");
    await page.getByRole("button", { name: "필터 초기화" }).click();
    await page.getByRole("region", { name: "거리별 궤적 간격" }).locator(".scatterlayer path").first().waitFor();
    await group("보기 방식").getByRole("button", { name: "2D" }).click();
    await page.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();
    await group("보기 방식").getByRole("button", { name: "3D" }).click();
    await page.locator('canvas[data-ready="true"]').waitFor();
    await capture("pitch-lab");

    // Scouting Report
    await page.goto(to(`/scouting?league=COLLEGE&season=2023&player=${pitcher.player_id}`));
    await page.getByRole("heading", { name: pitcher.player_name }).waitFor();
    const whiff = report.kpis.find((k) => k.key === "whiff_pct");
    ok((await page.locator('[data-kpi="whiff_pct"]').innerText()).includes(`${whiff.numerator} / ${whiff.denominator}`), "whiff denominator");
    await page.getByRole("region", { name: "구종별 구속 상자 그림" }).locator(".box").first().waitFor();
    await page.getByLabel("값", { exact: true }).selectOption("whiff");
    await page.getByRole("img", { name: "전체 구종 헛스윙률 히트맵" }).waitFor();
    await page.getByLabel("값", { exact: true }).selectOption("pitches");
    await group("상황 구분").getByRole("button", { name: "볼카운트" }).click();
    await page.getByRole("rowheader", { name: "3-2" }).waitFor();
    if (width === 1440 || width === 390) {
      const [download] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "PDF 다운로드" }).click()]);
      ok(/^PITCHFLOW_.+_2023_Scouting_Report\.pdf$/.test(download.suggestedFilename()), download.suggestedFilename());
      const bytes = await readFile(await download.path());
      ok(bytes.subarray(0, 5).toString() === "%PDF-", "not a PDF");
      ok((bytes.toString("latin1").match(/\/Type\s*\/Page\b/g) ?? []).length === 4, "the PDF must have four pages");
      if (artifactDir) await download.saveAs(join(artifactDir, `${width}-${download.suggestedFilename()}`));
    }
    await capture("scouting-report");

    // Data Quality
    await nav("Data Quality");
    ok((await page.locator(".metric dd").first().innerText()) === `${quality.overall.toFixed(2)}%`, "overall rate");
    await page.getByRole("button", { name: /PostgreSQL 적재/ }).click();
    ok((await page.locator(".stage-detail").first().innerText()).includes("기록 없음"), "an unrecorded stage must say so");
    await page.getByRole("searchbox", { name: "규칙 검색" }).fill("구속 누락");
    ok(await page.locator(".quality-rules tbody tr").count() === 1, "rule search");
    await page.getByRole("button", { name: "보기" }).click();
    ok(await page.locator(".rule-detail tbody tr").count() === quality.issues.filter((i) => i.rule_id === "C02").length, "issue rows");
    await page.getByRole("searchbox", { name: "규칙 검색" }).fill("");
    await page.getByLabel("상태", { exact: true }).selectOption("warn");
    ok(await page.locator(".quality-rules > .scroll tbody tr").count() === quality.results.filter((r) => r.status === "warn").length, "status filter");
    await page.getByLabel("상태", { exact: true }).selectOption("");
    await page.getByRole("region", { name: "경기별 이상 데이터 히트맵" }).locator(".hm image").waitFor();
    await capture("data-quality");
    await page.goto(to("/quality?league=KBO"));
    await page.getByText("과거 집계 기록").waitFor();
    ok((await page.locator(".metric").nth(2).innerText()).includes("882,451"), "recorded KBO pitches");
    await capture("data-quality-kbo");
    await page.goto(to("/pitch-lab?league=KBO"));
    await page.getByRole("note").getByText("대학 야구 공개 계측으로 보여 드립니다").waitFor();
    assert.deepEqual(errors, [], `${width}px browser errors`);
    await page.close();
    console.log(`${width}px passed`);
  }
} finally { await browser.close(); }

const plain = await launch(["--disable-gpu", "--disable-3d-apis"]);
try {
  const page = await plain.newPage({ viewport: { width: 390, height: 844 } });
  await page.goto(to("/pitch-lab?league=COLLEGE"));
  await page.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();
  ok(await page.getByText("WebGL 3D를 사용할 수 없어").isVisible(), "2D fallback message");
  console.log("WebGL fallback passed");
} finally { await plain.close(); }
console.log(`${checks} checks passed`);
