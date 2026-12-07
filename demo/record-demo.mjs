import { randomBytes } from "node:crypto";
import { existsSync } from "node:fs";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { basename, join, resolve } from "node:path";
import { parseEnv } from "node:util";

const root = resolve(process.cwd());
const config = parseEnv(await readFile(join(root, ".env"), "utf8"));
let database;
try {
  database = new URL(config.DATABASE_URL);
  if (!["localhost", "127.0.0.1", "[::1]"].includes(database.hostname)
      || [...database.searchParams.keys()].some(key => /^(host|hostaddr|socket|port|service)$/i.test(key))) {
    throw new Error();
  }
} catch {
  console.error("A loopback database configuration is required.");
  process.exit(1);
}
console.log(JSON.stringify({
  host: database.hostname, port: database.port || "5432",
  database: decodeURIComponent(database.pathname.slice(1)),
}));

const web = "http://localhost:5173";
const api = "http://localhost:3000";
try {
  const [frontend, backend] = await Promise.all([
    fetch(web, { signal: AbortSignal.timeout(5000) }),
    fetch(api + "/health", { signal: AbortSignal.timeout(5000) }),
  ]);
  if (!frontend.ok || !backend.ok || !/<title>[^<]*Poshan/i.test(await frontend.text())) throw new Error();
} catch {
  console.error("Poshan web and API must already be running on ports 5173 and 3000.");
  process.exit(1);
}

const photo = process.env.POSHAN_DEMO_PHOTO;
const photoConfigured = config.POSHAN_AI_TEST_MOCK === "1" ||
  Boolean(config.GEMINI_API_KEY || config.ANTHROPIC_API_KEY || config.AI_PROVIDER === "ollama");
const { chromium } = createRequire(join(root, "package.json"))("@playwright/test");
const output = join(root, "demo", "output");
await mkdir(output, { recursive: true });
const credentialsPath = join(output, "credentials.txt");
if (process.argv.includes("--slow")) {
  await recordSlow({ output, credentialsPath, chromium, web, api });
} else {
  await recordOriginal();
}

async function recordOriginal() {
const retryUnsubmitted = process.argv.includes("--retry-unsubmitted");
const resumeAccount = process.argv.includes("--resume-account");
const reuseCredentials = retryUnsubmitted || resumeAccount;
if (existsSync(credentialsPath) && !reuseCredentials) {
  console.error("The output folder already has demo credentials. Archive the prior output privately before recording again.");
  process.exit(1);
}
const previous = reuseCredentials ? await readFile(credentialsPath, "utf8") : "";
const email = reuseCredentials ? previous.match(/^Email: (demo\.beta\.\d+@example\.com)$/m)?.[1]
  : "demo.beta." + Date.now() + "@example.com";
const password = reuseCredentials ? previous.match(/^Password: (Aa1![A-Za-z0-9_-]{32})$/m)?.[1]
  : "Aa1!" + randomBytes(24).toString("base64url");
if (!email || !password) throw new Error("The prior demo credentials do not match the recorder format.");
const submissionMarker = join(output, "signup-submitted");
if (retryUnsubmitted && existsSync(submissionMarker)) {
  console.error("A signup request was already sent for this recording.");
  process.exit(1);
}
const browser = await chromium.launch({ channel: "chromium" });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  locale: "en-IN",
  timezoneId: "Asia/Kolkata",
  acceptDownloads: true,
  recordVideo: { dir: output, size: { width: 390, height: 844 } },
});
const page = await context.newPage();
page.setDefaultTimeout(4500);
page.setDefaultNavigationTimeout(9000);
const recording = page.video();
const steps = [];
let start;
let signupSent = false;
await context.route(api + (resumeAccount ? "/auth/login" : "/auth/register"), async route => {
  const request = route.request();
  if (request.method() !== "POST") return route.continue();
  const body = request.postDataJSON();
  if (body.email !== email || signupSent) return route.abort();
  signupSent = true;
  if (!resumeAccount) await writeFile(submissionMarker, "Signup submitted\n", { flag: "wx" });
  await route.continue({ postData: JSON.stringify({ ...body, password }) });
});

const b = name => page.getByRole("button", { name, exact: typeof name === "string" }).first();
const link = name => page.getByRole("link", { name, exact: typeof name === "string" }).first();
const text = value => page.getByText(value, { exact: typeof value === "string" }).first();
const tab = id => page.locator("#logger-tab-" + id);
const wait = ms => page.waitForTimeout(ms);
const go = path => page.goto(web + path, { waitUntil: "domcontentloaded" });
const show = async (locator, ms = 3000) => {
  await locator.waitFor({ state: "visible" });
  await locator.evaluate(el => el.scrollIntoView({ behavior: "smooth", block: "center" }));
  await wait(ms);
};
const click = async locator => locator.click();
const next = () => click(b("Next"));
const theme = value => click(page.locator(".theme-options label").filter({
  has: page.locator(`input[name="theme"][value="${value}"]`),
}).first());
const radio = name => click(page.getByRole("radio", { name }).first());
const skip = reason => { const error = new Error(); error.demoReason = reason; throw error; };

