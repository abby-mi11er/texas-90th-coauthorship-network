// Dashboard QA: screenshots (3 widths x light/dark), controls, console errors, axe, numbers vs data.
import { chromium } from "playwright";
import { AxeBuilder } from "@axe-core/playwright";
import fs from "node:fs";

const PAGE_URL = "http://127.0.0.1:8765/out/index.html";
const OUT = new URL("./out/", import.meta.url).pathname;
const data = JSON.parse(fs.readFileSync(new URL("../public/data/network.json", import.meta.url)));
const report = { screenshots: [], console: [], controls: [], axe: [], numbers: [] };
const browser = await chromium.launch();

for (const [w, h, name] of [[1366, 900, "desktop"], [820, 1180, "tablet"], [390, 844, "phone"]]) {
  for (const theme of ["light", "dark"]) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    page.on("console", (m) => { if (["error", "warning"].includes(m.type())) report.console.push(`${name}/${theme}: ${m.type()}: ${m.text()}`); });
    page.on("pageerror", (e) => report.console.push(`${name}/${theme}: pageerror: ${e.message}`));
    await page.goto(PAGE_URL);
    if (theme === "dark") await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));
    await page.waitForSelector("canvas");
    await page.waitForTimeout(400);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    const file = `${name}-${theme}.png`;
    await page.screenshot({ path: OUT + file, fullPage: true });
    report.screenshots.push({ file, horizontalOverflowPx: overflow });
    if (theme === "light") {
      const axe = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa"]).analyze();
      report.axe.push({ view: name, violations: axe.violations.map((v) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, help: v.help, sample: v.nodes[0]?.target })) });
    }
    await ctx.close();
  }
}

// controls and numbers (desktop, light)
const ctx2 = await browser.newContext({ viewport: { width: 1366, height: 900 } });
const page = await ctx2.newPage();
page.on("console", (m) => { if (["error", "warning"].includes(m.type())) report.console.push(`controls: ${m.type()}: ${m.text()}`); });
page.on("pageerror", (e) => report.console.push(`controls: pageerror: ${e.message}`));
await page.goto(PAGE_URL);
await page.waitForSelector("canvas");
const fig = async () => page.evaluate(() => {
  const label = (t) => [...document.querySelectorAll("div")].find((d) => d.textContent.trim() === t)?.nextElementSibling?.textContent.trim();
  return { withSomeone: label("Legislators who file with someone"), pairs: label("Pairs who file together"), cross: label("Pairs that cross party lines"), groups: label("Separate groups") };
});
const pct = (x) => `${Math.round(x * 100)}%`;
const check = async (what, settings) => {
  const v = data.views.find((x) => Object.entries(settings).every(([k, val]) => x[k] === val));
  const s = data.summaries[v.id];
  const f = await fig();
  const ok = f.withSomeone === `${s.membersWithTies} of ${s.members}` && f.pairs === `${s.pairsTied.toLocaleString("en-US")}` &&
    f.cross?.includes(pct(s.shareCrossParty)) && f.groups === `${s.groups2Plus}`;
  report.numbers.push({ what, view: v.id, onScreen: f, data: { membersWithTies: s.membersWithTies, members: s.members, pairsTied: s.pairsTied, shareCrossParty: pct(s.shareCrossParty), groups2Plus: s.groups2Plus }, ok });
};
const base = { chamber: "Both", promiseOnly: false, sameBill: true, bigBills: true, duplicate: true, companions: "identical_very_similar" };
await check("default", base);
const codes = await page.evaluate(() => (document.body.innerText.match(/\b(T\d+(\.\d+)?|[PW]\d+[a-f]?)\b/g) || []));
report.numbers.push({ what: "no codebook codes (T1, T2.1, P47, W20) visible on the page", ok: codes.length === 0, missing: codes.slice(0, 10) });
const kf = await page.evaluate(() => document.querySelector("#kf")?.parentElement?.innerText ?? "");
const want = ["22% of partnerships pair a Democrat with a Republican", "about 50% would", "26% of Senate partnerships cross party lines",
  "all of those 76 cross-party pairs come only from SB 293, SB 294 and SB 338", "542 bills align", "Democrats lead 418", "Republicans 124", "16 have a co-author"];
report.numbers.push({ what: "key findings text (vs independent Python recompute)", ok: want.every((w) => kf.includes(w)), missing: want.filter((w) => !kf.includes(w)), text: kf });
const click = async (what, locator) => {
  try { await locator.click({ timeout: 4000 }); await page.waitForTimeout(250); report.controls.push({ what, ok: true }); }
  catch (e) { report.controls.push({ what, ok: false, error: e.message.split("\n")[0] }); }
};
await click("chamber: House", page.getByRole("button", { name: "House", exact: true }));
await check("House", { ...base, chamber: "House", companions: "none" });
await click("chamber: Senate", page.getByRole("button", { name: "Senate", exact: true }));
await check("Senate", { ...base, chamber: "Senate", companions: "none" });
await click("chamber: Both", page.getByRole("button", { name: "Both", exact: true }));
await click("promise-only switch", page.getByRole("switch", { name: /Only bills that align/ }));
await check("Both, promise-only", { ...base, promiseOnly: true });
await click("promise-only switch off", page.getByRole("switch", { name: /Only bills that align/ }));
await click("big bills off", page.getByRole("switch", { name: /Include bills with 10\+ authors/ }));
await check("Both, without sign-on bills", { ...base, bigBills: false });
await click("big bills on", page.getByRole("switch", { name: /Include bills with 10\+ authors/ }));
await click("companions: all", page.getByRole("button", { name: "+ Similar", exact: true }));
await check("Both, all companions", { ...base, companions: "all" });
await click("lines: across party", page.getByRole("button", { name: "Across party", exact: true }));
await click("lines: all", page.getByRole("button", { name: "All", exact: true }));
await click("open member from list", page.getByRole("button", { name: /Judith Zaffirini/ }).first());
const panel = await page.evaluate(() => document.body.innerText.includes("Across party lines (") && document.body.innerText.includes("Own party ("));
report.controls.push({ what: "member panel shows own-party / across-party partner lists", ok: panel });
await click("research measures on", page.getByLabel(/Show research measures/));
const research = await page.evaluate(() => document.body.innerText.includes("For researchers:") && document.body.innerText.includes("Bridge score"));
report.controls.push({ what: "research measures appear", ok: research });
await click("policy area filter", page.locator("#area"));
await page.selectOption("#area", { index: 1 });
report.controls.push({ what: "policy area filter selects an area", ok: (await page.inputValue("#area")) !== "all" });
await click("sort members by other-party partners", page.getByRole("button", { name: /Other-party partners/ }));
await page.screenshot({ path: OUT + "desktop-after-controls.png", fullPage: false });
await browser.close();
fs.writeFileSync(OUT + "qa_report.json", JSON.stringify(report, null, 2));
console.log(JSON.stringify({
  screenshots: report.screenshots, console: report.console.slice(0, 15),
  controls: report.controls.filter((c) => !c.ok), controlsRun: report.controls.length,
  axe: report.axe.map((a) => ({ view: a.view, violations: a.violations })), numbers: report.numbers.map((n) => ({ what: n.what, ok: n.ok, missing: n.missing, onScreen: n.onScreen, data: n.data })) }, null, 1));
