import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
const url = process.argv[2];
const browser = await chromium.launch();
for (const step of ["load only", "full-page screenshot", "axe"]) {
  const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on("pageerror", (e) => errs.push(e.stack?.split("\n").slice(0, 6).join("\n    ")));
  await page.goto(url);
  await page.waitForSelector("canvas");
  await page.waitForTimeout(400);
  if (step === "full-page screenshot") await page.screenshot({ path: new URL("./out/fullpage-test.png", import.meta.url).pathname, fullPage: true });
  if (step === "axe") await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
  await page.waitForTimeout(800);
  console.log(`${step}:`, errs.length ? "\n  " + errs.join("\n  ") : "no errors");
  await ctx.close();
}
await browser.close();
