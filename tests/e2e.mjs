import { chromium } from "playwright";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { extname, join, normalize } from "node:path";

const root = process.cwd();
const server = createServer(async (req, res) => {
  try {
    const path = normalize(decodeURIComponent(new URL(req.url, "http://localhost").pathname)).replace(/^[/\\\\]+/, "");
    const file = join(root, "site", path || "index.html");
    const ext = extname(file);
    res.writeHead(200, { "content-type": ext === ".html" ? "text/html; charset=utf-8" : "application/octet-stream" });
    res.end(await readFile(file));
  } catch {
    res.writeHead(404);
    res.end("Not found");
  }
});
await new Promise(resolve => server.listen(4173, "127.0.0.1", resolve));
const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--use-gl=swiftshader"] });
const failures = [];
const pauseAnimation = page => page.addInitScript(() => { const native = window.requestAnimationFrame.bind(window); let calls = 0; window.requestAnimationFrame = callback => calls++ === 0 ? native(callback) : 0; document.documentElement.requestFullscreen = () => Promise.resolve(); if (screen.orientation) screen.orientation.lock = () => Promise.resolve(); });
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await pauseAnimation(page);
  page.on("pageerror", error => failures.push(error.message));
  await page.goto("http://127.0.0.1:4173", { waitUntil: "domcontentloaded" });
  await page.waitForFunction(() => window.__cubeReady === true, { timeout: 30000 });
  assert.equal(await page.locator("canvas").count(), 1, "3D game canvas should mount");
  assert.equal(await page.title(), "مكعّبات — عالمك المفتوح");
  await page.locator("#start").click();
  await page.locator("#settingsBtn").click();
  assert.equal(await page.locator("#settings").evaluate(e => getComputedStyle(e).display), "grid", "settings panel should open");
  await page.locator("#rainCheck").check();
  await page.locator("#musicCheck").uncheck();
  await page.locator("#closeSettings").click();
  assert.equal(await page.locator("#settings").evaluate(e => getComputedStyle(e).display), "none", "settings panel should close");
  await page.locator("#musicBtn").click();
  assert.ok((await page.locator("#musicBtn").textContent()).includes("الموسيقى"));
  await page.keyboard.press("b");
  assert.equal(await page.locator("#builder").evaluate(e => getComputedStyle(e).display), "grid", "builder should open with B");
  await page.locator('[data-blueprint="farm"]').click();
  await page.keyboard.press("r");
  assert.ok((await page.locator("#buildStatus").textContent()).includes("90"), "blueprint should rotate with R");
  await page.locator("#placeBuild").click();
  assert.equal(await page.locator("#builder").evaluate(e => getComputedStyle(e).display), "none", "placing a blueprint should close builder");
  assert.ok((await page.locator("#toast").textContent()).includes("مزرعة"), "farm blueprint should be built");
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  await pauseAnimation(mobile);
  mobile.on("pageerror", error => failures.push("mobile: " + error.message));
  await mobile.goto("http://127.0.0.1:4173", { waitUntil: "domcontentloaded" });
  await mobile.waitForFunction(() => window.__cubeReady === true, { timeout: 30000 });
  const layout = await mobile.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }));
  assert.ok(layout.scroll <= layout.width + 1, "mobile layout should not overflow horizontally: " + JSON.stringify(layout));
  assert.equal(await mobile.locator("#mobile [data-act]").count(), 3, "mobile should expose only three compact action controls");
  assert.equal(await mobile.locator("#hotbar .slot").count(), 8, "eight block slots should be available");
  await mobile.locator("#start").tap();
  assert.equal(await mobile.locator("#overlay").evaluate(e => getComputedStyle(e).display), "none", "mobile start button should launch the game");
  assert.equal(await mobile.locator("#rotateNotice").evaluate(e => getComputedStyle(e).display), "grid", "portrait play should request landscape");
  const landscape = await browser.newPage({ viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true });
  await pauseAnimation(landscape);
  landscape.on("pageerror", error => failures.push("landscape: " + error.message));
  await landscape.goto("http://127.0.0.1:4173", { waitUntil: "domcontentloaded" });
  await landscape.waitForFunction(() => window.__cubeReady === true, { timeout: 30000 });
  await landscape.locator("#start").tap();
  assert.equal(await landscape.locator("#rotateNotice").evaluate(e => getComputedStyle(e).display), "none", "landscape play should hide rotate notice");
  await landscape.locator('[data-act="builder"]').tap();
  assert.equal(await landscape.locator("#builder").evaluate(e => getComputedStyle(e).display), "grid", "compact builder button should open the studio");
  await landscape.locator('[data-blueprint="starter"]').tap();
  await landscape.locator("#placeBuild").tap();
  assert.ok((await landscape.locator("#toast").textContent()).includes("بيت صغير"), "mobile should place a house blueprint");
  assert.equal(failures.length, 0, "uncaught browser errors: " + failures.join(" | "));
  console.log("PASS: 3D boot, settings, sound toggles, weather toggle, eight block slots, mobile controls and responsive layout.");
} finally {
  await browser.close();
  await new Promise(resolve => server.close(resolve));
}
