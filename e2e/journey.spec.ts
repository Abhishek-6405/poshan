import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";
import {
  GameViewSchema,
  WorldStateSchema,
  comparisonWinner,
  localDateOf,
  puzzleOrdinal,
  FoodDetailResponseSchema,
  FoodSearchResponseSchema,
  type FoodDataStatus,
} from "@poshan/shared";
import {
  expireThaliForTest,
  finishAdventureForTest,
  getWhichRound,
} from "../apps/api/test/e2e-world-controls";

async function next(page: Page) {
  await page.getByRole("button", { name: "Next" }).click();
}

test("food status badges and Profile food-data credits", async ({
  page,
  request,
}, testInfo) => {
  const email = uniqueEmail();
  const registered = await request.post("http://localhost:3000/auth/register", {
    data: {
      email,
      password: "e2e-password-123",
      displayName: "Data Tester",
      ...REQUIRED_SIGNUP_CONSENT,
    },
  });
  expect(registered.ok()).toBe(true);
  const session = (await registered.json()) as { accessToken: string };
  const onboarded = await request.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      data: {
        consentHealth: true,
        displayName: "Data Tester",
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
  expect(onboarded.ok()).toBe(true);
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  let rotiSearchCount = 0;
  await page.route("**/foods/**", async (route) => {
    const pathname = new URL(route.request().url()).pathname;
    if (pathname === "/foods/search") {
      const response = await route.fetch();
      const data = FoodSearchResponseSchema.parse(await response.json());
      const query = new URL(route.request().url()).searchParams.get("q") ?? "";
      const status: FoodDataStatus =
        query === "chapati" || query === "phulka"
          ? "SOURCED"
          : query === "roti" && rotiSearchCount++ > 0
            ? "EXPERT_VERIFIED"
            : "ESTIMATED";
      await route.fulfill({
        response,
        json: {
          ...data,
          items: data.items.map((food) => ({
            ...food,
            dataStatus: status,
            sourceName: "INDB",
            isVerified: true,
          })),
        },
      });
      return;
    }
    if (!/^\/foods\/[0-9a-f-]{36}$/.test(pathname)) {
      await route.continue();
      return;
    }
    const response = await route.fetch();
    const detail = FoodDetailResponseSchema.parse(await response.json());
    await route.fulfill({
      response,
      json: {
        food: {
          ...detail.food,
          dataStatus: "SOURCED",
          sourceName: "INDB",
          isVerified: true,
        },
      },
    });
  });
  await page.goto("/foods");
  const search = page.getByPlaceholder(/Try roti/);
  await search.fill("roti");
  await expect(
    page.getByText("Estimate", { exact: true }).first(),
  ).toBeVisible();
  await search.fill("chapati");
  await expect(
    page.getByText("Source: INDB", { exact: true }).first(),
  ).toBeVisible();
  await search.fill("roti");
  await expect(
    page.getByText("Verified", { exact: true }).first(),
  ).toBeVisible();
  await search.fill("phulka");
  await expect(
    page.getByText("Source: INDB", { exact: true }).first(),
  ).toBeVisible();
  await page.getByRole("button", { name: /^Roti/ }).first().click();
  await expect(
    page.getByRole("dialog").getByText("Source: INDB", { exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("sourced-food-detail.png"),
    fullPage: true,
  });
  await page
    .getByRole("dialog")
    .getByRole("button", { name: "Back", exact: true })
    .click();
  await page.goto("/profile");
  await page.getByRole("link", { name: "About our food data" }).click();
  await expect(
    page.getByRole("heading", { name: "About our food data" }),
  ).toBeVisible();
  await expect(page.locator("main")).toContainText(
    "Indian Nutrient Databank (INDB)",
  );
  await expect(page.locator("main")).toContainText("IFCT 2017");
  await expect(page.locator("main")).toContainText("do not supply B12");
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("about-food-data.png"),
    fullPage: true,
  });
});

