import assert from "node:assert/strict";
import { chromium } from "playwright";

const base = process.env.PITCHFLOW_PUBLIC_URL ?? "https://yeninni.github.io/pitchflow/";
if (process.env.PITCHFLOW_SOURCE_SHA) {
  const response = await fetch(new URL("build-info.json", base));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source_commit, process.env.PITCHFLOW_SOURCE_SHA);
}
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH });
try {
  for (const [width, height] of [[1440, 900], [390, 844]]) {
    const page = await browser.newPage({ viewport: { width, height }, isMobile: width < 600, hasTouch: width < 600 });
    const loaded = [];
    page.on("request", (request) => loaded.push(new URL(request.url()).pathname));
    await page.goto(base);
    await page.getByRole("link", { name: "KBO 선수 검색", exact: true }).click();
    const search = page.getByRole("searchbox", { name: "선수 이름 또는 구단" });
    await page.getByText("검색 결과 14명 · 공개 표본 14명", { exact: true }).waitFor();
    await search.fill("두산");
    await page.getByText("검색 결과 3명 · 공개 표본 14명", { exact: true }).waitFor();
    await page.getByRole("button", { name: "이영하 · 두산 베어스", exact: true }).click();
    await page.getByRole("heading", { name: "이영하", exact: true }).waitFor();
    await search.fill("원태인");
    await page.getByRole("button", { name: "원태인 · 삼성 라이온즈", exact: true }).click();
    await page.getByRole("heading", { name: "원태인", exact: true }).waitFor();
    const won = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "2026", exact: true }) });
    assert.deepEqual(await won.getByRole("cell").allTextContents(), ["26", "7", "9", "4.52", "145 1/3", "117"]);
    for (const team of ["두산", "삼성", "LG", "KT", "키움", "한화", "NC", "롯데", "KIA", "SSG"]) {
      await search.fill(team);
      await page.locator(".directory-chips button").first().waitFor();
    }
    await search.fill("소형준");
    await page.getByRole("heading", { name: "소형준", exact: true }).waitFor();
    const so = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "2021", exact: true }) });
    assert.deepEqual(await so.getByRole("cell").allTextContents(), ["24", "7", "7", "4.16", "119", "85"]);
    await search.fill("이름 없음");
    await page.getByText("공개 표본에서 일치하는 선수를 찾지 못했습니다.", { exact: true }).waitFor();
    assert.equal(await page.getByRole("heading", { name: "곽빈", exact: true }).count(), 0);
    await search.fill("곽빈");
    await page.getByRole("button", { name: "곽빈 · 두산 베어스" }).click();
    await page.getByRole("heading", { name: "곽빈", exact: true }).waitFor();
    const row = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "2026", exact: true }) });
    assert.deepEqual(await row.getByRole("cell").allTextContents(), ["27", "11", "7", "2.24", "161", "197"]);
    const past = page.getByRole("row").filter({ has: page.getByRole("rowheader", { name: "2024", exact: true }) });
    assert.deepEqual(await past.getByRole("cell").allTextContents(), ["30", "15", "9", "4.24", "167 2/3", "154"]);
    const sources = page.getByRole("link", { name: "CC BY-SA 4.0", exact: true });
    assert.equal(await sources.getAttribute("href"), "https://creativecommons.org/licenses/by-sa/4.0/");
    assert.ok((await page.getByRole("link", { name: "KBO 공식 기록에서 대조" }).getAttribute("href")).endsWith("playerId=68220"));
    assert.ok(loaded.some((path) => path.endsWith("/kbo-player-profiles.json")));
    assert.ok(loaded.every((path) => !path.includes("/api/v1/") && !path.includes("/kbo-aggregates/")));
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    await page.close();
    console.log(`${width}×${height}: KBO roster, team search, profile switching and season rows verified.`);
  }
} finally {
  await browser.close();
}
