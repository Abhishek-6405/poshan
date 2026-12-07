import { randomBytes } from "node:crypto";
import { execFileSync } from "node:child_process";
import { appendFile, mkdir, readFile, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseEnv } from "node:util";

const root = resolve(process.cwd());
const source = fileURLToPath(new URL(".", import.meta.url));
const output = join(root, "demo", "output");
const guide = join(output, "guide");
const screenshots = join(guide, "screenshots");
const web = "http://localhost:5173";
const api = "http://localhost:3000";
const date = new Intl.DateTimeFormat("en-IN", { dateStyle: "long", timeZone: "Asia/Kolkata" }).format(new Date());

async function preflight() {
  try {
    const env = parseEnv(await readFile(join(root, ".env"), "utf8"));
    const db = new URL(env.DATABASE_URL);
    if (!["postgresql:", "postgres:"].includes(db.protocol) ||
        !["localhost", "127.0.0.1", "[::1]"].includes(db.hostname) ||
        [...db.searchParams.keys()].some(k => /^(host|hostaddr|socket|port|service)$/i.test(k))) {
      throw new Error();
    }
    console.log(JSON.stringify({
      host: db.hostname, port: db.port || "5432",
      database: decodeURIComponent(db.pathname.slice(1)),
    }));
  } catch {
    throw new Error("Could not confirm a loopback database configuration.");
  }
  try {
    const [frontend, backend] = await Promise.all([
      fetch(web, { signal: AbortSignal.timeout(5000) }),
      fetch(api + "/health", { signal: AbortSignal.timeout(5000) }),
    ]);
    if (!frontend.ok || !backend.ok || !/<title>[^<]*Poshan/i.test(await frontend.text())) throw new Error();
  } catch {
    throw new Error("Poshan web and API must already respond on ports 5173 and 3000.");
  }
  try {
    execFileSync("git", ["check-ignore", "demo/output/credentials.txt", "demo/output/guide/USER_GUIDE.pdf"], { stdio: "ignore" });
  } catch {
    throw new Error("Exclude /demo/output/ in .git/info/exclude before capturing.");
  }
}

const { chromium } = createRequire(join(root, "package.json"))("@playwright/test");
const rows = [];
const section = (id, title, purpose, steps, look, limit) => {
  const row = { id, title, purpose, steps, look, limit };
  rows.push(row);
  return row;
};
const split = value => value.split("|");
const S = (id, title, purpose, steps, look, limit) =>
  section(id, title, purpose, split(steps), split(look), limit);

const signup = S("01-sign-up", "Sign up", "Create your own Poshan account.",
  "Open Sign up.|Enter your name, email and a strong password.|Review the two agreements and select them if you agree.|Choose Sign up.",
  "The form links to the terms and privacy policy.|An account keeps your log and settings together.");
const onboarding = [
  S("02-buddy-choice", "Onboarding: choose a buddy", "Pick the companion you will see in Poshan.",
    "Review the buddy choices.|Choose Santra or another buddy.|Name your buddy and tap Meet.", "The selected buddy is marked.|The name carries through to Home."),
  S("03-your-name", "Onboarding: your name", "Choose how Poshan greets you.",
    "Check the suggested name.|Change it if you like.|Tap Next.", "The name is editable.|The setup continues one screen at a time."),
  S("04-health-consent", "Onboarding: health data", "Review what Poshan needs to set up your plan.",
    "Read what information the app stores.|Choose whether to agree.|Tap Next to continue if you agree.", "The screen explains the purpose of the data.|It points to the account privacy controls."),
  S("05-birthday", "Onboarding: date of birth", "Give Poshan your date of birth for plan setup.",
    "Open the date field.|Enter your birth date.|Tap Next.", "The date has its own step.|You can go back during setup."),
  S("06-sex", "Onboarding: sex", "Select the information the app uses for its estimate.",
    "Read the listed choices.|Select the option that fits.|Tap Next.", "The selected answer is highlighted.|The plan is an estimate."),
  S("07-height", "Onboarding: height", "Add your height for the starting plan.",
    "Check the unit displayed.|Enter your height.|Tap Next.", "The unit is shown with the input.|Height and weight are separate steps."),
  S("08-weight", "Onboarding: starting weight", "Add the first weight entry.",
    "Check that the field uses kilograms.|Enter your weight.|Tap Next.", "This is your starting entry.|Later entries are added in Progress."),
  S("09-activity", "Onboarding: activity", "Tell Poshan how active your usual day is.",
    "Read the activity descriptions.|Choose the closest match.|Tap Next.", "The options describe everyday activity.|Choose what reflects your usual routine."),
  S("10-diet", "Onboarding: diet", "Choose how you usually eat.",
    "Read the diet choices.|Choose the closest option.|Tap Next.", "Vegetarian is one of the choices.|You can later revisit your details in Me."),
  S("11-goal", "Onboarding: goal", "Pick the direction for your starting plan.",
    "Read the goal choices.|Choose the one that fits your aim.|Tap Next.", "Maintaining weight is an option.|The goal affects the starting plan."),
  S("12-setup-language", "Onboarding: language", "Choose the language for the app.",
    "Choose English, Hindi or Marathi.|Review the selection.|Tap Make my plan.", "All three languages are offered in setup.|Me has a language control for later changes."),
  S("13-first-targets", "Onboarding: first targets", "See your starting calorie and nutrient targets.",
    "Read the daily targets.|Read the short explanation.|Tap Go to Home.", "Calories, protein, carbs and fat are shown separately.|These are starting estimates."),
];
const home = S("14-home", "Home: today’s Thali, quests and habits", "See today’s food totals and the rest of your dashboard.",
  "Open Home from the bottom bar.|Read the Thali and its nutrient totals.|Scroll to quests, Insights, Habits and the lower links.|Open Me from the buddy avatar or streak.",
  "The Thali changes with logged meals.|Quests and the habit grid show different kinds of progress.|The lower links open meal planning and Beyond calories.");
