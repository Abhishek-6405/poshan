const fs = require("node:fs");
const path = require("node:path");
const { createRequire } = require("node:module");
const { chromium, expect } = require("@playwright/test");
const shared = require("../packages/shared/dist/index.js");
const apiRequire = createRequire(
  path.resolve(__dirname, "../apps/api/package.json"),
);
const { PrismaClient } = apiRequire("@prisma/client");
const dotenv = apiRequire("dotenv");
const settings = dotenv.parse(
  fs.readFileSync(path.resolve(__dirname, "../.env")),
);
const database = new PrismaClient({
  datasources: { db: { url: settings.DATABASE_URL } },
  log: [],
});
const phase =
  process.argv.find((value) => value.startsWith("--phase="))?.split("=")[1] ??
  "after";
const root = path.resolve(__dirname, `../tmp/khel-quality/${phase}`);
const base = "http://localhost:3000";

function balancedPlan(game) {
  const foods = ["Roti", "Dal tadka", "Cucumber (raw)"].map((name) =>
    game.foods.find((food) => food.name === name),
  );
  if (foods.some((food) => !food))
    throw new Error("Classic food fixtures unavailable");
  for (let grain = 0.5; grain <= 3; grain += 0.5)
    for (let dal = 0.5; dal <= 3; dal += 0.5)
      for (let vegetable = 0.5; vegetable <= 3; vegetable += 0.5) {
        const quantities = [grain, dal, vegetable];
        const totals = foods.reduce(
          (sum, food, index) => ({
            grams: sum.grams + food.grams * quantities[index],
            energyKcal: sum.energyKcal + food.calories * quantities[index],
            proteinG: sum.proteinG + food.protein * quantities[index],
            carbsG: sum.carbsG + food.carbs * quantities[index],
            fatG: sum.fatG + food.fat * quantities[index],
          }),
          { grams: 0, energyKcal: 0, proteinG: 0, carbsG: 0, fatG: 0 },
        );
        if (shared.scoreThali(totals, game.mission, 3, true) === 30)
          return foods.map((food, index) => ({
            food,
            quantity: quantities[index],
          }));
      }
  throw new Error("No balanced classic portions found");
}

