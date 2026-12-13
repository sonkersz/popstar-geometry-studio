// Run against a static preview using npm run browser -- <url>.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { execFileSync } from "node:child_process";
const base = process.argv[2] || "http://127.0.0.1:8357";
const browser = await chromium.launch({
  channel: "chrome",
  args: ["--enable-unsafe-swiftshader"],
});
const dir = await mkdtemp(join(tmpdir(), "popstar-"));
try {
  const page = await browser.newPage();
  const errors = [];
  page.on("pageerror", (e) => errors.push(e));
  const download = async (id) => {
    let [d] = await Promise.all([
      page.waitForEvent("download"),
      page.click("#" + id),
    ]);
    let path = join(dir, d.suggestedFilename());
    await d.saveAs(path);
    return path;
  };
  const extract = (path, name) =>
    execFileSync("unzip", ["-p", path, name], { maxBuffer: 4000000 });
  await page.goto(base);
  await page.waitForSelector('#valid:text-is("Watertight")');
  assert.equal(await page.locator("header h1,header svg").count(), 0);
  for (const seed of [1041, 1040, 1046, 1042]) {
    await page.fill("#p_seed", String(seed));
    await page.press("#p_seed", "Enter");
    assert.equal(await page.locator("#valid").innerText(), "Watertight");
    assert.equal(
      await page.locator("#id").innerText(),
      "PS-B00" + seed + "-U0001",
    );
  }
  await page.click("[data-view=top]");
  await page.click("[data-view=bottom]");
  let original = await readFile(await download("export"));
  let ref = await download("refs");
  assert.deepEqual(extract(ref, "*.stl"), original);
  assert.equal(JSON.parse(extract(ref, "*.json")).id, "PS-B001042-U0001");
  for (let v of ["front", "side", "top", "iso"])
    assert.equal(
      extract(ref, "*-" + v + ".png")
        .subarray(1, 4)
        .toString(),
      "PNG",
    );
  await page.click("#preview");
  await page.waitForSelector("#produce:enabled", { timeout: 90000 });
  assert.equal(await page.locator("#field span:visible").count(), 0);
  await page.click("#reveal");
  const ids = await page.locator("#field span:visible").allTextContents();
  assert.equal(ids.length, 50);
  const path = await download("produce");
  execFileSync("unzip", ["-t", path]);
  let records = JSON.parse(extract(path, "registry.json"));
  assert.deepEqual(
    records.map((r) => r.id),
    ids,
  );
  for (let id of ids) {
    let bytes = extract(path, id + ".stl");
    assert.equal(bytes.length, 84 + 50 * bytes.readUInt32LE(80));
  }
  await page.reload();
  await page.waitForSelector('#valid:text-is("Watertight")');
  await page.click("[data-page=library]");
  await page.fill("#search", "U0001");
  await page.click("#registry button");
  assert.deepEqual(await readFile(await download("export")), original);
  await page.click("[data-page=library]");
  await page.fill("#search", "1042");
  await page.click("#track");
  await page.waitForSelector("#cancel", { state: "hidden" });
  assert.equal(await page.locator("#field button").count(), 50);
  await page.click("[data-page=design]");
  await page.click("#random");
  await page.setViewportSize({ width: 390, height: 844 });
  assert.ok(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  assert.deepEqual(errors, []);
  console.log(
    "Passed Chrome previews, references, ZIP, registry replay and mobile width",
  );
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