const weekly = S("15-home-weekly", "Home: weekly nutrition", "Review the recent daily intake bars.",
  "Find the Thali card on Home.|Tap This week in the card controls.|Read the daily bars and any totals shown.",
  "The weekly card stays on Home.|Days with food logs stand out from empty days.");
const scan = S("16-logger-scan", "Logger: Scan", "Find entry points for photo and barcode scanning.",
  "Tap the centre plus.|Choose Scan.|Pick photo or barcode and follow the prompts.",
  "Photo and barcode are separate options.|Other logger tabs stay available.",
  "This guide captures the Scan tab. A successful photo recognition result was not tested.");
const search = S("17-logger-search", "Logger: Search and select", "Find foods and queue several items for one log entry.",
  "Open Search from the centre plus.|Type a food such as roti.|Review the groups and select two results.|Use the Log Foods pill to add them.",
  "Results are grouped when available.|The pill shows the selected count and calories.");
const detail = S("18-food-detail", "Food detail", "Review the serving and nutrition before logging.",
  "Open a food result by name.|Switch the serving unit or change the amount.|Review the macro percentages and Impact on targets.|Add the food to your log or close the sheet.",
  "The unit chips change the portion.|The rings show how the portion contributes to daily targets.");
const quick = S("19-logger-quick-add", "Logger: Quick add", "Enter nutrition from a label or a food you already know.",
  "Choose Quick add.|Enter the food name if you want.|Enter protein, carbs and fat to see the calorie estimate.|Review the estimate and log the entry if it looks right.",
  "The estimate changes as you enter values.|You can apply it to the calorie field.");
const library = S("20-logger-library", "Logger: Library and What fits my day?", "Find saved foods and explore what fits a calorie amount.",
  "Open Library.|Open What fits my day?|Enter a calorie amount.|Choose Fits my calories or Higher protein.",
  "The budget panel uses items already in your library.|An empty result means no saved item fits that amount.");
const describe = S("21-logger-describe", "Logger: Describe", "Start a meal entry by typing what you ate.",
  "Choose Describe.|Type a meal, such as 2 roti and dal.|Tap Find foods and check the matches.|Log the matches when they look right.",
  "The app shows what it matched before logging.|Review quantities before you confirm.");
const diary = S("22-food-log", "Food Log", "Review logged meals and nutrition for a date.",
  "Tap Food Log in the bottom bar.|Choose a day in the week strip.|Scroll through the meal groups.|Read the subtotals below each meal heading.",
  "The week strip changes the selected day.|Meal subtotals are separate from the day total.");
const dayMenu = S("23-food-log-day-menu", "Food Log: day menu", "Find the controls for the selected diary day.",
  "Open Food Log.|Tap Day menu near the date.|Choose calendar, meal selection or a display option.",
  "The menu belongs to the selected date.|Display controls are grouped with diary actions.");
