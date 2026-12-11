// The optional local input must be an actual, authorized PITCHFLOW trajectory response.
// Playwright reads it into the browser and never ships it to the site.
import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { chromium, webkit } from "playwright";

const base = process.env.PITCHFLOW_PUBLIC_URL ?? "http://127.0.0.1:3001/pitchflow/";
const visualDir = process.env.PITCHFLOW_VISUAL_DIR;
if (visualDir) await mkdir(visualDir, { recursive: true });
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

async function verifySimulation(page, engine, width) {
  await page.goto(to("/?league=KBO"));
  await page.locator(".plot-wrap .main-svg").first().waitFor();
  const colors = await page.evaluate(() => {
    const style = getComputedStyle(document.documentElement);
    const tokens = ["--background", "--panel", "--text", "--mint", "--border", "--muted"];
    return tokens.map((token) => style.getPropertyValue(token).trim().toLowerCase());
  });
  assert.deepEqual(colors, ["#f5f7fa", "#ffffff", "#172b42", "#168c78", "#e2e8f0", "#64748b"]);
  assert.equal(await page.locator(".plot").first().evaluate((plot) => plot._fullLayout.plot_bgcolor), "#ffffff");
  await layouts(page);
  const entry = page.getByRole("link", { name: "3D 투구 데모 열기" });
  await entry.waitFor();
  await entry.tap();
  await page.getByRole("heading", { name: "시뮬레이션 투구장" }).waitFor();
  assert.equal(await page.getByLabel("궤적 JSON 선택").count(), 0, "simulation opens without a file");
  await page.getByText("실제 선수나 경기 데이터와 연결되지 않습니다.", { exact: false }).waitFor();
  const silhouette = page.getByRole("img", { name: "선수 기본 실루엣" });
  await silhouette.waitFor();
  await silhouette.evaluate((img) => img.decode());
  const image = await silhouette.evaluate((img) => ({ src: img.currentSrc, width: img.naturalWidth }));
  assert.ok(image.src.startsWith(new URL("assets/", base).href), image.src);
  assert.ok(image.width >= 56);

  const canvas = page.getByRole("img", { name: "3D 시뮬레이션 야구장과 투구 궤적" });
  await page.locator("canvas[data-ready=true]").waitFor();
  const initial = await canvas.screenshot();
  const green = await page.evaluate(async (base64) => {
    const image = new Image();
    image.src = `data:image/png;base64,${base64}`;
    await image.decode();
    const pixels = document.createElement("canvas");
    pixels.width = image.width;
    pixels.height = image.height;
    const ctx = pixels.getContext("2d");
    ctx.drawImage(image, 0, 0);
    const { data } = ctx.getImageData(0, 0, pixels.width, pixels.height);
    let green = 0;
    for (let i = 0; i < data.length; i += 4) {
      if (data[i + 1] > data[i] + 5 && data[i + 1] > data[i + 2] + 3) green++;
    }
    return green / (pixels.width * pixels.height);
  }, initial.toString("base64"));
  assert.ok(green > 0.05, `expected the infield to render, green pixel fraction ${green}`);
  await assertCameraChanges(page, canvas, engine);
  assert.notDeepEqual(await canvas.screenshot(), initial, "camera orbit changed scene pixels");

  const catcher = page.getByRole("button", { name: "포수 시점", exact: true });
  await catcher.tap();
  assert.equal(await catcher.getAttribute("aria-pressed"), "true");
  const zoom = await canvas.getAttribute("data-camera");
  await page.getByRole("button", { name: "확대", exact: true }).tap();
  assert.notEqual(await canvas.getAttribute("data-camera"), zoom);
  await page.getByRole("button", { name: "자유 시점", exact: true }).tap();

  const changeup = page.getByRole("button", { name: /체인지업/ });
  assert.equal(await changeup.getAttribute("aria-pressed"), "false");
  await changeup.tap();
  assert.equal(await changeup.getAttribute("aria-pressed"), "true");
  await page.locator("canvas[data-ready=true]").waitFor();
  assert.notDeepEqual(await canvas.screenshot(), initial, "selecting another pitch updates rendered paths");
  const play = page.getByRole("button", { name: "재생", exact: true });
  await play.tap();
  await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0.08);
  await page.getByRole("button", { name: "일시정지", exact: true }).tap();
  const slider = page.getByRole("slider", { name: "비행 시간" });
  await slider.fill("0");
  const released = await canvas.screenshot();
  await slider.fill("0.38");
  assert.notDeepEqual(await canvas.screenshot(), released, "moving the ball alters rendered pixels");
  await layouts(page);
  if (visualDir && width === 390) {
    await page.evaluate(() => window.scrollTo(0, 0));
    await page.screenshot({ path: resolve(visualDir, `${engine}-mobile-simulation.png`), fullPage: true });
  }

  await canvas.evaluate((element) => element.dispatchEvent(new Event("webglcontextlost", { cancelable: true })));
  await page.getByText(/WebGL 3D를 사용할 수 없어/).waitFor();
  await page.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();
  await page.getByRole("button", { name: "포수", exact: true }).tap();
  await page.getByRole("img", { name: "2D 포수 시점 투구 궤적" }).waitFor();
  assert.ok(await page.getByRole("button", { name: "3D", exact: true }).isDisabled());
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

        await verifySimulation(page, engine, width);

        await page.goto(to("/players?league=KBO"));
        await page.getByRole("heading", { name: "KBO 선수 찾기", exact: true }).waitFor();
        await page.getByRole("group", { name: "리그" }).getByRole("link", { name: "MLB", exact: true }).tap();
        await page.getByText("2024 World Series · 5경기 · 1,256구", { exact: true }).waitFor();
        await page.getByRole("heading", { name: "투구 결과 분포" }).waitFor();
        await page.getByText("The information used here was obtained free of charge", { exact: false }).waitFor();
        const pitcher = page.getByLabel("투수", { exact: true });
        assert.equal(await pitcher.inputValue(), "flahj002");
        await page.getByRole("img", { name: "선수 기본 실루엣" }).evaluate((img) => img.decode());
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
        await page.getByRole("button", { name: "실제 데이터", exact: true }).tap();
        await page.getByRole("heading", { name: "실제 선수 3D 리플레이" }).waitFor();
        await page.getByText(/공개용 선수별 3D 트래킹의 재배포 권한을 확인하지 못했습니다/).waitFor();
        assert.equal(await page.getByRole("heading", { name: "시뮬레이션 투구장" }).count(), 0);
        await page.getByRole("heading", { name: "실제 투구 2D 영상 궤적" }).waitFor();
        await page.getByRole("img", { name: "2D 영상 투구 궤적" }).waitFor();
        assert.equal(await page.evaluate(() => getComputedStyle(document.documentElement).colorScheme), "light");
        await page.getByRole("button", { name: "영상 재생" }).tap();
        await page.waitForFunction(() => Number(document.querySelector("input[type=range]").value) > 1);
        await page.getByLabel("촬영 표본").selectOption("video4_img76-90");
        await page.getByText("프레임 76 · 1/15", { exact: true }).waitFor();
        await layouts(page);

        if (input) {
          const pick = page.getByLabel("궤적 JSON 선택");
          assert.equal(await pick.isVisible(), false);
          await page.getByText("고급 옵션 · 승인된 JSON 열기", { exact: true }).tap();
          await pick.setInputFiles({ name: "test-invalid.json", mimeType: "application/json", buffer: Buffer.from("{}") });
          await page.getByRole("alert").waitFor();
          await pick.setInputFiles(input);
          const canvas = page.getByRole("img", { name: "3D 재구성 궤적" });
          await page.locator("canvas[data-ready=true]").waitFor();
          await page.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
          await page.getByRole("button", { name: "처음으로" }).tap();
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
        await page.goto(to("/data?league=KBO"));
        await page.getByRole("heading", { name: "ETL 실행 집계" }).waitFor();
        assert.ok(await page.locator("table tbody tr").count());
        await layouts(page);
        assert.deepEqual(apiRequests, []);
        assert.deepEqual(errors, []);
        console.log(`${engine} ${browser.version()} ${width}×${height}: 3D field rendering, silhouette, gestures, pitch comparison, fallback, public routes and frame replay${input ? ", local real 3D and gestures" : ""} passed`);
      } finally {
        await page.close();
      }
    }
    {
      const fallback = await browser.newPage({ viewport: { width: 375, height: 667 }, isMobile: true, hasTouch: true });
      await fallback.addInitScript(() => {
        const original = HTMLCanvasElement.prototype.getContext;
        HTMLCanvasElement.prototype.getContext = function (type, ...options) {
          if (type.startsWith("webgl")) throw new Error("WebGL unavailable");
          return original.call(this, type, ...options);
        };
      });
      await fallback.goto(to("/tracking?league=KBO"));
      await fallback.getByText(/WebGL 3D를 사용할 수 없어/).waitFor();
      assert.equal(await fallback.getByRole("button", { name: "3D", exact: true }).isDisabled(), true);
      await fallback.getByRole("img", { name: "2D 측면 투구 궤적" }).waitFor();
      await fallback.getByRole("button", { name: "재생", exact: true }).tap();
      await fallback.waitForFunction(() => Number(document.querySelector(".flight-player input[type=range]").value) > 0);
      await fallback.close();
      console.log(`${engine}: WebGL initialization failure automatically rendered and played in 2D`);
    }
  } finally {
    await browser.close();
  }
}
