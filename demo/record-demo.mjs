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
  ["Santra’s room", "Visit the room through its normal page in the beta.", async () => {
    await go("/buddy"); await show(page.getByRole("heading", { name: /home/i }).first());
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
