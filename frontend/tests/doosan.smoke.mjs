import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const base = process.env.PITCHFLOW_UI_URL ?? "http://127.0.0.1:3000/";
const output = process.env.PITCHFLOW_UI_ARTIFACTS;
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH,
  args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"] });
try {
  if (output) await mkdir(output, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 } });
  page.setDefaultTimeout(25000);
  const errors = [];
  page.on("pageerror", (err) => errors.push(err.message));
  await page.goto(base);
  await page.getByRole("link", { name: "두산 선수" }).click();
  const search = page.getByRole("searchbox", { name: "선수 이름 또는 ID 검색" });
  await search.fill("곽빈");
  const pitcher = page.getByLabel("투수", { exact: true });
  await pitcher.locator("option").filter({ hasText: "곽빈" }).waitFor({ state: "attached" });
  assert.equal(await pitcher.locator("option").count(), 2);
  await pitcher.selectOption({ label: await pitcher.locator("option").filter({ hasText: "곽빈" }).textContent() });
  await page.getByRole("link", { name: "이 투수의 3D 리플레이" }).waitFor();
  await page.locator(".plot-wrap .main-svg").first().waitFor();
  if (output) await page.screenshot({ path: `${output}/doosan-player.png`, fullPage: true });
  await page.getByRole("link", { name: "이 투수의 3D 리플레이" }).click();
  await page.locator("canvas[data-ready=true]").waitFor();
  await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]")?.value) > 0);
  await page.locator(".pitch-detail").getByText("곽빈", { exact: true }).waitFor();
  assert.equal(await page.locator("input[type=file]").count(), 0);
  if (output) await page.screenshot({ path: `${output}/doosan-replay.png`, fullPage: true });
  await page.goto(base);
  await page.getByRole("link", { name: "두산 경기" }).click();
  await page.getByLabel("경기", { exact: true }).locator("option").filter({ hasText: /\bOB\b/ }).first().waitFor({ state: "attached" });
  await page.locator(".plot-wrap .main-svg").first().waitFor();
  if (output) await page.screenshot({ path: `${output}/doosan-game.png`, fullPage: true });
  assert.deepEqual(errors, []);
  console.log("Doosan player search, analysis, automatic 3D replay and game analysis passed.");
} finally {
  await browser.close();
}
