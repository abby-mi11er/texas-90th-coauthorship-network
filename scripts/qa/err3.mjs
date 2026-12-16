import { chromium } from "playwright";
const url = process.argv[2];
const browser = await chromium.launch();
const tests = [
  ["narrower window", async (p) => p.setViewportSize({ width: 1000, height: 900 })],
  ["taller window", async (p) => p.setViewportSize({ width: 1366, height: 3000 })],
  ["phone rotate", async (p) => p.setViewportSize({ width: 844, height: 390 })],
  ["scroll chart out and back", async (p) => { await p.evaluate(() => window.scrollTo(0, 4000)); await p.waitForTimeout(300); await p.evaluate(() => window.scrollTo(0, 0)); }],
  ["switch views quickly", async (p) => { for (const n of ["House", "Senate", "Both"]) await p.getByRole("button", { name: n, exact: true }).click(); }],
];
for (const [name, act] of tests) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.message));
  await page.goto(url); await page.waitForSelector("canvas"); await page.waitForTimeout(400);
  await act(page); await page.waitForTimeout(800);
  console.log(`${name}: ${errs.length ? errs.join(" ; ") : "no errors"}`);
  await ctx.close();
}
await browser.close();