await page.addInitScript(() => {
  function draw() {
    let message;
    try { message = JSON.parse(sessionStorage.getItem("poshan-demo-caption")); } catch {}
    if (!message || !document.body) return;
    let container = document.getElementById("poshan-demo-caption");
    if (!container) {
      container = document.createElement("aside");
      container.id = "poshan-demo-caption";
      container.setAttribute("aria-hidden", "true");
      container.style.cssText = "position:fixed;top:8px;left:8px;right:8px;z-index:2147483647;pointer-events:none;padding:8px 12px;border-radius:12px;background:#17212a;color:#fff;box-shadow:0 2px 12px #0006;font:14px/1.25 system-ui;white-space:pre-line";
      document.body.append(container);
    }
    container.textContent = message;
  }
  window.drawDemoCaption = draw;
  document.addEventListener("DOMContentLoaded", draw);
});
async function caption(message) {
  await page.evaluate(value => {
    sessionStorage.setItem("poshan-demo-caption", JSON.stringify(value));
    window.drawDemoCaption?.();
  }, message);
}

const tour = [
  ["Sign up", resumeAccount ? "This is the sign-up form. We will continue with the demo account created in the first pass." : "Create a fresh demo account with the normal sign-up form.", async () => {
    await show(page.getByRole("heading", { name: /Create your account/ }));
    if (resumeAccount) {
      await click(link("Log in"));
      await page.locator("#login-email").fill(email);
      await page.locator("#login-password").fill("••••••••••••");
      await click(b("Log in"));
      await page.waitForURL("**/onboarding");
      return;
    }
    if (!retryUnsubmitted) await writeFile(credentialsPath, "Email: " + email + "\nPassword: " + password + "\n", { flag: "wx", mode: 0o600 });
    await page.getByLabel("Name", { exact: true }).fill("Poshan Demo");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.locator("#signup-password").fill("••••••••••••");
    await page.getByRole("checkbox").nth(0).check();
    await page.getByRole("checkbox").nth(1).check();
    const signupResult = page.waitForResponse(response => response.url() === api + "/auth/register" && response.request().method() === "POST");
    await click(b("Sign up"));
    const signupStatus = (await signupResult).status();
    console.log("Demo signup HTTP " + signupStatus);
    if (signupStatus >= 400) skip("The sign-up request returned HTTP " + signupStatus + ".");
    await page.waitForURL("**/onboarding");
  }],
  ["Onboarding and targets", "Set up a sample profile, choose an activity level, diet and goal, and see the first daily targets.", async () => {
    await radio(/Santra/);
    await click(b(/^Meet /));
    await next();
    await page.getByRole("checkbox").check();
    await next();
    await page.getByLabel("Date of birth").fill("1995-04-12"); await next();
    await radio(/^Female/); await next();
    await page.getByLabel("Height (cm)").fill("162"); await next();
    await page.getByLabel("Weight (kg)").fill("68"); await next();
    await radio(/Lightly active/); await wait(1100); await next();
    await radio(/^Vegetarian/); await wait(1100); await next();
    await radio(/Stay where I am/); await wait(1100); await next();
    await radio(/^English/);
    await click(b("Make my plan"));
    await show(text(/Your plan is ready/), 3500);
    await click(b("Go to Home"));
  }],
  ["Home and weekly nutrition", "Tour Home, Food Log, the centre logger, Progress and More. See the Thali, weekly nutrition, quests, insights, habits and Santra.", async () => {
    await go("/");
    await show(page.getByRole("navigation", { name: "Main menu" }));
    await show(page.getByRole("img", { name: /kcal eaten/ }).first(), 1600);
    const weekly = page.getByRole("button", { name: "This week" }).first();
    if (await weekly.count()) { await weekly.click(); await wait(2200); }
    await show(link(/^Visit .* home/), 1300);
    for (const area of ["Daily quests", "Insights", "Habits"]) {
      await show(page.getByRole("heading", { name: area, exact: true }).first(), 1300);
    }
    await show(link(/Weekly meal plan/), 1300);
  }],
  ["Scan tab", "The Scan tab groups camera and barcode entry points.", async () => {
    await go("/"); await click(link("Log food")); await click(tab("scan"));
    await show(tab("scan"));
  }],
  ["Search and food detail", "Search the catalogue, open a food, and see portion choices, macro percentages and impact on targets.", async () => {
    await go("/foods?tab=search");
    await page.locator("main input").first().fill("roti");
    await show(b(/^Roti/), 1800); await click(b(/^Roti/));
    const dialog = page.getByRole("dialog").first();
    await show(dialog, 1800);
    await show(dialog.getByText(/Impact on Targets/i).first(), 2500);
    const favorite = dialog.getByRole("button", { name: "Add to favorites" });
    if (await favorite.count()) await favorite.click();
  }],
  ["Select and log foods", "Pick two food results and use the Log Foods pill to add both.", async () => {
    await go("/foods?tab=search");
    await page.locator("main input").first().fill("roti");
    const picks = page.getByRole("button", { name: /^Select / });
    await picks.nth(0).click(); await picks.nth(1).click();
    await show(b(/^Log Foods/)); await click(b(/^Log Foods/));
    await wait(1300);
  }],
  ["Quick Add", "Enter a food name and macros and see the live calorie estimate.", async () => {
    await go("/foods?tab=quick");
    const panel = page.locator("main form").first();
    await panel.getByRole("textbox").first().fill("Demo snack");
    await panel.getByLabel(/Protein/).fill("8");
    await panel.getByLabel(/Carbs/).fill("24");
    await panel.getByLabel(/Fat/).fill("6");
    await show(text(/Estimated calories from macros/));
  }],
  ["Library and What fits my day?", "Open the new budget panel and enter a calorie amount to explore suggestions from the library.", async () => {
    await go("/foods?tab=library");
    await click(b("What fits my day?"));
    await page.getByRole("textbox", { name: /Calories to use/ }).first().fill("250");
    await show(b("What fits my day?"));
  }],
  ["Describe a meal", "Type 2 roti and dal, review the matches, then log them.", async () => {
    await go("/foods?tab=describe");
    await page.getByRole("textbox", { name: /Log by typing/ }).fill("2 roti and dal");
    await click(b("Find foods")); await show(b(/^Log \d+ item/));
    await click(b(/^Log \d+ item/));
  }],
  ["Photo scan", "Scan a non-private meal image and review food suggestions.", async () => {
    if (!photoConfigured) skip("The running environment has no confirmed photo provider or active mock.");
    if (photo && !existsSync(photo)) skip("The supplied non-private meal photo could not be found.");
    await go("/photo");
    const consent = b("OK");
    await page.locator('input[type="file"]').or(consent).first().waitFor({ state: "attached" });
    if (await consent.isVisible()) await consent.click();
    const demoImage = photo ?? {
      name: "sample-roti-and-dal.png",
      mimeType: "image/png",
      buffer: Buffer.from(await page.evaluate(() => {
        const canvas = document.createElement("canvas");
        canvas.width = 800;
        canvas.height = 600;
        const ctx = canvas.getContext("2d");
        const disc = (x, y, radius, color) => {
          ctx.fillStyle = color;
          ctx.beginPath();
          ctx.arc(x, y, radius, 0, Math.PI * 2);
          ctx.fill();
        };
        ctx.fillStyle = "#926442";
        ctx.fillRect(0, 0, 800, 600);
        disc(400, 300, 254, "#e8e4dc");
        disc(316, 364, 143, "#bb8247");
        disc(302, 341, 139, "#d3a261");
        for (let i = 0; i < 48; i++) {
          const angle = i * 2.39996;
          const distance = Math.sqrt(i / 48) * 129;
          disc(302 + Math.cos(angle) * distance, 341 + Math.sin(angle) * distance, 2 + (i % 5), "#976037");
        }
        disc(537, 219, 106, "#6c6253");
        disc(537, 219, 92, "#ce912b");
        for (let i = 0; i < 36; i++) {
          const angle = i * 2.39996;
          const distance = Math.sqrt(i / 36) * 85;
          disc(537 + Math.cos(angle) * distance, 219 + Math.sin(angle) * distance, 3, i % 5 ? "#edbc60" : "#53733a");
        }
        return canvas.toDataURL("image/png").split(",")[1];
      }), "base64"),
    };
    await page.locator('input[type="file"]').first().setInputFiles(demoImage);
    const results = page.getByRole("region", { name: "Scan results" });
    const unavailable = text(/Photo recognition is unavailable right now/i);
    const result = await Promise.race([
      results.waitFor({ timeout: 30000 }).then(() => true),
      unavailable.waitFor({ timeout: 30000 }).then(() => false),
    ]);
    if (!result) skip("The app reported that photo recognition was unavailable.");
    await show(results, 3500);
  }],
  ["Home after logging", "See the updated Thali, quests and food logging habit grid.", async () => {
    await go("/");
    await show(page.getByRole("img", { name: /kcal eaten/ }).first());
    await show(page.getByRole("heading", { name: "Daily quests" }), 1600);
    await show(page.getByRole("heading", { name: "Habits" }), 1800);
  }],
  ["Food Log and calendar", "Review the week strip, meal groups and subtotals, then open the day menu and calendar.", async () => {
    await go("/today");
    await show(page.getByRole("region", { name: "Week" }), 2200);
    await show(text(/Breakfast|Lunch|Dinner|Snack/), 1500);
    await click(b("Day menu")); await click(b("Show calendar"));
    await show(page.getByRole("dialog"));
  }],
  ["Select meals and copy", "Select diary entries and show the copy-to-today action.", async () => {
    await go("/today");
    await click(b("Day menu")); await click(b("Select meals"));
    const meal = page.locator('main input.diary-meal-check').first();
    await meal.check();
    const copy = b("To today");
    await show(copy);
    if (await copy.isEnabled()) await copy.click();
  }],
  ["Save as recipe", "Turn selected diary food into a prefilled reusable recipe, name it and save.", async () => {
    await go("/today");
    await click(b("Day menu")); await click(b("Select meals"));
    await page.locator('main input.diary-meal-check').first().check();
    await click(b("Save as recipe"));
    await page.waitForURL("**/recipes/new");
    await page.getByRole("textbox").first().fill("Demo roti meal");
    await show(b(/^Save recipe$/i));
    await click(b(/^Save recipe$/i));
    await page.waitForURL(url => /\/recipes(?:\/[^/]+)?$/.test(url.pathname) && !url.pathname.endsWith("/new"));
  }],
  ["Recipes", "Open the saved recipe and log its ingredients separately.", async () => {
    await go("/recipes");
    await show(text("Demo roti meal"), 2400);
    const row = page.locator("li").filter({ hasText: "Demo roti meal" }).first();
    const log = row.getByRole("button", { name: /Log/ }).first();
    if (await log.count()) await log.click(); else await click(text("Demo roti meal"));
    const separately = page.getByText("Log ingredients separately", { exact: true }).first();
    await show(separately); await separately.click();
    await click(page.getByRole("dialog").getByRole("button", { name: /^(Log|Add to log)/ }).last());
  }],
  ["Progress", "Use the Progress tab to record a demo weigh-in and review the summary and trend.", async () => {
    await go("/");
    await click(link("Progress"));
    await click(b(/^Log weight|Add weight/));
    await page.getByRole("dialog").locator("input").fill("67.5");
    await click(page.getByRole("dialog").getByRole("button", { name: /^(Save|Add weight)$/ }).first());
    await show(text("Current trend"), 2200);
    await show(page.getByLabel("Weight trend chart"), 2800);
  }],
  ["Beyond calories", "See the steps and water trackers alongside nutrition insights.", async () => {
    await go("/insights"); await show(text(/Steps/i), 2000); await show(text(/Water/i), 2400);
  }],
  ["Weekly meal plan", "See the weekly budget and generate a meal plan for this demo account.", async () => {
    await go("/meal-plan");
    await show(text(/Weekly budget/), 2300);
    await click(b("Generate plan"));
    await text(/Grocer|Shopping/i).waitFor({ timeout: 18000 });
    await show(text(/Grocer|Shopping/i), 2400);
  }],
  ["More, Khel and Parivaar", "Open More and visit the Khel games hub, Parivaar and Me.", async () => {
    await go("/"); await click(link("More"));
    await show(link(/^Khel/), 1800); await click(link(/^Khel/));
    await show(page.getByRole("heading", { name: "Khel", exact: true }), 2400);
    await go("/parivaar"); await show(page.getByRole("heading", { name: /Parivaar/ }).first(), 2200);
    await go("/profile"); await show(page.getByRole("heading").first(), 2200);
  }],
  ["Buddy Studio", "See Santra and browse Outfit and Buddy options.", async () => {
    await go("/profile");
    await page.getByRole("button", { name: "Change look", exact: true }).click();
    const studio = page.getByRole("dialog", { name: "Buddy Studio" });
    await show(studio.getByRole("tab", { name: "Outfit" }));
    await studio.getByRole("tab", { name: "Buddy", exact: true }).click();
    await show(studio.getByLabel("Give your buddy a name"));
  }],
  ["Me, language and theme", "Switch to Hindi and Marathi, return to English, then preview Dark mode.", async () => {
    await go("/profile");
    const language = page.getByRole("combobox", { name: /Language/ }).first();
    if (await language.count()) {
      await language.selectOption("HI"); await wait(2500);
      await language.selectOption("MR"); await wait(2500);
      await language.selectOption("EN");
    } else {
      await click(b(/^(Hindi|हिन्दी|हिंदी)$/)); await wait(2500);
      await click(b(/^(Marathi|मराठी)$/)); await wait(2500);
      await click(b(/^(English|अंग्रेज़ी|इंग्रजी)$/));
    }
    await theme("dark");
    await wait(2300);
    await theme("light");
  }],
  ["Privacy and Download my data", "Read the privacy page and find the data export action for this demo account.", async () => {
    await go("/privacy"); await show(page.getByRole("heading", { name: /Privacy/ }).first(), 2500);
    await go("/profile"); await show(b(/Download my data/), 2800);
  }],
  ["Dark theme on Home and Food Log", "Look at the Thali and diary in Dark mode before signing out.", async () => {
    await go("/profile"); await theme("dark");
    await go("/"); await show(page.getByRole("img", { name: /kcal eaten/ }).first());
    await go("/today"); await show(page.getByRole("region", { name: "Week" }));
  }],
  ["Sign out", "End the demo account’s session from Me.", async () => {
    await go("/profile"); await show(b("Log out"), 1700);
    await click(b("Log out")); await page.waitForURL("**/login");
    await show(page.getByRole("heading", { name: /Welcome back/ }));
  }],
];