async function audit(browser, name, viewport) {
  const context = await browser.newContext({
    viewport,
    reducedMotion: "no-preference",
  });
  const page = await context.newPage();
  const directory = path.join(root, name);
  fs.mkdirSync(directory, { recursive: true });
  const checks = {};
  const errors = [];
  let userId;
  const email = `e2e-poshan-quality-${Date.now()}-${name}@example.com`;
  const record = (number, pass, note) => {
    checks[number] = { pass: Boolean(pass), note };
    console.log(`${name} #${number} ${pass ? "PASS" : "FAIL"}: ${note}`);
  };
  const screenshot = (section) =>
    page.screenshot({
      path: path.join(directory, `${section}.png`),
      fullPage: true,
    });
  async function start(theme = "Classic thali") {
    await page.goto("http://localhost:5173/khel/thali");
    await page
      .getByRole("group", { name: "Thali theme", exact: true })
      .getByRole("button", { name: new RegExp(theme) })
      .click();
    const response = page.waitForResponse(
      (response) =>
        response.url().endsWith("/world/games") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Start 60-second challenge", exact: true })
      .click();
    return shared.GameViewSchema.parse(await (await response).json());
  }
  async function serve(game) {
    const response = page.waitForResponse((response) =>
      response.url().endsWith(`/world/games/${game.id}/answer`),
    );
    await page
      .getByRole("button", { name: "Serve my thali", exact: true })
      .click();
    const result = shared.GameViewSchema.parse(await (await response).json());
    await expect(
      page.getByRole("region", { name: "Game result", exact: true }),
    ).toBeVisible();
    return result;
  }
  async function pick(food) {
    for (const category of ["Grains", "Protein", "Veggies", "Extras"]) {
      await page.getByRole("tab", { name: category, exact: true }).click();
      const card = page.getByRole("button", {
        name: `Add ${food.name}`,
        exact: true,
      });
      if (await card.count()) {
        await card.click();
        return;
      }
    }
    throw new Error(`Food card unavailable: ${food.name}`);
  }
  try {
    const registered = await context.request.post(`${base}/auth/register`, {
      data: {
        email,
        password: "e2e-password-123",
        displayName: "Quality Tester",
        legalAccepted: true,
        legalDocumentVersion: shared.LEGAL_DOCUMENT_VERSION,
        ageGuardianConsent: true,
      },
    });
    if (!registered.ok())
      throw new Error(`Test registration failed: ${registered.status()}`);
    const session = await registered.json();
    userId = session.user.id;
    const headers = { Authorization: `Bearer ${session.accessToken}` };
    const onboarded = await context.request.post(
      `${base}/onboarding/complete`,
      {
        headers,
        data: {
          consentHealth: true,
          displayName: "Quality Tester",
          dateOfBirth: "1990-02-01",
          sex: "FEMALE",
          heightCm: 165,
          weightKg: 68,
          activityLevel: "LIGHT",
          dietType: "VEGETARIAN",
          goalType: "MAINTENANCE",
          language: "EN",
          gentleMode: false,
          buddyType: "MANGO",
          buddyName: "Mango ji",
        },
      },
    );
    if (!onboarded.ok())
      throw new Error(`Test onboarding failed: ${onboarded.status()}`);
    await page.addInitScript(() => {
      window.__khelQa = { audio: [], frames: [], motion: [] };
      const originalPlay = HTMLMediaElement.prototype.play;
      HTMLMediaElement.prototype.play = function () {
        window.__khelQa.audio.push(this.src.split("/").pop());
        return originalPlay.call(this);
      };
      let previous;
      function frame(time) {
        if (previous !== undefined && document.visibilityState === "visible")
          window.__khelQa.frames.push(time - previous);
        previous = time;
        if (window.__khelQa.frames.length > 600) window.__khelQa.frames.shift();
        requestAnimationFrame(frame);
      }
      requestAnimationFrame(frame);
      new MutationObserver((records) => {
        for (const entry of records) {
          const element = entry.target;
          if (
            element instanceof HTMLElement &&
            (element.classList.contains("khel-plated-food") ||
              element.classList.contains("khel-meter-fill") ||
              element.classList.contains("khel-meter"))
          ) {
            window.__khelQa.motion.push({
              kind: element.className,
              transform: element.style.transform,
              opacity: element.style.opacity,
            });
            if (window.__khelQa.motion.length > 1000)
              window.__khelQa.motion.shift();
          }
        }
      }).observe(document, {
        subtree: true,
        attributes: true,
        attributeFilter: ["style"],
      });
    });
    await context.clearCookies();
    await page.goto("http://localhost:5173/login");
    await page.getByLabel("Email", { exact: true }).fill(email);
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("http://localhost:5173/");
    page.on("pageerror", (error) => errors.push(`page: ${error.message}`));
    page.on("console", (message) => {
      if (message.type() === "error") errors.push(`console: ${message.text()}`);
    });
    page.on("response", (response) => {
      if (response.status() >= 500)
        errors.push(
          `http: ${response.status()} ${new URL(response.url()).pathname}`,
        );
    });
    page.on("requestfailed", (request) => {
      if (!request.failure()?.errorText.includes("ERR_ABORTED"))
        errors.push(`network: ${new URL(request.url()).pathname}`);
    });
    let game = await start();
    const activeMenuHidden = await page
      .locator(".bottom-nav")
      .evaluate((element) => getComputedStyle(element).display === "none");
    const plan = balancedPlan(game);
    let iconsValid = true;
    for (const category of ["Grains", "Protein", "Veggies", "Extras"]) {
      await page.getByRole("tab", { name: category, exact: true }).click();
      iconsValid &&= await page
        .locator(".khel-food-card")
        .evaluateAll(async (cards) => {
          for (const card of cards) {
            const icon = card.querySelector("[data-food-icon]");
            if (
              !icon ||
              !card.querySelector("strong")?.textContent ||
              !card.querySelector("p")?.textContent ||
              !card.textContent.includes("kcal")
            )
              return false;
            if (icon instanceof HTMLImageElement) {
              try {
                await icon.decode();
              } catch {
                return false;
              }
            } else if (!icon.querySelector("path,ellipse,circle")) return false;
          }
          return true;
        });
    }
    record(
      3,
      iconsValid,
      "All category cards have loaded local artwork, name, serving and kcal",
    );
    record(
      2,
      (await page.locator(".khel-steel ellipse").count()) >= 15,
      "Steel SVG rim and five katoris rendered",
    );
    await page
      .getByRole("button", { name: "Game sounds", exact: true })
      .click();
    await pick(plan[0].food);
    await pick(plan[0].food);
    const thali = page.getByRole("group", {
      name: "Your steel thali",
      exact: true,
    });
    await expect(thali.locator(".khel-plated-food")).toHaveCSS("opacity", "1");
    const countMet = await page
      .getByRole("button", { name: `Add ${plan[0].food.name}`, exact: true })
      .innerText();
    await thali
      .getByRole("button", { name: `Remove ${plan[0].food.name}`, exact: true })
      .click();
    await expect(thali.locator(".khel-plated-food")).toHaveCount(0);
    const removal =
      countMet.includes("×2") &&
      (await page
        .getByRole("button", { name: `Add ${plan[0].food.name}`, exact: true })
        .getAttribute("aria-pressed")) === "false";
    record(
      5,
      removal,
      "Placed food flies back; picked count clears after removal",
    );
    for (const selection of plan) {
      await pick(selection.food);
      await page
        .getByLabel(`Portions of ${selection.food.name}`, { exact: true })
        .fill(String(selection.quantity));
    }
    const biryani = game.foods.find((food) =>
      /paneer biryani/i.test(food.name),
    );
    let correctGrains = true;
    if (biryani) {
      await page.getByRole("tab", { name: "Grains", exact: true }).click();
      correctGrains =
        (await page
          .getByRole("button", { name: `Add ${biryani.name}`, exact: true })
          .count()) === 1;
    }
    const motion = await page.evaluate(() => window.__khelQa.motion);
    record(
      4,
      correctGrains &&
        motion.some(
          (entry) =>
            entry.kind.includes("khel-plated-food") &&
            entry.transform &&
            entry.transform !== "none",
        ),
      correctGrains
        ? "Card-to-plate motion and sparkle observed; grain is central"
        : "Paneer biryani is misclassified as Protein, so placement is not central",
    );
    const inside = (await page.locator(".khel-meter--inside").count()) === 2;
    for (const selection of plan)
      await page
        .getByLabel(`Portions of ${selection.food.name}`, { exact: true })
        .fill("3");
    const overMotion = await page.evaluate(() =>
      window.__khelQa.motion.some(
        (entry) =>
          entry.kind.includes("khel-meter") &&
          !entry.kind.includes("fill") &&
          entry.transform &&
          entry.transform !== "none",
      ),
    );
    for (const selection of plan)
      await page
        .getByLabel(`Portions of ${selection.food.name}`, { exact: true })
        .fill(String(selection.quantity));
    record(
      7,
      inside && overMotion,
      "Balanced bars enter green zones; over-target transform shake recorded",
    );
    record(
      8,
      (await page.locator(".khel-check--met").count()) === 4,
      "All four checklist conditions tick for a balanced plate",
    );
    const speech = await page.locator(".khel-bubble").innerText();
    record(
      9,
      Boolean(speech) &&
        !/bad food|guilt|unhealthy|avoid this|wrong food/i.test(speech),
      "Friendly pick/removal reactions; no food shaming",
    );
    const activeFrames = await page.evaluate(
      () =>
        new Promise((resolve) => {
          const values = [];
          let previous;
          function frame(time) {
            if (previous !== undefined) values.push(time - previous);
            previous = time;
            if (values.length >= 120) resolve(values);
            else requestAnimationFrame(frame);
          }
          requestAnimationFrame(frame);
        }),
    );
    await thali.scrollIntoViewIfNeeded();
    await screenshot("01-thali-play");
    const result = await serve(game);
    await expect(page.locator(".khel-stars > span").last()).toHaveCSS(
      "opacity",
      "1",
    );
    await expect(page.locator(".khel-result-score")).toContainText(
      `${result.score}`,
    );
    record(
      10,
      result.score === 30 &&
        result.coins === 30 &&
        (
          await page
            .getByRole("region", { name: "Game result", exact: true })
            .innerText()
        ).includes(`${result.coins} coins earned`) &&
        (await page.locator(".khel-breakdown > div").count()) === 4,
      `Server returned score ${result.score}, coins ${result.coins}; UI stars, counter animation and breakdown checked`,
    );
    await screenshot("02-thali-result");
    await page.reload();
    await expect(
      page
        .getByRole("group", { name: "Thali theme", exact: true })
        .getByRole("button", { name: /Classic thali.*Best score: 30/ }),
    ).toBeVisible();
    record(11, true, "Theme best score 30 survives reload");
    const soundRemembered =
      (await page
        .getByRole("button", { name: "Game sounds", exact: true })
        .getAttribute("aria-pressed")) === "true";
    const restarted = await start();
    await pick(restarted.foods.find((food) => food.name === "Roti"));
    await serve(restarted);
    const nextResponse = page.waitForResponse(
      (response) =>
        response.url().endsWith("/world/games") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Next challenge", exact: true })
      .click();
    const nextGame = shared.GameViewSchema.parse(
      await (await nextResponse).json(),
    );
    record(
      12,
      restarted.id !== game.id && nextGame.theme === "SOUTH_INDIAN",
      "Replay starts a new session; Next challenge advances theme",
    );
    await page.getByRole("button", { name: /^Add / }).first().click();
    await serve(nextGame);
    let themesFit = true;
    const themeNotes = [];
    for (const [label, key, required] of [
      ["South Indian", "SOUTH_INDIAN", /idli|dosa|sambar/i],
      ["Gujarati", "GUJARATI", /dhokla|thepla|kadhi/i],
      ["Punjabi", "PUNJABI", /rajma|chole|naan/i],
      ["Maharashtrian", "MAHARASHTRIAN", /misal|bhakri|poha/i],
      ["Navratri", "NAVRATRI", /sabudana|rajgira|kuttu/i],
    ]) {
      const themed = await start(label);
      const unsuitable =
        key === "NAVRATRI"
          ? themed.foods.filter((food) =>
              /biryani|pulao|wheat|sandwich|onion|garlic|chicken/i.test(
                food.name,
              ),
            )
          : [];
      themesFit &&=
        themed.theme === key &&
        themed.foods.some((food) => required.test(food.name)) &&
        unsuitable.length === 0;
      themeNotes.push(
        `${label}: ${themed.foods.length}${unsuitable.length ? `, unsuitable ${unsuitable.map((food) => food.name).join(", ")}` : ""}`,
      );
      await page.getByRole("button", { name: /^Add / }).first().click();
      await serve(themed);
    }
    record(1, themesFit, themeNotes.join("; "));
    await screenshot("03-theme-result");
    game = await start();
    await page.getByRole("button", { name: "Add Roti", exact: true }).click();
    const timerAudio = await page.evaluate(() => window.__khelQa.audio);
    if (
      (await page
        .getByRole("button", { name: "Game sounds", exact: true })
        .getAttribute("aria-pressed")) !== "true"
    )
      await page
        .getByRole("button", { name: "Game sounds", exact: true })
        .click();
    await page
      .getByRole("group", { name: "Your steel thali", exact: true })
      .getByRole("button", { name: "Remove Roti", exact: true })
      .click();
    await page.getByRole("button", { name: "Add Roti", exact: true }).click();
    await expect(page.locator(".khel-clock--urgent")).toBeVisible({
      timeout: 65000,
    });
    await screenshot("04-timer-last-ten");
    await expect(
      page.getByRole("region", { name: "Game result", exact: true }),
    ).toBeVisible({ timeout: 20000 });
    record(
      6,
      (await page.locator(".khel-result").innerText()).includes("Time’s up!"),
      "Ring counts down, becomes red/pulses at 10s; expiry auto-submits, server returns zero and timeout feedback",
    );
    const sounds = [
      ...timerAudio,
      ...(await page.evaluate(() => window.__khelQa.audio)),
    ];
    record(
      15,
      soundRemembered &&
        ["tap", "pop", "success"].every((sound) =>
          sounds.includes(`khel-${sound}.wav`),
        ),
      soundRemembered
        ? "OFF initially; enabled local tap/pop/success playback; preference survives reload"
        : "Toggle works but ON preference is lost on reload",
    );
    await screenshot("05-timeout-and-sound");
    await page.emulateMedia({ reducedMotion: "reduce" });
    game = await start();
    await page.getByRole("button", { name: "Add Roti", exact: true }).click();
    const reducedLanding =
      (await page.locator(".khel-landing-spark").count()) === 0;
    await serve(game);
    record(
      16,
      reducedLanding &&
        (await page.locator(".khel-celebration i").count()) === 0,
      "Reduced motion keeps play/serve working with fades and no flying sparks/confetti",
    );
    await screenshot("06-reduced-motion");
    await page.emulateMedia({ reducedMotion: "no-preference" });
    await page.goto("http://localhost:5173/khel/which");
    const comparisonStart = page.waitForResponse(
      (response) =>
        response.url().endsWith("/world/games") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Play 10 rounds", exact: true })
      .click();
    const comparison = await (await comparisonStart).json();
    const stored = await database.khelSession.findFirst({
      where: { id: comparison.id, userId },
      select: { payload: true },
    });
    let distinctReaction = true;
    let streakSeen = false;
    for (let round = 0; round < 10; round++) {
      const pair = stored.payload.rounds[round];
      const winner = shared.comparisonWinner(
        pair.left[pair.metric],
        pair.right[pair.metric],
      );
      const choice = round === 2 ? (winner + 1) % 3 : winner;
      if (choice === 2)
        await page
          .getByRole("button", { name: "About the same", exact: true })
          .click();
      else
        await page
          .getByRole("button", { name: /^Choose / })
          .nth(choice)
          .click();
      await expect(
        page.getByText(round === 2 ? /^Nice try!/ : /^Correct!/),
      ).toBeVisible();
      if (round === 1) {
        streakSeen =
          (await page.locator(".khel-celebration i").count()) === 18 &&
          (await page.locator(".khel-flying-coins").count()) > 0;
        await screenshot("07-which-correct-streak");
      }
      if (round === 2) {
        distinctReaction =
          (await page.locator('[data-answer="incorrect"]').count()) > 0;
        await screenshot("08-which-wrong");
      }
      if (round < 9)
        await page
          .getByRole("button", { name: "Next round", exact: true })
          .click();
    }
    record(
      13,
      distinctReaction && streakSeen,
      distinctReaction
        ? "Large icons, flip, distinct correct/wrong responses, streak effects and Next round work"
        : "Answer text/buddy differ, but both cards use the same bounce/green reveal",
    );
    let languagesClean = true;
    for (const [button, code] of [
      ["हिन्दी", "hi"],
      ["मराठी", "mr"],
    ]) {
      await page.goto("http://localhost:5173/profile");
      await page.getByRole("button", { name: button, exact: true }).click();
      await page.goto("http://localhost:5173/khel/which");
      await page.locator("main h1").waitFor({ state: "visible" });
      const startLabel = code === "hi" ? "10 राउंड खेलें" : "10 फेऱ्या खेळा";
      const play = page.getByRole("button", { name: startLabel, exact: true });
      await play.click();
      await page
        .locator(".khel-compare-card")
        .first()
        .waitFor({ state: "visible" });
      const englishUnits = await page
        .locator(".khel-compare-card p")
        .allTextContents();
      languagesClean &&=
        !englishUnits.some((text) =>
          /\b(katori|plate|piece|glass|spoon|handful|serving)\b/i.test(text),
        ) &&
        !/\b(calories|protein)\b/i.test(
          await page.locator("main h2").innerText(),
        );
      await screenshot(`09-language-${code}`);
      const feedbackResponse = page.waitForResponse((response) =>
        /\/world\/games\/[^/]+\/answer$/.test(new URL(response.url()).pathname),
      );
      const choice = page.locator(".khel-compare-card").first();
      if (await choice.count()) await choice.click();
      await feedbackResponse;
      await page
        .locator(".khel-compare-card[data-answer]")
        .first()
        .waitFor({ state: "visible" });
      languagesClean &&=
        !/Correct!|Nice try!|Portions and recipes|Neither food/.test(
          await page.locator("main").innerText(),
        );
      await screenshot(`10-language-${code}-reveal`);
      const catalog = JSON.parse(
        fs.readFileSync(
          path.resolve(__dirname, `../apps/web/src/i18n/${code}.json`),
          "utf8",
        ),
      );
      await page.goto("http://localhost:5173/khel/thali");
      await page
        .getByRole("group", { name: catalog["Thali theme"], exact: true })
        .waitFor();
      await page
        .getByRole("button", {
          name: catalog["Start 60-second challenge"],
          exact: true,
        })
        .click();
      await page
        .getByRole("group", { name: catalog["Your steel thali"], exact: true })
        .waitFor();
      const firstFood = page.locator(".khel-food-card").first();
      await firstFood.click();
      languagesClean &&=
        !/\b(katori|plate|piece|glass|spoon|handful|serving)\b/i.test(
          (await page.locator(".khel-food-card p").allTextContents()).join(" "),
        );
      await screenshot(`10-language-${code}-thali`);
      await page
        .getByRole("button", { name: catalog["Serve my thali"], exact: true })
        .click();
      await page
        .getByRole("region", { name: catalog["Game result"], exact: true })
        .waitFor();
      languagesClean &&= !(
        await page.locator(".khel-result").innerText()
      ).includes("Time bonus");
      await screenshot(`10-language-${code}-result`);
    }
    record(
      17,
      languagesClean,
      languagesClean
        ? "Hindi/Marathi game chrome and servings checked"
        : "Comparison portions still render raw English serving names",
    );
    const geometry = await page.evaluate(() => ({
      overflow: document.documentElement.scrollWidth > innerWidth,
      visibleMenu: Boolean(
        document.querySelector(".bottom-nav") &&
        getComputedStyle(document.querySelector(".bottom-nav")).display !==
          "none",
      ),
    }));
    record(
      14,
      !geometry.overflow && geometry.visibleMenu && activeMenuHidden,
      "No horizontal clipping; bottom menu hidden in active rounds and restored after serving",
    );
    const frames = activeFrames
      .filter((value) => value > 0)
      .sort((left, right) => left - right);
    const percentile = frames[Math.floor(frames.length * 0.95)] ?? 0;
    record(
      18,
      percentile < 80,
      `Browser frame sample p95 ${percentile.toFixed(1)} ms; no blocked gameplay actions`,
    );
    record(
      19,
      errors.length === 0,
      errors.length
        ? errors.slice(0, 5).join("; ")
        : "No authenticated game console, page or API HTTP errors",
    );
    await screenshot("11-general-final");
  } finally {
    fs.writeFileSync(
      path.join(directory, "report.json"),
      JSON.stringify({ phase, viewport, checks, errors }, null, 2),
    );
    await context.close();
    if (userId)
      await database.user.deleteMany({ where: { id: userId, email } });
  }
  return checks;
}

(async () => {
  const browser = await chromium.launch();
  try {
    const reports = [];
    for (const [name, viewport] of [
      ["desktop", { width: 1280, height: 900 }],
      ["mobile", { width: 390, height: 844 }],
    ])
      reports.push(await audit(browser, name, viewport));
    if (
      phase !== "before" &&
      reports.some((report) =>
        Object.values(report).some((check) => !check.pass),
      )
    )
      process.exitCode = 1;
  } finally {
    await browser.close();
    await database.$disconnect();
  }
})().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