const calendar = S("24-food-log-calendar", "Food Log: calendar", "Jump to a different date in your diary.",
  "Open Day menu.|Choose Show calendar.|Tap a date to open it in Food Log.",
  "Marked dates show where meals were logged.|The calendar supports month navigation.");
const select = S("25-food-log-select", "Food Log: select meals", "Choose meals to copy or save as a recipe.",
  "Open Day menu and choose Select meals.|Select the checkbox next to one or more meals.|Tap To today to copy, or Save as recipe to open the builder.",
  "The copy bar appears in selection mode.|Save as recipe uses supported selected foods.");
const builder = S("26-recipe-builder", "Recipe builder from Food Log", "Turn selected foods into a named recipe.",
  "Select meals in Food Log.|Tap Save as recipe.|Review the prefilled ingredients and enter a recipe name.|Tap Save recipe.",
  "The builder starts with ingredients from the diary.|Review servings before saving.");
const recipeList = S("27-recipes", "Recipes list", "Find and reuse recipes you have saved.",
  "Open My recipes.|Find the recipe by name.|Choose Edit to change it or Log to use it.",
  "The list shows servings and ingredients.|The Log button opens the recipe sheet.");
const recipeLog = S("28-recipe-log", "Recipe log sheet", "Choose how a recipe appears in your diary.",
  "Tap Log next to a recipe.|Set the serving amount.|Turn on Log ingredients separately if you want individual food entries.|Review and confirm.",
  "Separate logging shows an ingredient list.|You can review the resulting entries in Food Log.");
const progress = S("29-progress", "Progress", "Log a weigh-in and review the trend over time.",
  "Tap Progress in the bottom bar.|Choose Log weight.|Enter a weight and save.|Review the summary and chart.",
  "The chart reflects saved weigh-ins.|A new account has a short history.");
const beyond = S("30-beyond-calories", "Beyond calories", "Review steps, water and more than calorie totals.",
  "Open Beyond calories from Home.|Enter today's step count and tap Save steps.|Tap +1 glass after a glass of water.|Review the updated totals.",
  "Steps and glasses have separate goals.|Food insights appear alongside these trackers.");
const plan = S("31-weekly-meal-plan", "Weekly meal plan", "Create a suggested week of meals within a budget.",
  "Open Weekly meal plan.|Review the weekly budget in rupees.|Tap Generate plan.|Review the meal ideas and grocery list.",
  "The budget and grocery details help with planning.|The plan is a suggestion.");
const more = S("32-more", "More", "Find sections outside the main diary and Progress tabs.",
  "Tap More in the bottom bar.|Browse the list of features.|Choose an entry such as Me, Khel or Parivaar.",
  "More keeps the five-item bottom bar simple.|The list links to other parts of Poshan.");
const me = S("33-me", "Me: goal, language, theme and privacy", "Review your personal plan and account settings.",
  "Open Me from More.|Review the current goal and change it only if needed.|Choose a language and theme.|Find Privacy Policy and Download my data.",
  "Goal and account controls are on the same page.|The screenshot includes the export control.",
  "The guide shows the export control. It does not open or include a data export.");
const hindi = S("34-home-hindi", "Home in Hindi", "See the dashboard with Hindi interface text.",
  "Open Me and find Language.|Choose Hindi.|Return to Home.", "The navigation and dashboard labels change.|Your logged totals stay with the same account.");
const marathi = S("35-home-marathi", "Home in Marathi", "See the dashboard with Marathi interface text.",
  "Open Me and find Language.|Choose Marathi.|Return to Home.", "The same Home layout is used.|You can return to English in Me.");
const studio = S("36-buddy-studio", "Buddy Studio", "See your buddy and browse ways to personalise it.",
  "Open Me and choose Change look.|Browse Outfit colours.|Select Buddy to see the available characters.",
  "Santra uses 3D when supported.|Other characters use their illustrations.");
const darkHome = S("37-dark-home", "Dark mode: Home", "See the same Home dashboard with a dark theme.",
  "Open Me and find Theme.|Choose Dark.|Return to Home.", "The dashboard keeps the same layout.|The Thali retains its nutrient colours.");
const darkDiary = S("38-dark-food-log", "Dark mode: Food Log", "Review diary entries with the dark theme enabled.",
  "Select Dark in Me.|Tap Food Log.|Review the week strip and meal subtotals.", "Date controls stay in the same places.|The meal text sits on dark cards.");
const darkLogger = S("39-dark-logger", "Dark mode: logger", "Use food search with the dark theme enabled.",
  "Select Dark in Me.|Tap the centre plus.|Search for a food.", "The tab row stays available.|The search design matches the selected theme.");