test("signup, Parivaar privacy, Food Story, logging and profile preferences", async ({
  page,
  browser,
  request: apiRequest,
}, testInfo) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  async function screenshot(name: string) {
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`${name}.png`),
      fullPage: true,
      animations: "disabled",
    });
  }
  // --- Signup ---
  const testEmail = uniqueEmail();
  await page.goto("/signup");
  await page.getByLabel("Name").fill("E2E Tester");
  await page.getByLabel("Email").fill(testEmail);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("checkbox").nth(0).check();
  await page.getByRole("checkbox").nth(1).check();
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/onboarding$/);

  // --- Buddy is first and stays selected when going Back ---
  await expect(
    page.getByRole("heading", { name: "Pick your food buddy" }),
  ).toBeVisible();
  await expect(
    page.getByRole("radiogroup", { name: "Food buddy" }).getByRole("radio"),
  ).toHaveCount(8);
  await expect(page.getByLabel("Your name")).toHaveCount(0);
  await page.getByRole("radio", { name: /Kela/ }).click();
  await page.getByLabel("Give your buddy a name").fill("Kela dost");
  await screenshot("buddy-picker");
  await page.getByRole("button", { name: "Meet Kela dost" }).click();
  await expect(page.getByText(/Hi, I'm Kela dost!/)).toBeVisible();
  await expect(
    page.getByRole("img", { name: "Kela dost, happy" }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Mango ji");
  await screenshot("buddy-introduction");
  await page.getByRole("button", { name: /Back/ }).click();
  await expect(page.getByRole("radio", { name: /Kela/ })).toHaveAttribute(
    "aria-checked",
    "true",
  );
  await expect(page.getByLabel("Give your buddy a name")).toHaveValue(
    "Kela dost",
  );
  await page.getByRole("button", { name: "Meet Kela dost" }).click();

  // --- Name, then consent before asking for health details ---
  await expect(page.getByLabel("Your name")).toHaveValue("E2E Tester");
  await next(page);
  await expect(
    page.getByRole("heading", { name: "Your health data, in simple words" }),
  ).toBeVisible();
  await expect(page.getByLabel("Date of birth")).toHaveCount(0);
  await expect(
    page.getByRole("img", { name: "Kela dost, happy" }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText("Mango ji");
  await page.getByRole("checkbox").check();
  await next(page);
  await expect(
    page.getByRole("img", { name: "Kela dost, happy" }),
  ).toBeVisible();
  await page.getByLabel("Date of birth").fill("1995-04-12");
  await next(page);
  await page.getByRole("radio", { name: /^Female/ }).click();
  await next(page);
  await page.getByLabel("Height (cm)").fill("162");
  await next(page);
  await page.getByLabel("Weight (kg)").fill("68");
  await next(page);
  await page.getByRole("radio", { name: /Lightly active/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /^Vegetarian/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /Stay where I am/ }).click();
  await next(page);
  await page.getByRole("radio", { name: /^English/ }).click();
  await expect(
    page.getByRole("img", { name: "Kela dost, happy" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Make my plan" }).click();
  await expect(page.getByText(/Your plan is ready/)).toBeVisible();
  await page.getByRole("button", { name: "Go to Home" }).click();
  await expect(
    page.getByRole("heading", { name: "Namaste, E2E" }),
  ).toBeVisible();
  await expect(page.getByRole("img", { name: /kcal eaten/ })).toBeVisible();
  await expect(page.locator("main")).toContainText("Kela dost");
  await expect(page.getByRole("img", { name: /Kela dost,/ })).toBeVisible();
  await screenshot("home");
  await screenshot("home-navigation");
  await page.getByRole("link", { name: "Your streak" }).click();
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByText("day streak", { exact: true })).toBeVisible();
  await expect(page.getByText(/^Lv \d+$/)).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: "Visit Kela dost's home" }).click();
  await expect(page).toHaveURL(/\/buddy$/);
  await expect(
    page.getByRole("heading", { name: "Kela dost's home" }),
  ).toBeVisible();
  await page.getByRole("link", { name: "Home", exact: true }).click();

  // --- Search roti and add it to the log ---
  await page.getByRole("link", { name: "Search", exact: true }).click();
  await page.getByPlaceholder(/Try roti/).fill("roti");
  await page.getByRole("button", { name: /^Roti/ }).first().click();
  const sheet = page.getByRole("dialog");
  await expect(sheet.getByRole("heading", { name: "Roti" })).toBeVisible();
  await expect(
    sheet.getByRole("button", { name: "Add to log" }),
  ).toBeInViewport();
  const originalViewport = page.viewportSize()!;
  await page.setViewportSize({ width: originalViewport.width, height: 1100 });
  await screenshot("add-food");
  await page.setViewportSize(originalViewport);
  await sheet.getByRole("button", { name: "Add to log" }).click();
  await expect(page.getByRole("status")).toContainText("XP");

  // --- Today shows it ---
  await page.goto("/today");
  await expect(page.getByText("Roti", { exact: true }).first()).toBeVisible();

  // --- Text logging with a confirm step ---
  await page
    .getByRole("textbox", { name: /Log by typing/ })
    .fill("do roti aur ek katori dal");
  await page.getByRole("button", { name: "Find foods" }).click();
  await expect(page.getByText("Dal tadka", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Log 2 items" }).click();
  await expect(
    page.getByRole("button", { name: "Remove Dal tadka" }),
  ).toBeVisible();

  // --- Progress: add a weight ---
  await page.goto("/progress");
  await page.getByPlaceholder("kg").fill("67.5");
  await page.getByRole("button", { name: "Add weight" }).click();
  await expect(page.getByRole("status")).toContainText("Saved");
  await expect(page.getByText(/67\.5 kg/)).toBeVisible();

  // --- Home shows the dashboard with numbers ---
  await page.goto("/");
  await expect(page.getByRole("img", { name: /kcal eaten/ })).toBeVisible();
  await expect(page.locator("main")).toContainText("kcal");
  await expect(
    page.getByRole("heading", { name: "Daily quests" }),
  ).toBeVisible();
  await expect(
    page.getByText("Complete", { exact: true }).first(),
  ).toBeVisible();
  await screenshot("daily-quests");

  // --- Profile preferences persist without changing the buddy's progression ---
  await page.goto("/profile");
  await expect(page.locator("main")).toContainText("Buddy: Kela dost");
  await expect(page.getByRole("switch", { name: "Gentle mode" })).toHaveCount(
    0,
  );
  const levelBefore = await page.getByText(/^Lv \d+$/).innerText();
  await screenshot("profile");
  await page.getByRole("link", { name: "Visit Kela dost's home" }).click();
  await expect(page).toHaveURL(/\/buddy$/);
  await page.goto("/profile");
  await page.getByRole("button", { name: /Change my buddy/ }).click();
  await page.getByRole("radio", { name: /Jamun/ }).click();
  await page.getByRole("button", { name: "Meet Jamun ji" }).click();
  await expect(page.locator("main")).toContainText("Buddy: Jamun ji");
  await expect(page.getByText(levelBefore, { exact: true })).toBeVisible();
  await page.getByText("Edit my details", { exact: true }).click();
  await expect(
    page.getByRole("combobox", { name: "My usual katori size", exact: true }),
  ).toBeVisible();
  await page
    .getByLabel("My usual katori size", { exact: true })
    .selectOption("LARGE");
  await page.getByRole("button", { name: "Save details" }).click();
  await expect(page.getByText("Saved", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.locator("main")).toContainText("large, 200 g");
  await expect(page.locator("main")).toContainText("Buddy: Jamun ji");
  await page.goto("/foods");
  await page.getByPlaceholder(/Try roti/).fill("dal");
  await page.getByRole("button", { name: /^Dal tadka/ }).click();
  await expect(page.getByRole("dialog")).toContainText("about 200 g");
  await expect(page.getByRole("dialog")).toContainText("Jamun ji");
  const logged = page.waitForResponse(
    (res) => res.url().endsWith("/meals") && res.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Add to log" }).click();
  expect((await logged).ok()).toBe(true);
  // --- World uses server coins, caps and ownership, not browser guesses ---
  const worldLoaded = page.waitForResponse(
    (res) => res.url().endsWith("/world") && res.request().method() === "GET",
  );
  await page.goto("/");
  await page.getByRole("link", { name: "Khel", exact: true }).click();
  const worldResponse = await worldLoaded;
  const headers = {
    Authorization: worldResponse.request().headers()["authorization"],
  };
  async function request(path: string, method: string, data?: unknown) {
    return page.request.fetch(`http://localhost:3000${path}`, {
      method,
      headers,
      data,
    });
  }
  const initialWorld = WorldStateSchema.parse(await worldResponse.json());
  expect(initialWorld.quests).toHaveLength(3);
  expect(
    initialWorld.quests.some(
      (quest) => quest.metric === "MEALS" && quest.completed,
    ),
  ).toBe(true);
  expect(initialWorld.mealRewardsLeft).toBe(0);
  expect(
    initialWorld.quests.find((quest) => quest.metric === "MEALS")?.progress,
  ).toBeGreaterThanOrEqual(1);
  const expensive = initialWorld.shop.find(
    (item) => item.price > initialWorld.balance,
  )!;
  expect(
    (
      await request("/world/shop/buy", "POST", { itemId: expensive.id })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request("/world/shop/equip", "PATCH", {
        itemId: expensive.id,
        equipped: true,
      })
    ).status(),
  ).toBe(400);
  expect(
    (
      await request("/world/shop/buy", "POST", {
        itemId: expensive.id,
        price: 0,
      })
    ).status(),
  ).toBe(400);
  await expect(
    page.getByRole("heading", { name: "Khel", exact: true }),
  ).toBeVisible();
  await screenshot("khel");
  await page.getByRole("link", { name: /Which has more/ }).click();
  await page.getByRole("button", { name: "Play 10 rounds" }).click();
  await expect(page.getByText("Round 1 / 10", { exact: true })).toBeVisible();
  const sessionResponse = await request("/world/games", "POST", {
    kind: "WHICH_MORE",
  });
  const comparison = GameViewSchema.parse(await sessionResponse.json());
  expect(
    comparison.foods.every(
      (food) => food.calories === undefined && food.protein === undefined,
    ),
  ).toBe(true);
  expect(
    (
      await request(`/world/games/${comparison.id}/answer`, "POST", {
        round: 4,
        choice: 0,
      })
    ).status(),
  ).toBe(400);
  await screenshot("which-more");
  const chooseWhich = async (round: number, choice: number) => {
    await expect(
      page.getByText(`Round ${round + 1} / 10`, { exact: true }),
    ).toBeVisible();
    if (choice === 2) {
      await page.getByRole("button", { name: "About the same" }).click();
    } else {
      await page
        .getByRole("button", { name: /^Choose / })
        .nth(choice)
        .click();
    }
  };
  const firstRound = await getWhichRound(comparison.id, 0);
  const firstWinner = comparisonWinner(
    firstRound.left[firstRound.metric],
    firstRound.right[firstRound.metric],
  );
  await chooseWhich(0, firstWinner);
  await expect(page.getByText(/^Correct!/)).toBeVisible();
  await expect(page.getByText(/Portions and recipes can vary/)).toBeVisible();
  await screenshot("which-more-correct");
  await page.getByRole("button", { name: "Next round" }).click();
  const secondRound = await getWhichRound(comparison.id, 1);
  const secondWinner = comparisonWinner(
    secondRound.left[secondRound.metric],
    secondRound.right[secondRound.metric],
  );
  await chooseWhich(1, secondWinner === 0 ? 1 : 0);
  await expect(page.getByText(/^Nice try!/)).toBeVisible();
  await expect(page.getByText(/Neither food is good or bad/)).toBeVisible();
  await screenshot("which-more-incorrect");
  await page.getByRole("button", { name: "Next round" }).click();
  for (let round = 2; round < 10; round++) {
    await expect(
      page.getByText(`Round ${round + 1} / 10`, { exact: true }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: /^Choose / })
      .first()
      .click();
    await expect(page.getByText(/Neither food is good or bad/)).toBeVisible();
    if (round < 9)
      await page.getByRole("button", { name: "Next round" }).click();
  }
  await expect(
    page.getByRole("heading", { name: /food-smart guesses/ }),
  ).toBeVisible();
  const replay = GameViewSchema.parse(
    await (
      await request(`/world/games/${comparison.id}/answer`, "POST", {
        round: 9,
        choice: 0,
      })
    ).json(),
  );
  expect(replay.completed).toBe(true);

  const beforeShopResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world") &&
      response.request().method() === "GET",
  );
  await page.goto("/");
  await page.getByRole("link", { name: "Visit Jamun ji's home" }).click();
  const beforeShop = WorldStateSchema.parse(
    await (await beforeShopResponse).json(),
  );
  await page.getByRole("link", { name: "Decorate" }).click();
  await screenshot("buddy-shop");
  const purchaseResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world/shop/buy") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Buy Woven mat" }).click();
  const purchased = WorldStateSchema.parse(
    await (await purchaseResponse).json(),
  );
  const purchasedItem = purchased.shop.find(
    (item) => item.code === "woven-mat",
  )!;
  expect(purchasedItem.owned && !purchasedItem.equipped).toBe(true);
  expect(purchased.balance).toBe(
    beforeShop.balance -
      beforeShop.shop.find((item) => item.code === "woven-mat")!.price,
  );
  const equipResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world/shop/equip") &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Place Woven mat" }).click();
  const room = WorldStateSchema.parse(await (await equipResponse).json());
  await expect(
    page.getByRole("img", { name: /Jamun ji.s room.*Woven mat/ }),
  ).toBeVisible();
  const owned = room.shop.find((item) => item.code === "woven-mat")!;
  expect(owned.owned && owned.equipped).toBe(true);
  expect(room.balance).toBe(
    beforeShop.balance -
      beforeShop.shop.find((item) => item.code === "woven-mat")!.price,
  );
  expect(
    WorldStateSchema.parse(
      await (
        await request("/world/shop/buy", "POST", { itemId: owned.id })
      ).json(),
    ).balance,
  ).toBe(room.balance);
  const adventureResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world/adventure") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Start today’s adventure" }).click();
  await expect(
    page.getByRole("heading", { name: /Jamun ji is exploring/ }),
  ).toBeVisible();
  await screenshot("adventure");
  const travelling = WorldStateSchema.parse(
    await (await adventureResponse).json(),
  );
  expect((await request("/world/adventure", "POST", {})).status()).toBe(400);
  expect(
    (
      await request(
        `/world/adventure/${travelling.adventure!.id}/collect`,
        "POST",
        {},
      )
    ).status(),
  ).toBe(400);
  const date = localDateOf(new Date(), "Asia/Kolkata");
  const day = (await (await request(`/meals/day/${date}`, "GET")).json()) as {
    meals: { id: string }[];
  };
  expect(
    (
      await request("/meals/log-again", "POST", {
        sourceMealLogId: day.meals[0].id,
      })
    ).ok(),
  ).toBe(true);
  const shortenedResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world") &&
      response.request().method() === "GET",
  );
  await page.goto("/");
  const shortened = WorldStateSchema.parse(
    await (await shortenedResponse).json(),
  );
  expect(Date.parse(shortened.adventure!.returnsAt)).toBe(
    Date.parse(travelling.adventure!.returnsAt) - 15 * 60 * 1000,
  );
  expect(shortened.balance).toBe(travelling.balance);
  const awayStatus = page.getByRole("link", {
    name: /Jamun ji is exploring .*back in \d+h \d+m/,
  });
  await expect(awayStatus).toBeVisible();
  await screenshot("home-adventure-status");
  await awayStatus.click();
  await expect(page).toHaveURL(/\/buddy$/);
  await finishAdventureForTest(travelling.adventure!.id);
  await page.goto("/");
  const readyStatus = page.getByRole("link", {
    name: "A postcard is waiting!",
  });
  await expect(readyStatus).toBeVisible();
  await screenshot("home-postcard-ready");
  await readyStatus.click();
  await expect(page).toHaveURL(/\/buddy$/);
  await expect(
    page.getByRole("button", { name: "Read postcard" }),
  ).toBeVisible();
  await screenshot("postcard-ready");
  const collectedResponse = page.waitForResponse(
    (response) =>
      response
        .url()
        .includes(`/world/adventure/${travelling.adventure!.id}/collect`) &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Read postcard" }).click();
  const collected = await collectedResponse;
  expect(collected.ok()).toBe(true);
  const postcardState = WorldStateSchema.parse(await collected.json());
  await expect(
    page.getByRole("link", { name: /Recipe unlocked: Rajma rice bowl/ }),
  ).toBeVisible();
  expect(postcardState.postcards.length).toBeGreaterThan(0);
  expect(postcardState.postcards[0].needsReview).toBe(true);
  expect(postcardState.postcards[0].recipeId).toBeTruthy();
  await expect(
    page.getByRole("link", { name: /Recipe unlocked: Rajma rice bowl/ }),
  ).toBeVisible();
  await screenshot("postcard");
  await expect(
    page.getByRole("img", { name: /Jamun ji.s room.*Woven mat/ }),
  ).toBeVisible();
  await screenshot("buddy-home");

  // --- Shared daily puzzle, once-only completion and anonymous share ---
  await page.getByRole("link", { name: "Khel", exact: true }).click();
  await page.getByRole("link", { name: /Swap Cards/ }).click();
  await expect(page.getByRole("heading", { name: "Swap Cards" })).toBeVisible();
  await screenshot("swap-cards");
  await page.getByRole("link", { name: "Back to Khel" }).click();
  await page.getByRole("link", { name: /Play today’s puzzle/ }).click();
  await page.getByRole("button", { name: "Start today’s puzzle" }).click();
  await expect(page.getByText(/^Puzzle #\d+$/)).toBeVisible();
  await screenshot("daily-puzzle");
  const puzzle = GameViewSchema.parse(
    await (await request("/world/games", "POST", { kind: "PUZZLE" })).json(),
  );
  await page
    .getByRole("button", { name: puzzle.choices[0], exact: true })
    .click();
  await expect(
    page.getByRole("heading", { name: "Today’s puzzle is complete" }),
  ).toBeVisible();
  await expect(page.locator("pre")).not.toContainText("E2E");
  await expect(page.locator("pre")).not.toContainText("Jamun");
  await expect(page.locator("pre")).not.toContainText(testEmail);
  expect(
    GameViewSchema.parse(
      await (await request("/world/games", "POST", { kind: "PUZZLE" })).json(),
    ).id,
  ).toBe(puzzle.id);
  await request(`/world/games/${puzzle.id}/answer`, "POST", { choice: 1 });

  // --- Balanced thali mission and shared first-five-game cap ---
  await page.goto("/khel/thali");
  await page.getByRole("button", { name: "Start 60-second challenge" }).click();
  await page.getByRole("tab", { name: "Vegetables", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Add Cucumber (raw)", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add Cucumber (raw)", exact: true })
    .click();
  await page.getByRole("tab", { name: "Grains", exact: true }).click();
  await page.getByRole("button", { name: "Add Roti", exact: true }).click();
  await page.getByRole("tab", { name: "Protein", exact: true }).click();
  await page
    .getByRole("button", { name: "Add Dal tadka", exact: true })
    .click();
  await screenshot("thali-challenge");
  await page.getByRole("button", { name: "Serve my thali" }).click();
  await expect(
    page.getByRole("heading", { name: "Thali served" }),
  ).toBeVisible();
  for (let count = 0; count < 2; count++) {
    const session = GameViewSchema.parse(
      await (await request("/world/games", "POST", { kind: "THALI" })).json(),
    );
    const emptyPlate = GameViewSchema.parse(
      await (
        await request(`/world/games/${session.id}/answer`, "POST", {
          items: [],
        })
      ).json(),
    );
    expect(emptyPlate.score).toBe(0);
  }
  const sixth = GameViewSchema.parse(
    await (await request("/world/games", "POST", { kind: "THALI" })).json(),
  );
  const foods = sixth.foods;
  const selected = [
    foods.find((food) => food.name === "Roti")!,
    foods.find((food) => food.name === "Dal tadka")!,
    foods.find((food) => food.name === "Cucumber (raw)")!,
  ];
  const dalQuantity = Math.max(
    1,
    Math.ceil(
      ((sixth.mission!.minCalories -
        selected[0].calories! * 3 -
        selected[2].calories!) /
        selected[1].calories!) *
        2,
    ) / 2,
  );
  expect(dalQuantity).toBeLessThanOrEqual(3);
  const noReward = GameViewSchema.parse(
    await (
      await request(`/world/games/${sixth.id}/answer`, "POST", {
        items: selected.map((food) => ({
          foodId: food.id,
          quantity:
            food.name === "Roti"
              ? 3
              : food.name === "Dal tadka"
                ? dalQuantity
                : 1,
        })),
      })
    ).json(),
  );
  expect(noReward.score).toBeGreaterThan(0);
  expect(noReward.coins).toBe(0);
  expect(
    puzzleOrdinal(new Date("2026-10-05T18:29:00Z"), "Asia/Kolkata", 30),
  ).not.toBe(
    puzzleOrdinal(new Date("2026-10-05T18:31:00Z"), "Asia/Kolkata", 30),
  );
  expect(puzzleOrdinal(new Date("2026-10-05T18:29:00Z"), "UTC", 30)).toBe(
    puzzleOrdinal(new Date("2026-10-05T18:31:00Z"), "UTC", 30),
  );
  await page.getByRole("link", { name: "Khel", exact: true }).click();
  await page.getByRole("link", { name: /Thali Challenge/ }).click();
  await page.clock.install({ time: new Date() });
  await page.getByRole("button", { name: "Start 60-second challenge" }).click();
  const activeThali = GameViewSchema.parse(
    await (await request("/world/games", "POST", { kind: "THALI" })).json(),
  );
  expect(Date.parse(activeThali.endsAt!) - Date.now()).toBeLessThanOrEqual(
    60_000,
  );
  await expireThaliForTest(activeThali.id);
  await page.clock.fastForward(61_000);
  await expect(
    page.getByText("Time’s up! You can try another balanced plate."),
  ).toBeVisible();
  await screenshot("thali-time-up");

  // --- Mocked photo scan, manual correction, oil estimate and confirmation ---
  const mealsBeforePhoto = (await (
    await request(`/meals/day/${date}`, "GET")
  ).json()) as { meals: { id: string }[] };
  const photoStatusResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/ai/photo-status") &&
      response.request().method() === "GET",
  );
  await page.getByRole("link", { name: "Home", exact: true }).click();
  await page.getByRole("link", { name: "Photo", exact: true }).click();
  expect((await photoStatusResponse).status()).toBe(200);
  await expect(
    page
      .getByRole("dialog")
      .getByText(
        "Your photo is checked by our food recognition system. It is not saved.",
      ),
  ).toBeVisible();
  await page.getByRole("button", { name: "OK" }).click();
  const samplePng = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 256;
    canvas.height = 192;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#9d7654";
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.fillStyle = "#e4ded4";
    context.beginPath();
    context.ellipse(128, 100, 88, 78, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#d9a248";
    context.beginPath();
    context.ellipse(90, 85, 28, 20, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = "#b97932";
    context.beginPath();
    context.ellipse(155, 95, 34, 25, 0, 0, Math.PI * 2);
    context.fill();
    return canvas.toDataURL("image/png").split(",")[1];
  });
  await page.locator('input[type="file"]').setInputFiles({
    name: "sample-meal.png",
    mimeType: "image/png",
    buffer: Buffer.from(samplePng, "base64"),
  });
  for (const name of [
    "Misal",
    "Pav",
    "Farsan",
    "Onion",
    "Lemon",
    "Bhel puri",
  ]) {
    await expect(
      page.getByRole("heading", { name, exact: true }),
    ).toBeVisible();
  }
  const bhelPrompt = page.getByRole("group", {
    name: "Is bhel on your plate?",
  });
  await expect(bhelPrompt.getByText("Is this on your plate?")).toBeVisible();
  await expect(page.getByLabel("Include bhel")).not.toBeChecked();
  const caloriesWithoutBhel = Number(
    (await page.getByTestId("scan-total-kcal").innerText()).match(/^\d+/)?.[0],
  );
  await bhelPrompt.getByRole("button", { name: "Yes" }).click();
  await expect(page.getByLabel("Include bhel")).toBeChecked();
  const caloriesWithBhel = Number(
    (await page.getByTestId("scan-total-kcal").innerText()).match(/^\d+/)?.[0],
  );
  expect(caloriesWithBhel).toBeGreaterThan(caloriesWithoutBhel);
  await page.getByLabel("Include bhel").uncheck();
  await expect(page.getByTestId("scan-total-kcal")).toContainText(
    String(caloriesWithoutBhel),
  );
  const caloriesBeforePieceIncrease = caloriesWithoutBhel;
  await expect(page.getByLabel("Portion of Pav")).toHaveValue("2");
  await expect(
    page.getByText("2 piece (≈ 100 g)", { exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Increase Pav by one" }).click();
  await expect(page.getByLabel("Portion of Pav")).toHaveValue("3");
  const caloriesAfterPieceIncrease = Number(
    (await page.getByTestId("scan-total-kcal").innerText()).match(/^\d+/)?.[0],
  );
  expect(caloriesAfterPieceIncrease).toBeGreaterThan(
    caloriesBeforePieceIncrease,
  );
  await page.getByRole("button", { name: "Decrease Pav by one" }).click();
  await expect(page.getByLabel("Portion of Pav")).toHaveValue("2");
  await expect(page.getByTestId("scan-total-kcal")).toContainText(
    String(caloriesBeforePieceIncrease),
  );
  await expect(page.getByLabel("Unit for Pav")).toHaveValue("piece");
  await expect(
    page.getByLabel("Unit for Pav").locator('option[value="glass"]'),
  ).toHaveCount(0);
  await expect(
    page.getByRole("heading", { name: "How much oil or ghee?" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Photo scan limit information" }),
  ).toHaveAttribute(
    "title",
    "Your photo is checked by our food recognition system. It is not saved.",
  );
  await page.getByRole("button", { name: "+ Add item", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search foods to add" })
    .fill("banana");
  await page.getByRole("button", { name: "Search foods to add" }).click();
  await page
    .getByRole("region", { name: "Add a food search" })
    .getByRole("button")
    .filter({ has: page.getByText("Banana", { exact: true }) })
    .click();
  await expect(
    page.getByLabel("Portion of Banana", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Remove Banana", exact: true })
    .click();
  await expect(page.getByText("Removed Banana.")).toBeVisible();
  await page.getByRole("button", { name: "Undo" }).click();
  await expect(
    page.getByLabel("Portion of Banana", { exact: true }),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Remove Banana", exact: true })
    .click();
  await screenshot("photo-scan-results");
  const caloriesBeforeEdit = Number(
    (await page.getByTestId("scan-total-kcal").innerText()).match(/^\d+/)?.[0],
  );
  expect(caloriesBeforeEdit).toBeGreaterThanOrEqual(500);
  expect(caloriesBeforeEdit).toBeLessThanOrEqual(700);
  await page.getByLabel("Portion of Pav").fill("3");
  await page.getByRole("button", { name: /Extra/ }).click();
  const caloriesAfterEdit = Number(
    (await page.getByTestId("scan-total-kcal").innerText()).match(/^\d+/)?.[0],
  );
  expect(caloriesAfterEdit).toBeGreaterThan(caloriesBeforeEdit);
  await screenshot("photo-oil-extra");
  const photoSaveResponse = page.waitForResponse(
    (response) =>
      response.url().endsWith("/meals") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /^Log to .* kcal$/ }).click();
  expect((await photoSaveResponse).ok()).toBe(true);
  await expect(page).toHaveURL("/");
  await page.goto("/today");
  const mealsAfterPhoto = (await (
    await request(`/meals/day/${date}`, "GET")
  ).json()) as { meals: { items: { name: string }[] }[] };
  expect(mealsAfterPhoto.meals).toHaveLength(mealsBeforePhoto.meals.length + 1);
  expect(
    mealsAfterPhoto.meals.at(-1)?.items.map((item) => item.name),
  ).toContain("Cooking oil / ghee");

  // --- Unsupported browser state and mocked voice through the same parser ---
  await page.evaluate(() => {
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: undefined,
    });
    Object.defineProperty(window, "webkitSpeechRecognition", {
      configurable: true,
      value: undefined,
    });
  });
  await page.getByRole("textbox", { name: /Log by typing/ }).fill("");
  await expect(
    page.getByText(/Voice input isn’t supported in this browser/),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Start voice logging" }),
  ).toHaveCount(0);
  await screenshot("voice-unsupported");

  await page.evaluate(() => {
    class MockSpeechRecognition {
      lang = "";
      interimResults = false;
      continuous = false;
      onresult:
        | ((event: {
            results: ArrayLike<ArrayLike<{ transcript: string }>>;
          }) => void)
        | null = null;
      onerror: (() => void) | null = null;
      onend: (() => void) | null = null;
      start() {
        window.setTimeout(() => {
          const results = Object.assign(
            [[{ transcript: "two aloo paratha and one glass lassi" }]],
            { length: 1 },
          );
          this.onresult?.({ results });
          this.onend?.();
        }, 25);
      }
      stop() {
        this.onend?.();
      }
      abort() {
        this.onend?.();
      }
    }
    Object.defineProperty(window, "SpeechRecognition", {
      configurable: true,
      value: MockSpeechRecognition,
    });
  });
  await page
    .getByRole("textbox", { name: /Log by typing/ })
    .fill("voice ready");
  await page.getByRole("button", { name: "Start voice logging" }).click();
  await expect(
    page
      .getByRole("status")
      .filter({ hasText: "two aloo paratha and one glass lassi" }),
  ).toBeVisible();
  await expect(page.getByLabel("Glass size")).toBeVisible();
  await expect(page.getByText("Butter or ghee on it?")).toBeVisible();
  await screenshot("voice-screen");
  await page.getByLabel("Glass size").selectOption("150");
  await page.getByRole("button", { name: "A lot", exact: true }).click();

  // --- Typed text also goes through the same confirm-before-save flow ---
  await page.getByRole("button", { name: "Edit text" }).click();
  await page
    .getByRole("textbox", { name: /Log by typing/ })
    .fill("two roti and one katori dal");
  await page.getByRole("button", { name: "Find foods" }).click();
  await expect(page.getByRole("button", { name: "Log 2 items" })).toBeVisible();

  // --- Parivaar: a second account joins, sees only safe ticks, and sends a cheer ---
  await page.goto("/parivaar");
  await page.getByLabel("Parivaar name").fill("E2E Family");
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("heading", { name: "E2E Family" })).toBeVisible();
  const inviteLabel = await page.getByText(/Invite code:/).innerText();
  const inviteCode = inviteLabel.replace("Invite code:", "").trim();
  expect(inviteCode).toMatch(/^[A-Z0-9]{12}$/);
  const parivaarList = (await (await request("/parivaar", "GET")).json()) as {
    groups: { id: string }[];
  };
  const parivaarId = parivaarList.groups[0]?.id;
  expect(parivaarId).toBeTruthy();

  const friendEmail = uniqueEmail();
  const registered = await apiRequest.post(
    "http://localhost:3000/auth/register",
    {
      data: {
        email: friendEmail,
        password: "e2e-password-123",
        displayName: "E2E Friend",
        ...REQUIRED_SIGNUP_CONSENT,
      },
    },
  );
  expect(registered.ok()).toBe(true);
  const friendSession = (await registered.json()) as { accessToken: string };
  const friendOnboarding = await apiRequest.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers: { Authorization: `Bearer ${friendSession.accessToken}` },
      data: {
        consentHealth: true,
        displayName: "E2E Friend",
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
        buddyName: "Amrood ji",
      },
    },
  );
  expect(friendOnboarding.ok()).toBe(true);

  const friendContext = await browser.newContext({
    baseURL: "http://localhost:5173",
  });
  try {
    const friendPage = await friendContext.newPage();
    await friendPage.goto("/login");
    await friendPage.getByLabel("Email").fill(friendEmail);
    await friendPage.getByLabel("Password").fill("e2e-password-123");
    await friendPage.getByRole("button", { name: "Log in" }).click();
    await expect(friendPage).toHaveURL("/");
    await friendPage.getByRole("link", { name: "Parivaar" }).click();
    await friendPage.getByLabel("Invite code").fill(inviteCode);
    await friendPage.getByRole("button", { name: "Join", exact: true }).click();
    await expect(
      friendPage.getByRole("heading", { name: "E2E Family" }),
    ).toBeVisible();
    for (const name of ["E2E Tester", "E2E Friend"]) {
      await expect(friendPage.getByText(name, { exact: true })).toBeVisible();
      await expect(
        friendPage
          .getByLabel(`${name} team quest ticks`)
          .locator("span[aria-label]"),
      ).toHaveCount(7);
    }
    const friendGroupResponse = await apiRequest.get(
      `http://localhost:3000/parivaar/${parivaarId}`,
      { headers: { Authorization: `Bearer ${friendSession.accessToken}` } },
    );
    expect(friendGroupResponse.ok()).toBe(true);
    const safeGroupJson = JSON.stringify(await friendGroupResponse.json());
    expect(safeGroupJson).not.toMatch(
      /weightKg|caloriesKcal|proteinG|carbsG|fatG|targetWeightKg|foodsEaten|macroTarget|mealLog/i,
    );
    await friendPage
      .getByRole("button", { name: "Send cheer", exact: true })
      .first()
      .click();
    await friendPage
      .getByLabel("Cheer for E2E Tester")
      .selectOption("PROUD_OF_YOU");
    await friendPage.getByRole("button", { name: "Send", exact: true }).click();
    await expect(
      friendPage.getByText(/E2E Friend cheered E2E Tester/),
    ).toBeVisible();

    await page.goto("/parivaar");
    await expect(
      page.getByText("E2E Friend", { exact: true }).first(),
    ).toBeVisible();
    await expect(page.getByText(/E2E Friend cheered E2E Tester/)).toBeVisible();
    await screenshot("parivaar");
  } finally {
    await friendContext.close();
  }

  // --- Weekly Food Story contains recap habits only, never health targets ---
  await page.goto("/story/week");
  await expect(
    page.getByRole("heading", { name: "different foods on your plate" }),
  ).toBeVisible();
  await expect(page.getByTestId("food-story-different-foods")).toHaveText("0");
  await expect(
    page.getByRole("button", { name: "Share my story" }),
  ).toBeVisible();
  await expect(page.locator("main")).not.toContainText(
    /weight|body measurement|calories|macros/i,
  );
  await screenshot("food-story");

  await page.goto("/profile");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await downloadEvent;
  const exported = readFileSync((await download.path())!, "utf8");
  expect(exported).toContain("Jamun ji");
  expect(exported).not.toContain("passwordHash");
  expect(exported).not.toContain("tokenHash");
  const ledger = (
    JSON.parse(exported) as {
      coinLedger: { amount: number; reason: string; eventKey: string }[];
    }
  ).coinLedger;
  expect(ledger.filter((row) => row.reason === "MEAL")).toHaveLength(3);
  expect(ledger.filter((row) => row.reason === "PURCHASE")).toHaveLength(1);
  expect(
    ledger.filter((row) => row.eventKey === `game:${puzzle.id}`),
  ).toHaveLength(1);
  expect(new Set(ledger.map((row) => row.eventKey)).size).toBe(ledger.length);
  page.once("dialog", (dialog) => void dialog.accept());
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  expect(errors).toEqual([]);
});

test("signup never visits Home while its profile request is pending", async ({
  page,
}) => {
  const paths: string[] = [];
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) paths.push(new URL(frame.url()).pathname);
  });
  let releaseProfile!: () => void;
  let profileStarted!: () => void;
  const pending = new Promise<void>((resolve) => {
    releaseProfile = resolve;
  });
  const started = new Promise<void>((resolve) => {
    profileStarted = resolve;
  });
  await page.route("http://localhost:3000/me", async (route) => {
    profileStarted();
    await pending;
    await route.continue();
  });
  try {
    await page.goto("/signup");
    await page.getByLabel("Email").fill(uniqueEmail());
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.getByRole("checkbox").nth(0).check();
    await page.getByRole("checkbox").nth(1).check();
    await page.getByRole("button", { name: "Sign up" }).click();
    await started;
    await expect(page).toHaveURL(/\/onboarding$/);
    expect(paths).toContain("/onboarding");
    expect(paths).not.toContain("/");
  } finally {
    releaseProfile();
  }
  await expect(
    page.getByRole("heading", { name: "Pick your food buddy" }),
  ).toBeVisible();
  expect(paths).not.toContain("/");
});
