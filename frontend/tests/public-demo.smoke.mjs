// The optional local input must be an actual, authorized PITCHFLOW trajectory response.
// Playwright reads it into the browser and never ships it to the site.
import assert from "node:assert/strict";
import { chromium, webkit } from "playwright";

const base = process.env.PITCHFLOW_PUBLIC_URL ?? "http://127.0.0.1:3001/pitchflow/";
const sourceSha = process.env.PITCHFLOW_SOURCE_SHA;
const input = process.env.PITCHFLOW_TRAJECTORY_JSON;
const browsers = (process.env.PITCHFLOW_BROWSERS ?? "chromium,webkit").split(",");
const widths = [[375, 667], [390, 844], [430, 932], [820, 1180]];
const to = (path) => new URL(`#${path}`, base).href;

if (sourceSha) {
  const response = await fetch(new URL("build-info.json", base));
  assert.equal(response.status, 200);
  assert.equal((await response.json()).source_commit, sourceSha);
}

async function layouts(page) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), page.url());
}

async function assertCameraChanges(page, canvas, engine) {
  const box = await canvas.boundingBox();
  assert.ok(box);
  const previous = await canvas.getAttribute("data-camera");
  if (engine === "chromium") {
    const cdp = await page.context().newCDPSession(page);
    const cursor = (dx, dy, id = 1) => ({ x: box.x + box.width * 0.5 + dx, y: box.y + box.height * 0.5 + dy, id });
    const send = (type, touchPoints) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints });
    await send("touchStart", [cursor(-30, 0)]);
    await send("touchMove", [cursor(25, 15)]);
    await send("touchEnd", []);
    const rotated = await canvas.getAttribute("data-camera");
    assert.notEqual(rotated, previous, "native Chromium touch drag");
    const zoomOf = (value) => Number(value.split(",")[2]);
    await send("touchStart", [cursor(-25, 0), cursor(25, 0, 2)]);
    await send("touchMove", [cursor(-65, 0), cursor(65, 0, 2)]);
    await send("touchEnd", []);
    const zoomed = zoomOf(await canvas.getAttribute("data-camera"));
    assert.ok(zoomed > zoomOf(rotated), "native Chromium pinch-out");
    await send("touchStart", [cursor(-64, 0), cursor(64, 0, 2)]);
    await send("touchMove", [cursor(-33, 0), cursor(33, 0, 2)]);
    await send("touchEnd", []);
    assert.ok(zoomOf(await canvas.getAttribute("data-camera")) < zoomed, "native Chromium pinch-in");
    await cdp.detach();
  } else {
    // Playwright WebKit provides native touch tap. Use its real pointer input for drag
    // and verify multi-pointer handling with browser-dispatched touch PointerEvents.
    await page.mouse.move(box.x + box.width * 0.45, box.y + box.height * 0.45);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * 0.61, box.y + box.height * 0.52, { steps: 4 });
    await page.mouse.up();
    const rotated = await canvas.getAttribute("data-camera");
    assert.notEqual(rotated, previous, "WebKit drag");
    await canvas.evaluate((element) => {
      const original = element.setPointerCapture;
      element.setPointerCapture = () => {};
      const send = (type, id, x) => element.dispatchEvent(new PointerEvent(type, {
        pointerType: "touch", pointerId: id, bubbles: true, button: 0, clientX: x, clientY: 50,
      }));
      send("pointerdown", 10, 35);
      send("pointerdown", 11, 85);
      send("pointermove", 11, 125);
      send("pointerup", 10, 35);
      send("pointerup", 11, 125);
      element.setPointerCapture = original;
    });
    assert.ok(Number((await canvas.getAttribute("data-camera")).split(",")[2]) >
      Number(rotated.split(",")[2]), "WebKit two-pointer zoom handler");
  }
}

