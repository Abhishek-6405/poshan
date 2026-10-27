import { expect, test } from "@playwright/test";
import {
  GameViewSchema,
  MeResponseSchema,
  comparisonWinner,
} from "@poshan/shared";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";
import { getWhichRound } from "../apps/api/test/e2e-world-controls";

test("steel thali picks, theme bests, results and a food comparison keep server rewards", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(150000);
  await page.emulateMedia({
    reducedMotion:
      testInfo.project.name === "mobile" ? "reduce" : "no-preference",
  });
  const email = uniqueEmail();
  const registered = await request.post("http://localhost:3000/auth/register", {
    data: {
      email,
      password: "e2e-password-123",
      displayName: "Khel Tester",
      ...REQUIRED_SIGNUP_CONSENT,
    },
  });
  expect(registered.ok()).toBe(true);
  const session = (await registered.json()) as { accessToken: string };
  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const onboarded = await request.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers,
      data: {
        consentHealth: true,
        displayName: "Khel Tester",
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
  const me = () =>
    request
      .get("http://localhost:3000/me", { headers })
      .then(async (response) => MeResponseSchema.parse(await response.json()));
  const before = await me();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/khel/thali");
  await expect(
    page.getByRole("button", { name: "Game sounds", exact: true }),
  ).toHaveAttribute("aria-pressed", "false");
  await page
    .getByRole("group", { name: "Thali theme", exact: true })
    .getByRole("button", { name: /South Indian/ })
    .click();
  const started = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world/games") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Start 60-second challenge", exact: true })
    .click();
  const game = GameViewSchema.parse(await (await started).json());
  expect(game.theme).toBe("SOUTH_INDIAN");
  const thali = page.getByRole("group", {
    name: "Your steel thali",
    exact: true,
  });
  await expect(thali).toBeVisible();
  await expect(page.locator(".bottom-nav")).toBeHidden();
  await expect(page.getByRole("timer")).toBeVisible();
  const card = page.getByRole("button", { name: "Add Idli", exact: true });
  await card.click();
  await expect(thali.locator('[data-food-icon="idli"]')).toBeVisible();
  await card.click();
  await expect(thali.getByText("×2", { exact: true })).toBeVisible();
  await thali.getByRole("button", { name: "Remove Idli", exact: true }).click();
  await expect(thali.locator('[data-food-icon="idli"]')).toHaveCount(0);
  await card.click();
  await expect(thali.locator(".khel-plated-food")).toHaveCSS("opacity", "1");
  await expect(page.locator(".khel-bubble")).toHaveText(
    "Your thali is taking shape.",
  );
  await page.screenshot({
    path: testInfo.outputPath("steel-thali.png"),
    fullPage: true,
  });
  const served = page.waitForResponse((response) =>
    response.url().endsWith(`/world/games/${game.id}/answer`),
  );
  await page
    .getByRole("button", { name: "Serve my thali", exact: true })
    .click();
  const result = GameViewSchema.parse(await (await served).json());
  await expect(
    page.getByRole("region", { name: "Game result", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { name: "Thali served", exact: true }),
  ).toBeVisible();
  await expect(page.getByText("Time bonus", { exact: true })).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next challenge", exact: true }),
  ).toBeVisible();
  await expect(page.locator(".khel-celebration i")).toHaveCount(
    testInfo.project.name === "mobile" ? 0 : 18,
  );
  await expect(page.locator(".khel-stars > span").last()).toHaveCSS(
    "opacity",
    "1",
  );
  await expect(page.locator(".bottom-nav")).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("thali-result.png"),
    fullPage: true,
  });
  await page.reload();
  await expect(
    page
      .getByRole("group", { name: "Thali theme", exact: true })
      .getByRole("button", {
        name: new RegExp(`South Indian.*Best score: ${result.score}`),
      }),
  ).toBeVisible();
  expect((await me()).companion.xp).toBe(before.companion.xp);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.goto("/khel/which");
  await page.getByRole("button", { name: "Game sounds", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Game sounds", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  const comparisonStarted = page.waitForResponse(
    (response) =>
      response.url().endsWith("/world/games") &&
      response.request().method() === "POST",
  );
  await page
    .getByRole("button", { name: "Play 10 rounds", exact: true })
    .click();
  const comparison = GameViewSchema.parse(
    await (await comparisonStarted).json(),
  );
  await expect(page.locator(".bottom-nav")).toBeHidden();
  await expect(page.locator(".khel-compare-card [data-food-icon]")).toHaveCount(
    2,
  );
  const pair = await getWhichRound(comparison.id, 0);
  const choice = comparisonWinner(
    pair.left[pair.metric],
    pair.right[pair.metric],
  );
  if (choice === 2)
    await page
      .getByRole("button", { name: "About the same", exact: true })
      .click();
  else
    await page
      .getByRole("button", { name: /^Choose / })
      .nth(choice)
      .click();
  await expect(page.getByText(/^Correct!/)).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Next round", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("comparison-reveal.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Next round", exact: true }).click();
  const second = await getWhichRound(comparison.id, 1);
  const secondChoice = comparisonWinner(
    second.left[second.metric],
    second.right[second.metric],
  );
  if (secondChoice === 2)
    await page
      .getByRole("button", { name: "About the same", exact: true })
      .click();
  else
    await page
      .getByRole("button", { name: /^Choose / })
      .nth(secondChoice)
      .click();
  await expect(page.locator(".khel-celebration i")).toHaveCount(18);
  await expect(page.locator(".khel-flying-coins")).toHaveCount(1);
  await page.getByRole("button", { name: "Next round", exact: true }).click();
  const third = await getWhichRound(comparison.id, 2);
  const thirdWinner = comparisonWinner(
    third.left[third.metric],
    third.right[third.metric],
  );
  const wrongChoice = (thirdWinner + 1) % 3;
  if (wrongChoice === 2)
    await page
      .getByRole("button", { name: "About the same", exact: true })
      .click();
  else
    await page
      .getByRole("button", { name: /^Choose / })
      .nth(wrongChoice)
      .click();
  await expect(
    page.locator('.khel-compare-card[data-answer="incorrect"]'),
  ).toHaveCount(2);
  await expect(page.locator(".khel-celebration")).toHaveCount(0);
  await expect(page.locator(".khel-bubble")).toHaveText(
    "Another food fact for next time!",
  );
  await page.screenshot({
    path: testInfo.outputPath("comparison-wrong.png"),
    fullPage: true,
  });
  expect((await me()).companion.xp).toBe(before.companion.xp);
});