const darkProgress = S("40-dark-progress", "Dark mode: Progress", "Read your weight summary in the dark theme.",
  "Select Dark in Me.|Tap Progress.|Review the summary and chart.", "The chart and weight summary remain in place.|You can switch back to Light in Me.");

let browser;
let context;
let page;
const captured = [];
const seedNotes = [];

async function capture(row, action) {
  try {
    await action?.();
    await page.evaluate(async () => {
      await document.fonts.ready;
      await Promise.all([...document.images].filter(i => i.complete).map(i => i.decode().catch(() => {})));
    });
    const file = row.id + ".png";
    const png = await page.screenshot({ path: join(screenshots, file), fullPage: true, animations: "disabled" });
    row.image = file;
    delete row.skip;
    row.height = png.readUInt32BE(20);
    row.width = png.readUInt32BE(16);
    captured.push(row.id);
    console.log("Captured " + row.id + " " + row.width + "x" + row.height);
  } catch {
    row.skip = "The expected screen or result could not be confirmed.";
    console.log("Skipped " + row.id + ": " + row.skip);
  }
}

async function seed(name, action) {
  try {
    await action();
    seedNotes.push(name + " confirmed.");
  } catch {
    seedNotes.push(name + " could not be confirmed.");
  }
}

async function restoreCapture() {
  const prior = JSON.parse(await readFile(join(guide, "capture-report.json"), "utf8"));
  seedNotes.push(...prior.seedNotes);
  for (const row of rows) {
    if (prior.captured.includes(row.id)) {
      row.image = row.id + ".png";
      const png = await readFile(join(screenshots, row.image));
      row.width = png.readUInt32BE(16);
      row.height = png.readUInt32BE(20);
      captured.push(row.id);
    }
    row.skip = prior.skipped.find(item => item.id === row.id)?.skip;
  }
}

