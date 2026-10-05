import { expect, test, type Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { uniqueEmail } from "./test-users";

async function next(page: Page) {
  await page.getByRole("button", { name: "Next" }).click();
}

test("signup, buddy, thali, logging and profile preferences", async ({
  page,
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
      animations: 'disabled',
    });
  }
  // --- Signup ---
  await page.goto("/signup");
  await page.getByLabel("Name").fill("E2E Tester");
  await page.getByLabel("Email").fill(uniqueEmail());
  await page.getByLabel("Password").fill("e2e-password-123");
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

  // --- Profile preferences persist without changing the buddy's progression ---
  await page.goto("/profile");
  await expect(page.locator("main")).toContainText("Buddy: Kela dost");
  await expect(page.getByRole("switch", { name: "Gentle mode" })).toHaveCount(
    0,
  );
  const levelBefore = await page.getByText(/^Lv \d+$/).innerText();
  await screenshot("profile");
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
  await page.goto("/khel");
  await expect(page.locator("main")).toContainText("Coming soon");
  await page.goto("/parivaar");
  await expect(page.locator("main")).toContainText("Coming soon");
  await page.goto("/profile");
  const downloadEvent = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await downloadEvent;
  const exported = readFileSync((await download.path())!, "utf8");
  expect(exported).toContain("Jamun ji");
  expect(exported).not.toContain("passwordHash");
  expect(exported).not.toContain("tokenHash");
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