try {
  start = Date.now();
  await go("/signup");
  for (const [index, [title, narration, action]] of tour.entries()) {
    const heading = "Step " + (index + 1) + " of " + tour.length + ": " + title;
    const entry = { title, narration, seconds: Math.max(0, (Date.now() - start) / 1000) };
    steps.push(entry);
    console.log(heading);
    try {
      await caption(heading + "\n" + narration);
      if (index > 1 && /\/(signup|onboarding|login)$/.test(new URL(page.url()).pathname)) {
        skip("Demo onboarding is incomplete or the authenticated session ended.");
      }
      await action();
      await wait(2700);
    } catch (error) {
      entry.skipped = error?.demoReason ?? "The expected control or result did not appear.";
      console.log(heading + " — skipped: " + entry.skipped);
      await caption(heading + "\nSkipped: " + entry.skipped).catch(() => {});
      await wait(3200);
    }
  }
} finally {
  await context.close();
  await recording.saveAs(join(output, "poshan-beta-demo.webm"));
  await recording.delete();
  await browser.close();
  await writeFile(join(output, "recording-steps.json"), JSON.stringify({
    steps, durationSeconds: (Date.now() - start) / 1000,
    photo: photo ? basename(photo) : null,
  }, null, 2));
}
}

async function recordSlow({ output, credentialsPath, chromium, web, api }) {
  const guideMarkdown = await readFile(new URL("./USER_GUIDE.md", import.meta.url), "utf8");
  const chapterMatches = [...guideMarkdown.matchAll(
    /^## (.+)\r?\n\r?\n!\[[^\]]+\]\(output\/guide\/screenshots\/([^)]+)\)\r?\n\r?\n### What this page is for\r?\n\r?\n([^\r\n]+)[\s\S]*?^### What to look at\r?\n\r?\n- ([^\r\n]+)/gm,
  )];
  const closing = guideMarkdown.match(/^## What is not in this beta\r?\n\r?\n- ([^\r\n]+)\r?\n- ([^\r\n]+)/m);
  if (chapterMatches.length !== 40 || !closing) throw new Error("The final user guide is incomplete.");
  const chapters = chapterMatches.map(([, title, image, purpose, detail]) => ({
    title, image, narration: purpose + " " + detail,
  }));
  chapters.push({ title: "What is not in this beta", narration: closing.slice(1).join(" ") });

  const destination = join(output, "poshan-beta-demo-slow.webm");
  const timelinePath = new URL("./NARRATION.md", import.meta.url);
  if (existsSync(destination)) throw new Error("A slow recording already exists. Archive it privately before starting another take.");
  const stored = await readFile(credentialsPath, "utf8");
  const account = [...stored.matchAll(/Guide demo \([^\r\n]+\)\r?\nEmail: (demo\.beta\.\d+@example\.com)\r?\nPassword: (Aa1![A-Za-z0-9_-]{32})/g)].at(-1);
  if (!account) throw new Error("The Part A demo credentials were not found.");
  const [, email, password] = account;
  for (const chapter of chapters.slice(0, -1)) {
    if (!/^\d{2}-[a-z0-9-]+\.png$/.test(chapter.image)
      || !existsSync(join(output, "guide", "screenshots", chapter.image))) {
      throw new Error("The guide screenshot set is incomplete.");
    }
  }

  const browser = await chromium.launch({ channel: "chromium" });
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true,
    hasTouch: true, locale: "en-IN", timezoneId: "Asia/Kolkata", colorScheme: "light",
    recordVideo: { dir: output, size: { width: 390, height: 844 } },
  });
  const prefix = web + "/__poshan_demo_reference__/";
  await context.route(prefix + "**", async route => {
    const name = new URL(route.request().url()).pathname.split("/").at(-1);
    if (/^\d{2}-[a-z0-9-]+\.png$/.test(name)) {
      return route.fulfill({ path: join(output, "guide", "screenshots", name), contentType: "image/png" });
    }
    if (name !== "screen" && name !== "closing") return route.abort();
    const image = new URL(route.request().url()).searchParams.get("image") || "";
    const figure = /^\d{2}-[a-z0-9-]+\.png$/.test(image)
      ? '<img class="reference" alt="Captured beta screen" src="' + prefix + image + '">'
      : '<main class="closing"><p>POSHAN / BETA REVIEW</p><h1>Thank you for taking a look.</h1></main>';
    await route.fulfill({
      contentType: "text/html",
      body: '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">' +
        '<title>Poshan beta reference</title><style>body{margin:0;background:#fff8eb;color:#273930;font:16px system-ui}' +
        '.reference{display:block;width:100%;height:auto}.closing{margin:28vh 22px 0;padding:20px;border-radius:24px;background:#e1eadc}.closing p{font-size:12px;letter-spacing:.14em}h1{font-size:38px;line-height:1.08}</style>' +
        figure + "</html>",
    });
  });
  let sent = false;
  await context.route(api + "/auth/login", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const body = route.request().postDataJSON();
    if (sent || body.email !== email) return route.abort();
    sent = true;
    await route.continue({ postData: JSON.stringify({ ...body, password }) });
  });

  const page = await context.newPage();
  page.setDefaultTimeout(5500);
  page.setDefaultNavigationTimeout(12000);
  const video = page.video();
  const clock = performance.now();
  const navDelay = () => page.waitForTimeout(2000);
  const hold = milliseconds => page.waitForTimeout(milliseconds);
  const go = async url => {
    await page.goto(url.startsWith("http") ? url : web + url, { waitUntil: "domcontentloaded" });
    await navDelay();
  };
  const role = (kind, name) => page.getByRole(kind, { name, exact: typeof name === "string" }).first();
  const button = name => role("button", name);
  const heading = name => role("heading", name);
  const link = name => role("link", name);
  const text = name => page.getByText(name, { exact: typeof name === "string" }).first();
  const tab = name => page.locator("#logger-tab-" + name);
  const type = async (locator, value) => {
    await locator.fill("");
    await locator.pressSequentially(value, { delay: 120 });
  };

  async function caption(index, chapter, explanation = chapter.narration) {
    await page.evaluate(({ title, body }) => {
      let element = document.querySelector("#slow-demo-caption");
      if (!element) {
        element = document.createElement("aside");
        element.id = "slow-demo-caption";
        element.style.cssText = "position:fixed;inset:8px 8px auto;z-index:2147483647;pointer-events:none;background:#16261f;color:#fff7e8;padding:10px 12px;border:1px solid #a3c1aa;border-radius:14px;box-shadow:0 2px 12px #0007;font:14px/1.32 system-ui;white-space:pre-line";
        document.body.append(element);
      }
      element.replaceChildren();
      const label = document.createElement("strong");
      label.textContent = title;
      element.append(label, document.createTextNode("\n" + body));
    }, { title: "Step " + (index + 1) + " of " + chapters.length + ": " + chapter.title, body: explanation });
  }

  async function scroll(delta, selector) {
    await page.evaluate(({ amount, selector }) => new Promise(done => {
      const target = selector ? document.querySelector(selector) : document.scrollingElement;
      if (!target) { done(); return; }
      const from = target.scrollTop;
      const to = Math.min(target.scrollHeight - target.clientHeight, Math.max(0, from + amount));
      const duration = Math.abs(to - from) / 120 * 1000;
      const started = performance.now();
      function frame(time) {
        const portion = duration ? Math.min(1, (time - started) / duration) : 1;
        target.scrollTop = from + (to - from) * portion;
        if (portion < 1) requestAnimationFrame(frame); else done();
      }
      requestAnimationFrame(frame);
    }), { amount: delta, selector });
    await hold(1500);
  }

  async function spotlight(locator, { noScroll = false } = {}) {
    await locator.waitFor();
    const delta = await locator.evaluate(el => {
      const rect = el.getBoundingClientRect();
      return Math.max(-1100, Math.min(1100, rect.top - window.innerHeight * .35));
    });
    if (!noScroll && Math.abs(delta) > 145) await scroll(delta);
    await locator.evaluate(el => {
      document.getElementById("slow-demo-outline")?.remove();
      const rect = el.getBoundingClientRect();
      const outline = document.createElement("div");
      outline.id = "slow-demo-outline";
      const visibleTop = Math.max(rect.top, 110);
      const visibleBottom = Math.min(rect.bottom, innerHeight - 8);
      if (visibleBottom <= visibleTop) return;
      outline.style.cssText = "position:fixed;z-index:2147483646;pointer-events:none;border:3px solid #81c8a2;" +
        "border-radius:16px;box-shadow:0 0 0 3px #254f4266,0 0 14px #81c8a288;box-sizing:border-box;" +
        "left:" + Math.max(7, rect.left - 4) + "px;top:" + visibleTop + "px;width:" +
        Math.min(innerWidth - 14, rect.width + 8) + "px;height:" + (visibleBottom - visibleTop) + "px";
      document.body.append(outline);
      outline.animate([{ opacity: 0 }, { opacity: 1, offset: .22 }, { opacity: 1, offset: .72 }, { opacity: 0 }],
        { duration: 2200, fill: "both" }).finished.then(() => outline.remove()).catch(() => {});
    });
    await hold(1500);
  }

  const reference = async chapter => {
    await go(prefix + "screen?image=" + encodeURIComponent(chapter.image));
    await page.locator(".reference").evaluate(async image => image.decode());
  };
  const referenceFocus = async () => {
    const screenshot = page.locator(".reference");
    await spotlight(screenshot, { noScroll: true });
    const tall = await screenshot.evaluate(image => image.getBoundingClientRect().height > 1030);
    if (tall) {
      await scroll(540);
      await spotlight(screenshot, { noScroll: true });
    }
  };
  const openSearch = async () => {
    await go("/foods?tab=search");
    await tab("search").waitFor();
  };
  const findRoti = async () => {
    await type(page.getByPlaceholder(/Try roti/), "roti");
    await button(/^Roti/).waitFor();
  };
  const theme = async value => {
    await go("/profile");
    await page.locator(".theme-options label").filter({
      has: page.locator('input[name="theme"][value="' + value + '"]'),
    }).click();
    await page.waitForFunction(value => document.documentElement.dataset.theme === value, value);
  };
  const language = async (name, lang) => {
    await go("/profile");
    await Promise.all([
      page.waitForResponse(response => response.url() === api + "/me/settings" &&
        response.request().method() === "PATCH" && response.ok()),
      button(name).click(),
    ]);
    await go("/");
    await page.waitForFunction(lang => document.documentElement.lang.toLowerCase().startsWith(lang), lang);
  };
  const selectMeal = async () => {
    await button("Day menu").click();
    await button("Select meals").click();
    await page.locator("input.diary-meal-check").first().check();
  };
  const login = async () => {
    await go("/login");
    await type(page.locator("#login-email"), email);
    // Only the fixed placeholder enters the DOM. The real password is used in the private request body.
    await page.locator("#login-password").fill("••••••••••••");
    await Promise.all([
      page.waitForResponse(response => response.url() === api + "/auth/login" &&
        response.request().method() === "POST" && response.ok()),
      button("Log in").click(),
    ]);
    await page.waitForURL(web + "/");
    await navDelay();
  };
  const home = async () => { await go("/"); await heading("Habits").waitFor(); };
  const foodLog = async () => { await go("/today"); await page.locator(".diary-meal").first().waitFor(); };
  const progress = async () => { await go("/progress"); await text("Current trend").waitFor(); };
  const live = new Map([
    [14, { enter: async () => { await login(); await heading("Habits").waitFor(); }, show: async () => {
      await spotlight(page.getByRole("navigation", { name: "Main menu" }), { noScroll: true });
      for (const target of [link(/^Visit .* home/), role("img", /kcal eaten/), heading("Daily quests"),
        heading("Insights"), heading("Habits"), link(/Weekly meal plan/)]) await spotlight(target);
    }}],
    [15, { enter: async () => {
      await home(); await button("This week").click(); await role("group", "This week").waitFor();
    }, show: () => spotlight(role("group", "This week")) }],
    [16, { enter: async () => {
      await go("/"); await link("Log food").click(); await navDelay(); await tab("scan").click();
    }, show: () => spotlight(tab("scan")) }],
    [17, { enter: openSearch, show: async () => {
      await findRoti();
      const picks = page.getByRole("button", { name: /^Select / });
      await picks.nth(0).click(); await picks.nth(1).click();
      await spotlight(button(/^Log Foods/), { noScroll: true });
    }}],
    [18, { enter: async () => { await openSearch(); await findRoti(); await button(/^Roti/).click(); },
      show: async () => {
        await spotlight(page.getByRole("dialog").first(), { noScroll: true });
        const impact = text(/Impact on targets/i);
        await impact.waitFor();
        await impact.evaluate(el => {
          for (let ancestor = el.parentElement; ancestor; ancestor = ancestor.parentElement) {
            if (ancestor.scrollHeight > ancestor.clientHeight && /auto|scroll/.test(getComputedStyle(ancestor).overflowY)) {
              ancestor.id = "slow-demo-food-scroll";
              break;
            }
          }
        });
        await scroll(280, "#slow-demo-food-scroll");
        await spotlight(impact, { noScroll: true });
      } }],
    [19, { enter: () => go("/foods?tab=quick"), show: async () => {
      await type(page.getByLabel("Name (optional)"), "Yogurt and fruit");
      for (const [name, amount] of [[/Protein/, "8"], [/Carbs/, "24"], [/Fat/, "6"]]) {
        await type(page.getByLabel(name).first(), amount);
      }
      await spotlight(text(/Estimated calories from macros/));
    }}],
    [20, { enter: async () => { await go("/foods?tab=library"); await button("What fits my day?").click(); },
      show: async () => {
        await type(page.getByLabel(/Calories to use/), "250");
        await spotlight(button("What fits my day?"));
      }}],
    [21, { enter: () => go("/foods?tab=describe"), show: async () => {
      await type(role("textbox", /Log by typing/), "2 roti and dal");
      await button("Find foods").click();
      await spotlight(button(/^Log \d+ item/));
    }}],
    [22, { enter: foodLog, show: async () => {
      await spotlight(role("region", "Week")); await spotlight(page.locator(".diary-subtotal").first());
    }}],
    [23, { enter: async () => { await foodLog(); await button("Day menu").click(); },
      show: () => spotlight(page.getByRole("dialog").first(), { noScroll: true }) }],
    [24, { enter: async () => { await foodLog(); await button("Day menu").click(); await button("Show calendar").click(); },
      show: () => spotlight(page.getByRole("dialog").first(), { noScroll: true }) }],
    [25, { enter: async () => { await foodLog(); await selectMeal(); },
      show: () => spotlight(button("Save as recipe"), { noScroll: true }) }],
    [26, { enter: async () => { await foodLog(); await selectMeal(); await button("Save as recipe").click(); await page.waitForURL("**/recipes/new"); await navDelay(); },
      show: () => spotlight(button("Save recipe")) }],
    [27, { enter: () => go("/recipes"), show: () => spotlight(text("Roti and dal lunch")) }],
    [28, { enter: async () => {
      await go("/recipes");
      await page.locator("li").filter({ hasText: "Roti and dal lunch" }).getByRole("button", { name: "Log" }).click();
      await text("Log ingredients separately").click();
      await text(/Amounts come from current food data/).waitFor();
    }, show: () => spotlight(text("Log ingredients separately"), { noScroll: true }) }],
    [29, { enter: async () => { await home(); await link("Progress").click(); await navDelay(); },
      show: async () => { await spotlight(text("Current trend")); await spotlight(page.getByLabel("Weight trend chart")); } }],
    [30, { enter: () => go("/insights"), show: async () => {
      await spotlight(heading("Beyond calories")); await spotlight(page.getByLabel("Steps today"));
      await spotlight(button("+1 glass"));
    }}],
    [31, { enter: () => go("/meal-plan"), show: async () => {
      await spotlight(text(/Weekly budget/i)); await spotlight(text(/Grocer|Shopping/i));
    }}],
    [32, { enter: async () => { await home(); await link("More").click(); await navDelay(); },
      show: () => spotlight(link(/^Khel/)) }],
    [33, { enter: () => go("/profile"), show: async () => {
      for (const target of [text("My goal"), heading("Language"), text("Theme"), link("Privacy Policy"),
        button("Download my data")]) await spotlight(target);
    }}],
    [34, { enter: () => language(/^(हिन्दी|हिंदी|Hindi)$/, "hi"),
      show: () => spotlight(page.locator(".habit-grid").first()) }],
    [35, { enter: () => language(/^(मराठी|Marathi)$/, "mr"),
      show: () => spotlight(page.locator(".habit-grid").first()) }],
    [36, { enter: async () => { await language(/^(English|इंग्रजी|अंग्रेज़ी)$/, "en"); await go("/profile?studio=1"); },
      show: async () => {
        const studio = page.getByRole("dialog", { name: "Buddy Studio" });
        await spotlight(studio.getByRole("tab", { name: "Outfit" }));
        await studio.getByRole("tab", { name: "Buddy", exact: true }).click();
        await spotlight(studio.getByLabel("Give your buddy a name"));
      } }],
    [37, { enter: async () => { await theme("dark"); await home(); }, show: () => spotlight(role("img", /kcal eaten/)) }],
    [38, { enter: foodLog, show: () => spotlight(page.locator(".diary-subtotal").first()) }],
    [39, { enter: openSearch, show: async () => { await findRoti(); await spotlight(button(/^Roti/)); } }],
    [40, { enter: progress, show: () => spotlight(text("Current trend")) }],
  ]);

  const timeline = [];
  const ensureServers = async () => {
    try {
      const responses = await Promise.all([web, api + "/health"].map(url => fetch(url, { signal: AbortSignal.timeout(5000) })));
      if (!responses.every(response => response.ok)) throw new Error();
    } catch {
      throw new Error("The running Poshan servers stopped responding. Recording halted.");
    }
  };
  let liveReady = false;
  async function narrate(index, chapter, mode, action, reason) {
    const started = performance.now();
    const words = chapter.narration.trim().split(/\s+/u).length;
    const duration = 4000 + 450 * words;
    const entry = { ...chapter, mode, seconds: (started - clock) / 1000, reason };
    timeline.push(entry);
    if (reason) {
      await caption(index, chapter, "Skipped: " + reason);
      await hold(4000);
    }
    await caption(index, chapter);
    const narrated = performance.now();
    try {
      await action?.();
    } catch {
      entry.reason = "The expected control did not appear. The guide capture follows.";
      entry.mode = "Guide fallback";
      await caption(index, chapter, "Skipped: " + entry.reason);
      await hold(4000);
      if (chapter.image) {
        await reference(chapter);
        await caption(index, chapter);
        await referenceFocus();
        await hold(duration);
      }
      return;
    }
    await hold(Math.max(0, duration - (performance.now() - narrated)));
  }

  try {
    for (const [index, chapter] of chapters.entries()) {
      await ensureServers();
      const step = index + 1;
      console.log("Step " + step + " of " + chapters.length + ": " + chapter.title);
      if (!chapter.image) {
        await go(prefix + "closing");
        await narrate(index, chapter, "Closing", () => spotlight(page.locator(".closing")));
        continue;
      }
      if (step <= 13) {
        await reference(chapter);
        await narrate(index, chapter, "Part A capture", referenceFocus);
        continue;
      }
      try {
        const scene = live.get(step);
        if (step > 14 && !liveReady) throw new Error();
        await scene.enter();
        if (step === 14) liveReady = true;
        if (step >= 37) await page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
        await narrate(index, chapter, "Live demo", scene.show);
      } catch {
        const reason = step === 14 ? "The existing demo account could not be opened." :
          "The live screen could not be confirmed. The guide capture follows.";
        console.log("Skipped live step " + step);
        await reference(chapter);
        await narrate(index, chapter, "Guide fallback", referenceFocus, reason);
      }
    }
  } finally {
    await context.close();
    await video.saveAs(destination);
    await video.delete();
    await browser.close();
    const stamp = seconds => {
      const whole = Math.floor(seconds);
      return Math.floor(whole / 60) + ":" + String(whole % 60).padStart(2, "0");
    };
    const narration = timeline.map((item, index) =>
      (index + 1) + ". **" + stamp(item.seconds) + " · " + item.title + "** (" + item.mode + ")\n\n" +
      "   " + (item.reason ? "Skipped: " + item.reason + "\n\n   " : "") +
      "“" + item.narration + "”",
    ).join("\n\n");
    await writeFile(timelinePath,
      "# Poshan beta slow-demo narration\n\n" +
      "The opening uses the verified signup and onboarding screenshots from Part A. The live walkthrough reuses that same account. The captions quote the final user guide. Times are approximate.\n\n" + narration + "\n");
    console.log(JSON.stringify({
      chapters: chapters.length,
      fallbacks: timeline.filter(item => item.reason).map(({ title, reason }) => ({ title, reason })),
    }));
  }
}