async function runCapture() {
  await preflight();
  await mkdir(screenshots, { recursive: true });
  browser = await chromium.launch({ channel: "chromium" });
  if (process.argv.includes("--render-only")) {
    await restoreCapture();
    return;
  }
  context = await browser.newContext({
    viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true,
    hasTouch: true, locale: "en-IN", timezoneId: "Asia/Kolkata",
  });
  page = await context.newPage();
  page.setDefaultTimeout(5500);
  const role = (kind, name) => page.getByRole(kind, { name, exact: typeof name === "string" }).first();
  const button = name => role("button", name);
  const heading = name => role("heading", name);
  const text = name => page.getByText(name, { exact: typeof name === "string" }).first();
  const label = name => page.getByLabel(name, { exact: typeof name === "string" }).first();
  const go = path => page.goto(web + path, { waitUntil: "domcontentloaded", timeout: 11000 });
  const next = () => button("Next").click();
  const radio = name => role("radio", name).click();
  const theme = async value => {
    await page.locator(".theme-options label").filter({
      has: page.locator('input[name="theme"][value="' + value + '"]'),
    }).click();
    await page.waitForFunction(value => document.documentElement.dataset.theme === value, value);
  };
  const dayMenuOpen = () => button("Day menu").click();
  const selectMeal = async () => {
    await dayMenuOpen();
    await button("Select meals").click();
    await page.locator("input.diary-meal-check").first().check();
  };
  const searchRoti = async () => {
    await go("/foods?tab=search");
    await page.getByPlaceholder(/Try roti/).fill("roti");
    await button(/^Roti/).waitFor();
  };
  const response = (path, method) => page.waitForResponse(r =>
    r.url() === api + path && r.request().method() === method && r.ok(), { timeout: 8500 });
  const act = async (path, method, action) => {
    await Promise.all([response(path, method), action()]);
  };

  const showWeek = async () => {
    await button("This week").click();
    await role("group", "This week").waitFor();
  };
  const showRecipe = async () => {
    await page.locator("li").filter({ hasText: "Roti and dal lunch" }).getByRole("button", { name: "Log" }).click();
    await page.getByText("Log ingredients separately", { exact: true }).click();
    await text(/Amounts come from current food data/).waitFor();
  };
  const showBeyond = async () => {
    await heading("Beyond calories").waitFor();
    await button("+1 glass").waitFor();
  };

  if (process.argv.includes("--finish")) {
    await restoreCapture();
    const credentials = await readFile(join(output, "credentials.txt"), "utf8");
    const latest = [...credentials.matchAll(/Guide demo \([^\r\n]+\)\r?\nEmail: (demo\.beta\.\d+@example\.com)\r?\nPassword: (Aa1![A-Za-z0-9_-]{32})/g)].at(-1);
    if (!latest) throw new Error("The earlier guide account could not be found.");
    const [, ownEmail, ownPassword] = latest;
    let sent = false;
    await context.route(api + "/auth/login", async route => {
      if (route.request().method() !== "POST") return route.continue();
      const data = route.request().postDataJSON();
      if (sent || data.email !== ownEmail) return route.abort();
      sent = true;
      await route.continue({ postData: JSON.stringify({ ...data, password: ownPassword }) });
    });
    await go("/login");
    await page.locator("#login-email").fill(ownEmail);
    await page.locator("#login-password").fill("••••••••••••");
    await act("/auth/login", "POST", () => button("Log in").click());
    await page.waitForURL(web + "/");
    const retry = [
      [weekly, async () => { await go("/"); await showWeek(); }],
      [recipeLog, async () => { await go("/recipes"); await showRecipe(); }],
      [beyond, async () => { await go("/insights"); await showBeyond(); }],
    ];
    for (const [row, action] of retry) if (row.skip) await capture(row, action);
    return;
  }

  const email = "demo.beta." + Date.now() + "@example.com";
  const password = "Aa1!" + randomBytes(24).toString("base64url");
  let submitted = false;
  await context.route(api + "/auth/register", async route => {
    if (route.request().method() !== "POST") return route.continue();
    const data = route.request().postDataJSON();
    if (submitted || data.email !== email) return route.abort();
    submitted = true;
    await route.continue({ postData: JSON.stringify({ ...data, password }) });
  });
  await go("/signup");
  await capture(signup, () => heading("Create your account").waitFor());
  await label("Name").fill("Guide Demo");
  await page.locator("#signup-email").fill(email);
  await page.locator("#signup-password").fill("••••••••••••");
  await page.getByRole("checkbox").nth(0).check();
  await page.getByRole("checkbox").nth(1).check();
  await appendFile(join(output, "credentials.txt"),
    "\nGuide demo (" + date + ")\nEmail: " + email + "\nPassword: " + password + "\n", { mode: 0o600 });
  await act("/auth/register", "POST", () => button("Sign up").click());
  await page.waitForURL("**/onboarding");
  console.log("Fresh guide signup confirmed.");
  const on = async (index, action, advance = next) => {
    await capture(onboarding[index], action);
    await advance();
  };
  await on(0, () => radio(/Santra/), () => button(/^Meet /).click());
  await on(1, () => label("Your name").fill("Guide Demo"));
  await on(2, () => page.getByRole("checkbox").check());
  await on(3, () => label("Date of birth").fill("1995-04-12"));
  await on(4, () => radio(/^Female/));
  await on(5, () => label("Height (cm)").fill("162"));
  await on(6, () => label("Weight (kg)").fill("68"));
  await on(7, () => radio(/Lightly active/));
  await on(8, () => radio(/^Vegetarian/));
  await on(9, () => radio(/Stay where I am/));
  await on(10, () => radio(/^English/), () => act("/onboarding/complete", "POST", () => button("Make my plan").click()));
  await capture(onboarding[11], () => heading("Your first daily targets").waitFor());
  await button("Go to Home").click();

  // Capture logger states, then log only into this fresh account.
  await capture(scan, async () => {
    await go("/"); await role("link", "Log food").click();
    await page.locator("#logger-tab-scan").click();
    await page.locator("#logger-tab-scan[aria-selected=true]").waitFor();
  });
  await capture(detail, async () => {
    await searchRoti(); await button(/^Roti/).click();
    await text(/Impact on targets/i).waitFor();
    const favorite = role("button", "Add to favorites");
    if (await favorite.count()) {
      await favorite.click();
      await button("Remove from favorites").waitFor();
    }
  });
  await capture(search, async () => {
    await searchRoti();
    const picks = page.getByRole("button", { name: /^Select / });
    await picks.nth(0).click(); await picks.nth(1).click();
    await button(/^Log Foods/).waitFor();
  });
  await seed("Two selected foods logged", () => act("/meals", "POST", () => button(/^Log Foods/).click()));
  await capture(quick, async () => {
    await go("/foods?tab=quick");
    await label("Name (optional)").fill("Yogurt and fruit snack");
    await label(/Protein/).fill("8");
    await label(/Carbs/).fill("24");
    await label(/Fat/).fill("6");
    await text(/Estimated calories from macros/).waitFor();
  });
  await capture(library, async () => {
    await go("/foods?tab=library"); await button("What fits my day?").click();
    await label(/Calories to use/).fill("250");
    await role("radio", "Fits my calories").waitFor();
  });
  await capture(describe, async () => {
    await go("/foods?tab=describe");
    await role("textbox", /Log by typing/).fill("2 roti and dal");
    await button("Find foods").click();
    await button(/^Log \d+ item/).waitFor();
  });
  await seed("Described meal logged", () => act("/meals", "POST", () => button(/^Log \d+ item/).click()));

  await capture(select, async () => { await go("/today"); await selectMeal(); });
  await seed("Meal copied to today", async () => {
    const count = await page.locator(".diary-meal").count();
    await button("To today").click();
    await page.waitForFunction(count => document.querySelectorAll(".diary-meal").length > count, count);
  });
  await capture(builder, async () => {
    await go("/today"); await selectMeal(); await button("Save as recipe").click();
    await page.waitForURL("**/recipes/new");
    await button("Save recipe").waitFor();
  });
  await seed("Prefilled recipe saved", async () => {
    await role("textbox", /Name/i).or(page.locator('main input[type="text"]').first()).first().fill("Roti and dal lunch");
    await button("Save recipe").click();
    await page.waitForURL("**/recipes");
    await text("Roti and dal lunch").waitFor();
  });
  await capture(recipeList, async () => { await go("/recipes"); await heading("My recipes").waitFor(); });
  await capture(recipeLog, showRecipe);
  await go("/progress");
  await seed("Weigh-in saved", async () => {
    await button(/^Log weight|Add weight/).click();
    await page.getByRole("dialog").locator("input").fill("67.5");
    await act("/weight", "POST", () => page.getByRole("dialog").getByRole("button", { name: /^(Save|Add weight)$/ }).first().click());
  });
  await capture(progress, () => text("Current trend").waitFor());
  await go("/insights");
  await seed("Steps saved", async () => {
    await label("Steps today").fill("6240");
    await act("/planning/steps", "PUT", () => button("Save steps").click());
  });
  await seed("One glass of water logged", () => act("/planning/water", "POST", () => button("+1 glass").click()));
  await capture(beyond, showBeyond);
  await capture(plan, async () => {
    await go("/meal-plan");
    await button("Generate plan").click();
    await text(/Grocer|Shopping/i).waitFor({ timeout: 20000 });
  });

  await capture(home, async () => {
    await go("/");
    await heading("Habits").waitFor();
    await role("img", /kcal eaten/).waitFor();
    await page.locator(".habit-grid").first().waitFor();
  });
  await capture(weekly, showWeek);
  await capture(diary, async () => { await go("/today"); await page.locator(".diary-meal").first().waitFor(); });
  await capture(dayMenu, async () => { await dayMenuOpen(); await button("Show calendar").waitFor(); });
  await capture(calendar, async () => { await button("Show calendar").click(); await text("Marked dates have logged meals.").waitFor(); });
  await capture(more, async () => { await go("/more"); await role("link", /^Khel/).waitFor(); });
  await capture(me, async () => { await go("/profile"); await button("Download my data").waitFor(); });

  async function language(name, lang) {
    await go("/profile");
    await act("/me/settings", "PATCH", () => button(name).click());
    await go("/");
    await page.waitForFunction(lang => document.documentElement.lang.toLowerCase().startsWith(lang), lang);
    await page.locator(".habit-grid").first().waitFor();
  }
  await capture(hindi, () => language(/^(हिन्दी|हिंदी|Hindi)$/, "hi"));
  await capture(marathi, () => language(/^(मराठी|Marathi)$/, "mr"));
  await seed("English restored", () => language(/^(English|इंग्रजी|अंग्रेज़ी)$/, "en"));
  await capture(studio, async () => {
    await go("/profile?studio=1");
    await page.getByRole("dialog", { name: "Buddy Studio" }).getByRole("tab", { name: "Outfit" }).waitFor();
  });
  await capture(darkHome, async () => {
    await go("/profile"); await theme("dark"); await go("/"); await heading("Habits").waitFor();
  });
  const dark = () => page.waitForFunction(() => document.documentElement.dataset.theme === "dark");
  await capture(darkDiary, async () => { await go("/today"); await dark(); await page.locator(".diary-meal").first().waitFor(); });
  await capture(darkLogger, async () => { await searchRoti(); await dark(); });
  await capture(darkProgress, async () => { await go("/progress"); await dark(); await text("Current trend").waitFor(); });
}

