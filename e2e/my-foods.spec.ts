import { expect, test } from "@playwright/test";
import {
  FoodDetailResponseSchema,
  FoodSearchResponseSchema,
  DaySummarySchema,
  localDateOf,
} from "@poshan/shared";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";

test("private foods, icons, quick add, recent picks and immutable old logs", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(180000);
  const email = uniqueEmail();
  const registered = await request.post("http://localhost:3000/auth/register", {
    data: {
      email,
      password: "e2e-password-123",
      displayName: "Food Tester",
      ...REQUIRED_SIGNUP_CONSENT,
    },
  });
  expect(registered.ok()).toBe(true);
  const session = (await registered.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const onboarding = await request.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers,
      data: {
        consentHealth: true,
        displayName: "Food Tester",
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
  expect(onboarding.ok()).toBe(true);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/foods");
  await expect(
    page.getByRole("region", { name: "Recent", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByRole("region", { name: "Time picks", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("tab", { name: "Quick add", exact: true }).click();
  await page.getByLabel("Meal", { exact: true }).selectOption("SNACK");
  await page.getByLabel("Name (optional)").fill("Office snack");
  await page.getByLabel("Calories (kcal)").fill("220");
  await page.getByLabel("Protein (g)").fill("10");
  await page
    .getByRole("button", { name: "Log Quick add", exact: true })
    .click();
  await expect(page.getByText("Meal logged!", { exact: true })).toBeVisible();
  const date = localDateOf(new Date(), "Asia/Kolkata");
  const day = async () =>
    DaySummarySchema.parse(
      await (
        await request.get(`http://localhost:3000/meals/day/${date}`, {
          headers,
        })
      ).json(),
    );
  expect(
    (await day()).meals.find((meal) =>
      meal.items.some((item) => item.isQuickAdd),
    )?.mealType,
  ).toBe("SNACK");
  await page.goto("/profile");
  await page.getByRole("link", { name: "My foods", exact: true }).click();
  await page.getByRole("button", { name: "Create food", exact: true }).click();
  await page
    .getByLabel("Food name", { exact: true })
    .fill("Personal apple bite");
  const editor = page.getByRole("form", { name: "Food editor", exact: true });
  await expect(editor.locator('[data-food-art="fluent-3d"]')).toHaveCount(76);
  await expect(editor.locator('[data-food-art="indian"]')).toHaveCount(9);
  const idliChoice = editor.getByRole("button", {
    name: "Choose icon idli",
    exact: true,
  });
  await idliChoice.click();
  await expect(idliChoice).toHaveAttribute("aria-pressed", "true");
  await expect(idliChoice.locator('[data-food-icon="idli"]')).toHaveAttribute(
    "width",
    "32",
  );
  await expect(editor.locator('[data-food-icon="apple"]')).toHaveAttribute(
    "width",
    "32",
  );
  await page.screenshot({
    path: testInfo.outputPath("hybrid-icon-picker.png"),
    fullPage: true,
  });
  await page
    .getByRole("button", { name: "Choose icon apple", exact: true })
    .click();
  await page.getByLabel("Serving name", { exact: true }).fill("piece");
  await page.getByLabel("Serving weight (g)").fill("40");
  await page.getByLabel("Calories (kcal)").fill("100");
  await page.getByLabel("Protein (g)").fill("3");
  await page.getByLabel("Carbs (g)").fill("15");
  await page.getByLabel("Fat (g)").fill("3");
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/foods/mine") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Save food", exact: true }).click();
  const savedResponse = await saved;
  expect(savedResponse.ok()).toBe(true);
  const food = FoodDetailResponseSchema.parse(await savedResponse.json()).food;
  expect(food.dataStatus).toBe("USER_ENTERED");
  expect(food.iconId).toBe("apple");
  expect(food.nutrientsPer100g?.energyKcal).toBe(250);
  await expect(
    page.getByRole("form", { name: "Food editor", exact: true }),
  ).toHaveCount(0);

  const other = await request.post("http://localhost:3000/auth/register", {
    data: {
      email: uniqueEmail(),
      password: "e2e-password-123",
      ...REQUIRED_SIGNUP_CONSENT,
    },
  });
  expect(other.ok()).toBe(true);
  const otherSession = (await other.json()) as { accessToken: string };
  const otherHeaders = { Authorization: `Bearer ${otherSession.accessToken}` };
  expect(
    (
      await request.get(`http://localhost:3000/foods/${food.id}`, {
        headers: otherHeaders,
      })
    ).status(),
  ).toBe(404);
  const otherSearch = await request.get(
    "http://localhost:3000/foods/search?q=Personal%20apple%20bite",
    { headers: otherHeaders },
  );
  expect(
    ((await otherSearch.json()) as { items: { id: string }[] }).items.some(
      (item) => item.id === food.id,
    ),
  ).toBe(false);
  expect(
    (
      await request.post("http://localhost:3000/meals", {
        headers: otherHeaders,
        data: {
          mealType: "LUNCH",
          items: [{ foodId: food.id, quantity: 1, unitName: "piece" }],
        },
      })
    ).status(),
  ).toBe(404);

  await page.goto("/foods");
  await page
    .getByRole("searchbox", { name: "Search foods", exact: true })
    .fill("Personal apple bite");
  await expect(page.getByText("My food", { exact: true })).toBeVisible();
  await expect(
    page.locator('img[data-food-icon="apple"]').first(),
  ).toBeVisible();
  await page
    .getByRole("button", { name: "Add Personal apple bite", exact: true })
    .click();
  await page
    .getByRole("searchbox", { name: "Search foods", exact: true })
    .fill("");
  const recent = page.getByRole("region", { name: "Recent", exact: true });
  await expect(
    recent.getByRole("button", {
      name: "Add Personal apple bite",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Time picks", exact: true }),
  ).toBeVisible();
  await recent
    .getByRole("button", { name: "Add Personal apple bite", exact: true })
    .click();
  await expect
    .poll(
      async () =>
        (await day()).meals
          .flatMap((meal) => meal.items)
          .filter((item) => item.foodId === food.id).length,
    )
    .toBe(2);
  const before = (await day()).meals
    .flatMap((meal) => meal.items)
    .filter((item) => item.foodId === food.id);
  expect(before[0].nutrition.energyKcal).toBe(100);
  expect(before[0].nutrition.grams).toBe(40);
  await page.screenshot({
    path: testInfo.outputPath("log-search.png"),
    fullPage: true,
  });
  expect(
    await page
      .locator("[data-food-icon]")
      .evaluateAll(
        (images) =>
          images.length > 0 &&
          images.every((image) =>
            image instanceof HTMLImageElement
              ? image.complete &&
                image.naturalWidth > 0 &&
                new URL(image.src).origin === location.origin
              : Boolean(image.querySelector("path, ellipse, circle")),
          ),
      ),
  ).toBe(true);
  await page.goto("/my-foods");
  await page
    .getByRole("button", { name: "Edit Personal apple bite", exact: true })
    .click();
  await page.getByLabel("Calories (kcal)").fill("200");
  await expect(page.getByRole("status")).toContainText("15%");
  await page.getByRole("button", { name: "Save food", exact: true }).click();
  await expect(
    page.getByRole("form", { name: "Food editor", exact: true }),
  ).toHaveCount(0);
  expect(
    (await day()).meals
      .flatMap((meal) => meal.items)
      .filter((item) => item.foodId === food.id),
  ).toEqual(before);
  await page
    .getByRole("button", { name: "Delete Personal apple bite", exact: true })
    .click();
  await expect(
    page.getByRole("button", { name: "Edit Personal apple bite", exact: true }),
  ).toHaveCount(0);
  expect(
    (await day()).meals
      .flatMap((meal) => meal.items)
      .filter((item) => item.foodId === food.id),
  ).toEqual(before);
  await page.goto("/today");
  await expect(page.getByText("Quick add", { exact: true })).toBeVisible();
  await expect(page.getByText("Office snack", { exact: true })).toBeVisible();
});

test("chicken search hides history and uses matching list/detail illustrations", async ({
  page,
  request,
}, testInfo) => {
  const email = uniqueEmail();
  const registration = await request.post(
    "http://localhost:3000/auth/register",
    {
      data: {
        email,
        password: "e2e-password-123",
        displayName: "Search Tester",
        ...REQUIRED_SIGNUP_CONSENT,
      },
    },
  );
  expect(registration.ok()).toBe(true);
  const session = (await registration.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const onboarding = await request.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers,
      data: {
        consentHealth: true,
        displayName: "Search Tester",
        dateOfBirth: "1990-02-01",
        sex: "FEMALE",
        heightCm: 165,
        weightKg: 68,
        activityLevel: "LIGHT",
        dietType: "NON_VEGETARIAN",
        goalType: "MAINTENANCE",
        language: "EN",
        gentleMode: false,
        buddyType: "MANGO",
        buddyName: "Mango ji",
      },
    },
  );
  expect(onboarding.ok()).toBe(true);
  const banana = FoodSearchResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/foods/search?q=banana", {
        headers,
      })
    ).json(),
  ).items[0];
  expect(banana.defaultUnit).not.toBeNull();
  expect(
    (
      await request.post("http://localhost:3000/meals", {
        headers,
        data: {
          mealType: "SNACK",
          items: [
            {
              foodId: banana.id,
              unitName: banana.defaultUnit!.name,
              quantity: 1,
            },
          ],
        },
      })
    ).ok(),
  ).toBe(true);
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/foods");
  const recent = page.getByRole("region", { name: "Recent", exact: true });
  const picks = page.getByRole("region", { name: "Time picks", exact: true });
  const search = page.getByRole("searchbox", {
    name: "Search foods",
    exact: true,
  });
  await expect(recent).toBeVisible();
  await expect(picks).toBeVisible();
  await search.fill("chicken");
  await expect(recent).toHaveCount(0);
  await expect(picks).toHaveCount(0);
  const rows = page.locator("[data-food-row]");
  await expect(rows.first()).toBeVisible();
  const response = FoodSearchResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/foods/search?q=chicken", {
        headers,
      })
    ).json(),
  );
  const allowedIds = response.items
    .filter((food) =>
      [food.nameEn, food.nameHi, food.nameMr, ...food.aliases].some((name) =>
        name?.toLowerCase().includes("chicken"),
      ),
    )
    .map((food) => food.id);
  const shownIds = await rows.evaluateAll((elements) =>
    elements.map((element) => element.getAttribute("data-food-row")),
  );
  expect(shownIds.length).toBeGreaterThan(0);
  expect(shownIds.every((id) => id !== null && allowedIds.includes(id))).toBe(
    true,
  );
  await expect(page.getByText(banana.nameEn, { exact: true })).toHaveCount(0);
  const listArt = rows.first().locator("[data-food-icon]");
  const illustration = await listArt.getAttribute("data-food-icon");
  const artwork = await listArt.evaluate((element) =>
    element instanceof HTMLImageElement
      ? element.getAttribute("src")
      : element.innerHTML,
  );
  await rows.first().getByRole("button").first().click();
  const sheet = page.getByRole("dialog");
  const detailArt = sheet.locator("[data-food-icon]");
  await expect(detailArt).toHaveCount(1);
  await expect(detailArt).toHaveAttribute("data-food-icon", illustration!);
  expect(
    await detailArt.evaluate((element) =>
      element instanceof HTMLImageElement
        ? element.getAttribute("src")
        : element.innerHTML,
    ),
  ).toBe(artwork);
  await expect(sheet.locator("header [data-food-icon]")).toHaveCount(0);
  expect(
    await detailArt.evaluate(
      (element) =>
        !(element instanceof HTMLImageElement) ||
        (element.complete && element.naturalWidth > 0),
    ),
  ).toBe(true);
  await page.screenshot({
    path: testInfo.outputPath("matching-food-detail.png"),
    fullPage: true,
  });
  await sheet.getByRole("button", { name: "Back", exact: true }).click();
  await search.fill("");
  await expect(recent).toBeVisible();
  await expect(picks).toBeVisible();
  await search.fill("no-food-zzzyyyxxx");
  const empty = page.getByRole("region", {
    name: "No foods found.",
    exact: true,
  });
  await expect(empty).toBeVisible();
  await expect(
    empty.getByRole("button", { name: "Quick add", exact: true }),
  ).toBeVisible();
  await expect(
    empty.getByRole("link", { name: "Create my food", exact: true }),
  ).toHaveAttribute("href", "/my-foods");
  await empty.getByRole("button", { name: "Quick add", exact: true }).click();
  await expect(
    page.getByLabel("Calories (kcal)", { exact: true }),
  ).toBeVisible();
});
