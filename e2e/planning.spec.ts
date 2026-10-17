import { expect, test } from "@playwright/test";
import {
  PlanSchema,
  InsightsSchema,
  localDateOf,
  addDays,
} from "@poshan/shared";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";

test("budget plan, safe swaps, groceries, Navratri, water, steps and permanent stories", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(180000);
  const email = uniqueEmail();
  const registered = await request.post("http://localhost:3000/auth/register", {
    data: {
      email,
      password: "e2e-password-123",
      displayName: "Plan Tester",
      ...REQUIRED_SIGNUP_CONSENT,
    },
  });
  expect(registered.ok()).toBe(true);
  const session = (await registered.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  expect(
    (
      await request.post("http://localhost:3000/onboarding/complete", {
        headers,
        data: {
          consentHealth: true,
          displayName: "Plan Tester",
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
      })
    ).ok(),
  ).toBe(true);
  try {
    await page.goto("/login");
    await page.getByLabel("Email").fill(email);
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.getByRole("button", { name: "Log in", exact: true }).click();
    await expect(page).toHaveURL("/");
    await page
      .getByRole("link", { name: "Weekly meal plan", exact: true })
      .click();
    await page.getByLabel("Weekly budget (INR)").fill("4000");
    const generated = page.waitForResponse(
      (response) =>
        response.url().endsWith("/planning/plan") &&
        response.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Generate plan", exact: true })
      .click();
    const response = await generated;
    expect(response.ok(), await response.text()).toBe(true);
    const plan = PlanSchema.parse(await response.json());
    expect(plan.costInr).toBeLessThanOrEqual(4000);
    const mains = plan.days.flat().map((meal) => meal.mainId);
    for (const mainId of new Set(mains))
      expect(
        mains.filter((value) => value === mainId).length,
      ).toBeLessThanOrEqual(2);
    for (const day of plan.days)
      for (const key of [
        "caloriesKcal",
        "proteinG",
        "carbsG",
        "fatG",
      ] as const) {
        const total = day.reduce((sum, meal) => sum + meal[key], 0);
        expect(total).toBeGreaterThanOrEqual(plan.targets[key] * 0.95);
        expect(total).toBeLessThanOrEqual(plan.targets[key] * 1.05);
      }
    await page
      .getByRole("button", { name: "Swap meal", exact: true })
      .first()
      .click();
    const options = page.getByLabel("Swap alternatives").getByRole("button");
    await expect(options).toHaveCount(3);
    await options.first().click();
    const groceries = page
      .locator("section")
      .filter({ has: page.getByRole("heading", { name: "Grocery list" }) });
    const grocerySaved = page.waitForResponse(
      (response) =>
        response.url().includes("/grocery") &&
        response.request().method() === "PUT",
    );
    await groceries.getByRole("checkbox").first().check();
    expect((await grocerySaved).ok()).toBe(true);
    await expect(groceries.getByRole("checkbox").first()).toBeChecked();
    const persistedPlan = PlanSchema.parse(
      await (
        await request.get("http://localhost:3000/planning/plan", { headers })
      ).json(),
    );
    expect(persistedPlan.grocery[0].checked).toBe(true);
    await expect(
      page.getByRole("link", { name: "Share on WhatsApp" }),
    ).toHaveAttribute("href", /^https:\/\/wa\.me\/\?text=/);
    await page
      .getByRole("button", { name: "Log this meal", exact: true })
      .first()
      .click();
    await expect(page.getByRole("status")).toContainText("Meal logged");
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("meal-plan.png"),
      fullPage: true,
    });

    const grainSearch = await request.get(
      "http://localhost:3000/foods/search?q=roti&limit=20",
      { headers },
    );
    const grainFoods = (await grainSearch.json()) as {
      items: { id: string; nameEn: string }[];
    };
    const roti = grainFoods.items.find((food) => food.nameEn === "Roti")!;
    expect(roti).toBeTruthy();
    const recipe = await request.post("http://localhost:3000/recipes", {
      headers,
      data: {
        name: "Family roti",
        servings: 1,
        ingredients: [{ foodId: roti.id, quantity: 100, unitName: "g" }],
      },
    });
    expect(recipe.ok()).toBe(true);
    await page.goto("/profile");
    await page
      .getByRole("link", { name: "Festival and fasting modes" })
      .click();
    const today = localDateOf(new Date(), "Asia/Kolkata");
    await page
      .getByRole("combobox", { name: "Festival mode", exact: true })
      .selectOption("EKADASHI");
    await page.getByLabel("Start date").fill(today);
    await page.getByLabel("End date").fill(today);
    await page.getByLabel("Daily steps goal").fill("9000");
    await page.getByLabel("Daily water goal (glasses)").fill("9");
    await page.getByRole("button", { name: "Save settings" }).click();
    await expect(page.getByRole("status")).toContainText("Settings saved");
    await page.goto("/meal-plan");
    const fastingGenerated = page.waitForResponse(
      (res) =>
        res.url().endsWith("/planning/plan") &&
        res.request().method() === "POST",
    );
    await page
      .getByRole("button", { name: "Generate plan", exact: true })
      .click();
    const fastingResponse = await fastingGenerated;
    expect(fastingResponse.ok(), await fastingResponse.text()).toBe(true);
    const fasting = PlanSchema.parse(await fastingResponse.json());
    expect(fasting.dayModes).toEqual([
      "EKADASHI",
      null,
      null,
      null,
      null,
      null,
      null,
    ]);
    expect(fasting.dayTargets?.[0].caloriesKcal).toBeGreaterThanOrEqual(
      plan.targets.caloriesKcal,
    );
    expect(fasting.dayTargets?.[1]).toEqual(plan.targets);
    expect(fasting.days[1][0].label).toBe("BREAKFAST");
    expect(fasting.days.flat().map((meal) => meal.mainId)).not.toEqual(mains);
    const fastingNames = fasting.days[0]
      .flat()
      .flatMap((meal) => meal.items)
      .map((item) => item.name);
    expect(fastingNames.join(" ")).not.toMatch(
      /onion|garlic|wheat|biryani|lemon rice/i,
    );
    expect(fastingNames).not.toContain("Roti");
    const forbiddenSearch = await request.get(
      "http://localhost:3000/foods/search?q=roti&limit=20",
      { headers },
    );
    expect(forbiddenSearch.ok()).toBe(true);
    const search = (await forbiddenSearch.json()) as {
      items: { nameEn: string }[];
      recipes: { name: string }[];
    };
    expect(search.items.some((item) => item.nameEn === "Roti")).toBe(false);
    expect(search.recipes.some((item) => item.name === "Family roti")).toBe(
      false,
    );
    const normalSwaps = await request.post(
      `http://localhost:3000/planning/plan/${fasting.id}/alternatives`,
      { headers, data: { day: 1, slot: 0 } },
    );
    expect(normalSwaps.ok()).toBe(true);
    const normalOptions = (await normalSwaps.json()) as {
      label: string;
      caloriesKcal: number;
    }[];
    expect(normalOptions.length).toBeGreaterThan(0);
    expect(
      normalOptions.every(
        (option) =>
          option.label === "BREAKFAST" &&
          option.caloriesKcal >= plan.targets.caloriesKcal * 0.25 - 0.001,
      ),
    ).toBe(true);
    const savedSettings = {
      festivalMode: "RAMADAN",
      festivalStart: addDays(today, 2),
      festivalEnd: addDays(today, 3),
      fastingReminders: false,
      stepsGoal: 9000,
      waterGoalGlasses: 9,
    };
    expect(
      (
        await request.put("http://localhost:3000/planning/settings", {
          headers,
          data: savedSettings,
        })
      ).ok(),
    ).toBe(true);
    const ramadanResponse = await request.post(
      "http://localhost:3000/planning/plan",
      { headers, data: { budgetInr: 4000 } },
    );
    expect(ramadanResponse.ok(), await ramadanResponse.text()).toBe(true);
    const ramadan = PlanSchema.parse(await ramadanResponse.json());
    expect(ramadan.days.map((meals) => meals[0].label)).toEqual([
      "BREAKFAST",
      "BREAKFAST",
      "Sehri",
      "Sehri",
      "BREAKFAST",
      "BREAKFAST",
      "BREAKFAST",
    ]);
    expect(ramadan.days[2][1].label).toBe("Iftar");

    await page.goto("/insights");
    await expect(
      page.getByRole("heading", { name: "Beyond calories" }),
    ).toBeVisible();
    await page.getByLabel("Steps today", { exact: true }).fill("6240");
    await page.getByRole("button", { name: "Save steps" }).click();
    await page.getByRole("button", { name: "+1 glass", exact: true }).click();
    await expect(
      page.getByText("1 of 9 glasses", { exact: true }),
    ).toBeVisible();
    const insights = InsightsSchema.parse(
      await (
        await request.get("http://localhost:3000/planning/insights", {
          headers,
        })
      ).json(),
    );
    expect(insights.steps).toBe(6240);
    expect(insights.settings.stepsGoal).toBe(9000);
    expect(insights.waterGlasses).toBe(1);
    await page.evaluate(() => document.fonts.ready);
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath("insights.png"),
      fullPage: true,
    });
    await page.goto("/profile");
    await page.getByRole("link", { name: "My stories", exact: true }).click();
    await expect(
      page.getByRole("heading", { name: "My stories" }),
    ).toBeVisible();
    await page.getByRole("link", { name: "Latest month" }).click();
    await expect(
      page.getByRole("heading", { name: "different foods on your plate" }),
    ).toBeVisible();
  } finally {
    await request.delete("http://localhost:3000/me", {
      headers,
      data: { confirm: true },
    });
  }
});