const summary = "Poshan helps you log meals using familiar foods, see how your day adds up, and reuse recipes you eat often. It brings food logging, weight trends, habits, water, steps and meal planning into one app, with English, Hindi and Marathi interfaces.";
const start = [
  "Home shows your Thali, quests, habits and links to other features.",
  "Food Log opens your diary and the week strip.",
  "The centre plus opens Scan, Search, Quick add, Library and Describe.",
  "Progress shows weigh-ins and the weight trend.",
  "More opens account and other features, including Me, Khel and Parivaar.",
];
const limits = [
  "Strategy, the target-calculation tweaks and the separate website are outside this beta.",
  "Photo recognition needs a working AI provider with an AI key where required. This guide does not verify photo recognition.",
];
const tryIt = [
  "Open the beta app and choose Sign up.",
  "Enter your name and email, and create your own strong password.",
  "Read the terms and privacy information and confirm the agreements if you accept them.",
  "Complete onboarding, review the first targets and go to Home.",
];
const escape = value => String(value).replace(/[&<>"']/g, char =>
  ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
const list = (items, tag = "ul") => "<" + tag + ">" + items.map(item => "<li>" + escape(item) + "</li>").join("") + "</" + tag + ">";
const mdlist = (items, numbered = false) => items.map((text, index) => (numbered ? index + 1 + ". " : "- ") + text).join("\n");

async function renderGuide() {
  const revision = execFileSync("git", ["rev-parse", "--short", "main"], { cwd: source, encoding: "utf8" }).trim();
  const branch = execFileSync("git", ["branch", "--show-current"], { cwd: source, encoding: "utf8" }).trim();
  const version = JSON.parse(await readFile(join(root, "apps", "web", "package.json"), "utf8")).version;
  const subtitle = "Beta " + version + " · " + date + " · App: main " + revision + " · Guide branch: " + branch;
  const variants = [];
  const sections = await Promise.all(rows.map(async row => {
    let image = "";
    if (row.image) {
      const data = "data:image/png;base64," + (await readFile(join(screenshots, row.image))).toString("base64");
      const segments = [];
      const segmentsNeeded = Math.ceil(row.height / (row.width * 1040 / 390));
      const segmentHeight = Math.ceil(row.height / segmentsNeeded);
      for (let top = 0; top < row.height; top += segmentHeight) {
        const height = Math.min(segmentHeight, row.height - top);
        const y = height === row.height ? 0 : top / (row.height - height) * 100;
        segments.push('<div class="slice" role="img" aria-label="' + escape(row.title) +
          '" style="aspect-ratio:' + row.width + "/" + height + ";background-position:center " + y + '%"></div>');
      }
      image = '<img class="screen-image" alt="' + escape(row.title) + '" src="' + data + '">' +
        '<div class="print-image" style="--shot:url(' + data + ')">' + segments[0] + "</div>";
      for (let index = 1; index < segments.length; index++) {
        variants.push({
          id: row.id, index,
          html: '<section class="continuation" style="--shot:url(' + data + ')"><h2>' + escape(row.title) +
            ' <small>continued ' + (index + 1) + '</small></h2>' + segments[index] + '</section>',
        });
      }
    }
    const known = [row.limit, row.skip && "Unverified in this take. " + row.skip].filter(Boolean).join(" ");
    const copy = '<div class="copy"><h3>What this page is for</h3><p>' + escape(row.purpose) +
      '</p><h3>How to use it</h3>' + list(row.steps, "ol") + '<h3>What to look at</h3>' + list(row.look) +
      (known ? '<h3>Known limits</h3><p class="note">' + escape(known) + '</p>' : "") + '</div>';
    return { id: row.id, html: '<section class="screen"><div class="eyebrow">SCREEN ' + row.id.slice(0, 2) +
      '</div><h2>' + escape(row.title) + '</h2><div class="layout">' + copy + image + '</div></section>' };
  }));
  const body = sections.map(section => section.html + variants.filter(part => part.id === section.id)
    .sort((a, b) => a.index - b.index).map(part => part.html).join("")).join("");
  const html = '<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Poshan beta user guide</title><style>' + CSS +
    '</style><main><section class="cover"><div class="eyebrow">MANAGER REVIEW / BETA</div><h1>Poshan<br>User guide</h1><p class="subtitle">' +
    escape(subtitle) + '</p><h2>About Poshan</h2><p>' + escape(summary) + '</p><h2>Quick start</h2>' + list(start, "ol") +
    '</section>' + body + '<section class="closing"><h2>What is not in this beta</h2>' + list(limits) +
    '<h2>How to try it yourself</h2>' + list(tryIt, "ol") + '</section></main></html>';
  const md = [
    "# Poshan beta user guide", subtitle, "## About Poshan", summary, "## Quick start", mdlist(start, true),
    ...rows.map(row => [
      "## " + row.title,
      row.image && "![" + row.title + "](output/guide/screenshots/" + row.image + ")",
      "### What this page is for", row.purpose, "### How to use it", mdlist(row.steps, true),
      "### What to look at", mdlist(row.look),
      (row.limit || row.skip) && "### Known limits",
      row.limit, row.skip && "Unverified in this take. " + row.skip,
    ].filter(Boolean).join("\n\n")),
    "## What is not in this beta", mdlist(limits), "## How to try it yourself", mdlist(tryIt, true),
  ].join("\n\n") + "\n";
  await writeFile(join(source, "USER_GUIDE.md"), md);
  await writeFile(join(guide, "USER_GUIDE.html"), html);
  const print = await browser.newPage();
  await print.setContent(html, { waitUntil: "load" });
  await print.pdf({ path: join(guide, "USER_GUIDE.pdf"), format: "A4", printBackground: true,
    displayHeaderFooter: true, headerTemplate: "<span></span>",
    footerTemplate: '<div style="font:9px system-ui;color:#5f5148;width:100%;text-align:center">POSHAN BETA &nbsp;·&nbsp; <span class="pageNumber"></span> / <span class="totalPages"></span></div>',
    margin: { top: "12mm", bottom: "14mm", left: "13mm", right: "13mm" },
  });
  await print.close();
}

const CSS = [
  ":root{font:16px/1.5 system-ui,sans-serif;color:#26241e;background:#f5f1e8}*{box-sizing:border-box}body{margin:0}main{max-width:960px;margin:auto;padding:28px}",
  "section{background:white;margin:0 0 20px;padding:24px;border-radius:14px}h1,h2,h3,p,li{overflow-wrap:anywhere}h1{font-size:58px;line-height:.98;margin:48px 0 16px}h2{color:#263b30;line-height:1.12;margin:8px 0 18px}h3{margin:14px 0 3px;font-size:1rem}p,ol,ul{margin-top:3px}li{margin-bottom:5px}small,.subtitle,.eyebrow{color:#65482e}.eyebrow{font-weight:800;letter-spacing:.12em;font-size:.75rem}.note{padding:9px;background:#f7f0e7;border-left:3px solid #ba8251}",
  ".layout{display:grid;grid-template-columns:minmax(0,1fr) minmax(220px,390px);gap:22px;align-items:start}.screen-image{display:block;width:100%;border:1px solid #dcd4c5;border-radius:8px}.print-image,.continuation{display:none}",
  "@media(max-width:620px){.layout{display:block}.screen-image{max-width:390px}main{padding:12px}section{padding:16px}}",
  "@media print{:root{background:white;font-size:13px}main{max-width:none;padding:0}section{margin:0;padding:0;break-before:page}.cover{break-before:auto;padding-top:26mm}.cover h1{font-size:63px}.screen-image{display:none}.layout{display:grid;grid-template-columns:minmax(0,1fr) 84mm;gap:10mm}.print-image,.continuation{display:block}.slice{width:84mm;background-image:var(--shot);background-size:100% auto;background-repeat:no-repeat;border:1px solid #ded7cc;print-color-adjust:exact}.continuation .slice{margin:5mm auto}.continuation small{font-size:11px}.screen,.continuation{break-inside:avoid}}",
].join("\n");

try {
  await runCapture();
} catch (error) {
  console.error("Capture halted: " + (browser ? "sign-up or onboarding could not be confirmed." : error.message));
  if (!browser) process.exit(1);
  for (const row of rows) if (!row.image && !row.skip) row.skip = "Account setup did not complete; this screen was not reached.";
  process.exitCode = 1;
}
try {
  if (context) await context.close();
  await renderGuide();
  await writeFile(join(guide, "capture-report.json"), JSON.stringify({
    captured, skipped: rows.filter(row => row.skip).map(({ id, skip }) => ({ id, skip })), seedNotes,
  }, null, 2));
  console.log(JSON.stringify({ captured: captured.length, skipped: rows.length - captured.length, seedNotes }));
} finally {
  await browser?.close();
}
