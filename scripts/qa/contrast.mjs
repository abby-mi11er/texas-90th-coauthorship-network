import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx.newPage();
await page.goto("http://127.0.0.1:8765/out/index.html");
await page.waitForSelector("canvas");
const r = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
for (const v of r.violations) for (const n of v.nodes) console.log(n.target.join(" "), "|", n.html.slice(0, 160), "|", n.any[0]?.message);
// which element is the switch?
console.log(await page.evaluate(() => { const e = document.getElementById("promise"); return e ? e.outerHTML.slice(0, 200) : "none"; }));
console.log(await page.evaluate(() => [...document.querySelectorAll('[role=switch]')].map(e => e.outerHTML.slice(0, 140))));
await browser.close();