for (const engine of browsers) {
  const browser = engine === "chromium" ? await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH,
    args: ["--enable-webgl", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  }) : await webkit.launch({ executablePath: process.env.WEBKIT_PATH });
  try {
    for (const [width, height] of widths) {
      const page = await browser.newPage({ viewport: { width, height }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
      try {
        page.setDefaultTimeout(15000);
        const errors = [], apiRequests = [];
        page.on("pageerror", (error) => errors.push(error.message));
        await page.route(/\/api\/v1\//, (route) => { apiRequests.push(route.request().url()); return route.abort(); });

        await page.goto(to("/players?league=KBO"));
        await page.getByRole("heading", { name: "KBO 공개 범위", exact: true }).waitFor();
        await page.getByRole("link", { name: "MLB 월드시리즈 데모 보기" }).tap();
        await page.getByText("2024 World Series · 5경기 · 1,256구", { exact: true }).waitFor();
        await page.getByRole("heading", { name: "투구 결과 분포" }).waitFor();
        await page.getByText("The information used here was obtained free of charge", { exact: false }).waitFor();
        const pitcher = page.getByLabel("투수", { exact: true });
        assert.equal(await pitcher.inputValue(), "flahj002");
        await pitcher.selectOption("coleg001");
        await page.waitForURL(/player=coleg001/);
        await layouts(page);
        await page.getByRole("link", { name: "이 투수의 맞대결" }).tap();
        await page.getByRole("heading", { name: "Matchup" }).waitFor();
        await page.getByLabel("타자", { exact: true }).selectOption("ohtas001");
        await page.waitForURL(/batter=ohtas001/);
        await page.getByRole("cell", { name: "Shohei Ohtani", exact: true }).first().waitFor();
        await layouts(page);

        await page.goto(to("/games?league=MLB"));
        await page.getByRole("heading", { name: "이닝별 투구 수" }).waitFor();
        assert.equal(await page.locator(".metric dd").first().textContent(), "261");
        await page.getByLabel("경기", { exact: true }).selectOption("NYA202410300");
        await page.waitForURL(/game=NYA202410300/);
        assert.equal(await page.locator(".metric dd").first().textContent(), "259");
        await page.getByRole("button", { name: "다음", exact: true }).tap();
        await page.getByText("2 페이지", { exact: true }).waitFor();
        await layouts(page);

        await page.goto(to("/tracking?league=MLB"));
        await page.getByRole("heading", { name: "실제 투구 2D 영상 궤적" }).waitFor();
        await page.getByRole("img", { name: "2D 영상 투구 궤적" }).waitFor();
        await page.getByRole("button", { name: "영상 재생" }).tap();
        await page.waitForFunction(() => Number(document.querySelector("input[type=range]").value) > 1);
        await page.getByLabel("촬영 표본").selectOption("video4_img76-90");
        await page.getByText("프레임 76 · 1/15", { exact: true }).waitFor();
        await layouts(page);

        if (input) {
          const pick = page.getByLabel("궤적 JSON 선택");
          await pick.setInputFiles({ name: "test-invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
          await page.getByRole("alert").waitFor();
          await pick.setInputFiles(input);
          const canvas = page.getByRole("img", { name: "3D 재구성 궤적" });
          await page.locator("canvas[data-ready=true]").waitFor();
          await canvas.scrollIntoViewIfNeeded();
          const image = await canvas.screenshot();
          await assertCameraChanges(page, canvas, engine);
          assert.notDeepEqual(await canvas.screenshot(), image, "rotation and zoom changed rendered pixels");
          const catcher = page.getByRole("button", { name: "포수 시점", exact: true });
          await catcher.tap();
          assert.equal(await catcher.getAttribute("aria-pressed"), "true");
          await page.getByRole("button", { name: "재생", exact: true }).tap();
          await page.waitForFunction(() => Number(document.querySelector("[aria-label='비행 시간'], .flight-player input[type=range]").value) > 0);
          await page.getByRole("button", { name: "2D", exact: true }).tap();
          await page.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();
          await layouts(page);
        }
        assert.deepEqual(apiRequests, []);
        assert.deepEqual(errors, []);
        console.log(`${engine} ${browser.version()} ${width}×${height}: public routes, frame replay${input ? ", local real 3D and gestures" : ""} passed`);
      } finally {
        await page.close();
      }
    }
    if (input) {
      const fallback = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
      await fallback.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...options) {
          return type.startsWith("webgl") ? null : original.call(this, type, ...options);
        };
      });
      await fallback.goto(to("/tracking?league=KBO"));
      await fallback.getByLabel("궤적 JSON 선택").setInputFiles(input);
      await fallback.getByText(/WebGL 3D를 사용할 수 없어/).waitFor();
      assert.equal(await fallback.getByRole("button", { name: "3D", exact: true }).isDisabled(), true);
      await fallback.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();
      await fallback.getByRole("button", { name: "재생", exact: true }).tap();
      await fallback.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
      await fallback.close();
      console.log(`${engine}: WebGL-disabled mode automatically rendered and played in 2D`);
    }
  } finally {
    await browser.close();
  }
}
