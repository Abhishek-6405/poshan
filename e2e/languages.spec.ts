import { expect, test } from "@playwright/test";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";

test("Hindi and Marathi apply immediately across Home and survive logout and login", async ({
  page,
  request,
}, testInfo) => {
  const email = uniqueEmail();
  const password = "e2e-password-123";
  const registered = await request.post("http://localhost:3000/auth/register", {
    data: {
      email,
      password,
      displayName: "Language Tester",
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
        displayName: "Language Tester",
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
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await page.goto("/login");
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Today's thali" }),
  ).toBeVisible();

  for (const language of [
    {
      code: "hi",
      choice: "हिन्दी",
      thali: "आज की थाली",
      greeting: "नमस्ते,",
      log: "खाना दर्ज करें",
      quests: "आज के छोटे लक्ष्य",
      logout: "लॉग आउट करें",
      welcome: "फिर स्वागत है",
      login: "लॉग इन करें",
      legalNote: "इस पेज पर कानूनी जानकारी अंग्रेज़ी में है।",
    },
    {
      code: "mr",
      choice: "मराठी",
      thali: "आजची थाळी",
      greeting: "नमस्कार,",
      log: "जेवण नोंदवा",
      quests: "आजची छोटी उद्दिष्टे",
      logout: "लॉग आउट करा",
      welcome: "पुन्हा स्वागत",
      login: "लॉग इन करा",
      legalNote: "या पानावरची कायदेशीर माहिती इंग्रजीत आहे.",
    },
  ]) {
    await page.goto("/profile");
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith("/me/settings") &&
        response.request().method() === "PATCH",
    );
    await page
      .getByRole("button", { name: language.choice, exact: true })
      .click();
    await expect(page.locator("html")).toHaveAttribute("lang", language.code);
    expect((await saved).ok()).toBe(true);
    await expect(
      page.getByRole("button", { name: language.choice, exact: true }),
    ).toBeEnabled();
    await page.goto("/");
    await expect(
      page.getByRole("heading", { name: language.thali, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: new RegExp(language.greeting) }),
    ).toContainText("Language");
    await expect(
      page.getByRole("heading", { name: language.log, level: 2, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: language.quests, exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Today's thali" }),
    ).toHaveCount(0);
    await expect(page.locator("main")).not.toContainText("kcal left");
    await expect(page.locator("main")).not.toContainText("kcal over");
    await expect
      .poll(() =>
        page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      )
      .toBe(true);
    await page.screenshot({
      path: testInfo.outputPath(`home-${language.code}.png`),
      fullPage: true,
    });
    await page.reload();
    await expect(
      page.getByRole("heading", { name: language.thali }),
    ).toBeVisible();
    await page
      .getByRole("button", { name: language.logout, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: language.welcome }),
    ).toBeVisible();
    await expect(page.locator("html")).toHaveAttribute("lang", language.code);
    await page.getByLabel("ईमेल", { exact: true }).fill(email);
    await page.getByLabel("पासवर्ड", { exact: true }).fill(password);
    await page
      .getByRole("button", { name: language.login, exact: true })
      .click();
    await expect(
      page.getByRole("heading", { name: language.thali }),
    ).toBeVisible();
    await page.goto("/privacy");
    await expect(
      page.getByText(language.legalNote, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Privacy Policy", exact: true }),
    ).toBeVisible();
    await page.goto("/terms");
    await expect(
      page.getByText(language.legalNote, { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByRole("heading", { name: "Terms of Service", exact: true }),
    ).toBeVisible();
  }

  await page.route("**/foods/search?**", async (route) => {
    const response = await route.fetch({
      url: "http://localhost:3000/foods/search?q=roti&limit=10",
    });
    const result = (await response.json()) as {
      items: Record<string, unknown>[];
    };
    expect(result.items.length).toBeGreaterThanOrEqual(2);
    await route.fulfill({
      response,
      json: {
        ...result,
        items: [
          {
            ...result.items[0],
            nameEn: "Database English name",
            nameHi: "हिंदी डेटाबेस नाम",
            nameMr: "मराठी डेटाबेस नाव",
          },
          {
            ...result.items[1],
            nameEn: "English fallback food",
            nameHi: null,
            nameMr: null,
          },
        ],
      },
    });
  });
  await page.goto("/foods");
  await page.getByRole("searchbox").fill("roti");
  await expect(
    page.getByText("मराठी डेटाबेस नाव", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("English fallback food", { exact: true }),
  ).toBeVisible();

  await page.goto("/");
  await page.getByRole("button", { name: "लॉग आउट करा", exact: true }).click();
  await page.evaluate(() => localStorage.setItem("poshan-language", "en"));
  await page.reload();
  await page.getByLabel("Email", { exact: true }).fill(email);
  await page.getByLabel("Password", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page.getByRole("heading", { name: "आजची थाळी" })).toBeVisible();
  expect(errors).toEqual([]);
});

test("onboarding switches language before saving and opens the translated plan and Home", async ({
  page,
}) => {
  await page.goto("/signup");
  await page.getByLabel("Name", { exact: true }).fill("Onboarding Language");
  await page.getByLabel("Email", { exact: true }).fill(uniqueEmail());
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("checkbox").nth(0).check();
  await page.getByRole("checkbox").nth(1).check();
  await page.getByRole("button", { name: "Sign up", exact: true }).click();
  await page.getByRole("button", { name: /^Meet / }).click();
  const next = () =>
    page.getByRole("button", { name: "Next", exact: true }).click();
  await next();
  await page.getByRole("checkbox").check();
  await next();
  await page.getByLabel("Date of birth").fill("1995-04-12");
  await next();
  await page.getByRole("radio", { name: /^Female/ }).click();
  await next();
  await page.getByLabel("Height (cm)").fill("162");
  await next();
  await page.getByLabel("Weight (kg)").fill("68");
  await next();
  await page.getByRole("radio", { name: /Lightly active/ }).click();
  await next();
  await page.getByRole("radio", { name: /^Vegetarian/ }).click();
  await next();
  await page.getByRole("radio", { name: /Stay where I am/ }).click();
  await next();
  await page.getByRole("radio", { name: /हिन्दी/ }).click();
  await expect(
    page.getByRole("button", { name: "मेरी योजना बनाएँ" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "hi");
  await page.getByRole("radio", { name: /मराठी/ }).click();
  await expect(
    page.getByRole("button", { name: "माझा प्लॅन बनवा" }),
  ).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
  await page.getByRole("button", { name: "माझा प्लॅन बनवा" }).click();
  await expect(
    page.getByRole("heading", { name: "तुमची पहिली रोजची उद्दिष्टे" }),
  ).toBeVisible();
  await page.getByRole("button", { name: "होमवर जा" }).click();
  await expect(page.getByRole("heading", { name: "आजची थाळी" })).toBeVisible();
  await page.reload();
  await expect(page.getByRole("heading", { name: "आजची थाळी" })).toBeVisible();
});
