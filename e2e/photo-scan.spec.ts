import {
  expect,
  test,
  type Page,
  type APIRequestContext,
} from "@playwright/test";
import { PhotoScanJobSchema } from "@poshan/shared";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";

async function prepare(
  page: Page,
  request: APIRequestContext,
  cameraMode: "denied" | "mock" = "denied",
) {
  await page.addInitScript((mode) => {
    const getUserMedia = () => {
      if (mode === "denied")
        return Promise.reject(new DOMException("Denied", "NotAllowedError"));
      const canvas = document.createElement("canvas");
      canvas.width = 800;
      canvas.height = 600;
      canvas.getContext("2d")!.fillRect(0, 0, 800, 600);
      const stream = canvas.captureStream(10);
      const track = stream.getVideoTracks()[0];
      const testWindow = window as typeof window & {
        snaplogTorch?: boolean;
        snaplogCameraStopped?: boolean;
      };
      Object.defineProperty(track, "getCapabilities", {
        value: () => ({ torch: true }),
      });
      Object.defineProperty(track, "applyConstraints", {
        value: (constraints: { advanced: { torch: boolean }[] }) => {
          testWindow.snaplogTorch = constraints.advanced[0].torch;
          return Promise.resolve();
        },
      });
      const stop = track.stop.bind(track);
      Object.defineProperty(track, "stop", {
        value: () => {
          testWindow.snaplogCameraStopped = true;
          stop();
        },
      });
      return Promise.resolve(stream);
    };
    Object.defineProperty(navigator, "mediaDevices", {
      configurable: true,
      value: { getUserMedia },
    });
  }, cameraMode);
  const email = uniqueEmail();
  const registration = await request.post(
    "http://localhost:3000/auth/register",
    {
      data: {
        email,
        password: "e2e-password-123",
        displayName: "Scan Tester",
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
        displayName: "Scan Tester",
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
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/photo");
  await page.getByRole("button", { name: "OK", exact: true }).click();
  const png = await page.evaluate(() => {
    const canvas = document.createElement("canvas");
    canvas.width = 1000;
    canvas.height = 750;
    const context = canvas.getContext("2d")!;
    context.fillStyle = "#e8dcc8";
    context.fillRect(0, 0, 1000, 750);
    for (const [position, color] of [
      [0, "#d9a248"],
      [1, "#b97932"],
      [2, "#2f8f6f"],
    ] as const) {
      context.fillStyle = color;
      context.beginPath();
      context.ellipse(230 + position * 250, 350, 100, 110, 0, 0, Math.PI * 2);
      context.fill();
    }
    return canvas.toDataURL("image/png").split(",")[1];
  });
  return {
    headers,
    file: {
      name: "meal.png",
      mimeType: "image/png",
      buffer: Buffer.from(png, "base64"),
    },
  };
}

test("photo job shows real steps, photo, choices and editable database nutrition before logging", async ({
  page,
  request,
}, testInfo) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  const { file } = await prepare(page, request);
  await expect(
    page.getByText("Fit the whole plate in the frame", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByText("Camera access is off. Choose a photo instead.", {
      exact: true,
    }),
  ).toBeVisible();
  await expect(page.getByRole("navigation", { name: "Main menu" })).toHaveCount(
    0,
  );
  await page
    .getByRole("combobox", { name: "Meal", exact: true })
    .selectOption("DINNER");
  await page.screenshot({
    path: testInfo.outputPath("snaplog-camera.png"),
    fullPage: true,
  });
  let polls = 0;
  await page.route("**/ai/scan/*", async (route) => {
    if (route.request().method() !== "GET") return route.continue();
    const response = await route.fetch();
    const job = PhotoScanJobSchema.parse(await response.json());
    if (job.status !== "done") return route.fulfill({ response });
    const phases = [
      "finding_dishes",
      "matching_foods",
      "calculating",
      "done",
    ] as const;
    const status = phases[Math.min(polls++, phases.length - 1)];
    await route.fulfill({
      response,
      json: { ...job, status, result: status === "done" ? job.result : null },
    });
  });
  const picker = page.waitForEvent("filechooser");
  await page
    .getByRole("button", { name: "Choose from gallery", exact: true })
    .click();
  await (await picker).setFiles(file);
  await expect(
    page.getByRole("img", { name: "Your meal photo", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("list", { name: "Scanning steps" }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Search instead", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeVisible();
  await expect(page.getByTestId("photo-scan-line")).toHaveCount(0);
  const cancelBox = await page
    .getByRole("button", { name: "Cancel", exact: true })
    .boundingBox();
  expect(cancelBox!.y + cancelBox!.height).toBeLessThanOrEqual(
    page.viewportSize()!.height,
  );
  await expect(
    page.getByText("Finding dishes", { exact: true }).locator(".."),
  ).toHaveAttribute("aria-current", "step");
  await page.screenshot({
    path: testInfo.outputPath("scan-finding.png"),
    fullPage: true,
  });
  await expect(
    page
      .getByText("Matching with food database", { exact: true })
      .locator(".."),
  ).toHaveAttribute("aria-current", "step");
  await expect(
    page.getByText("Calculating nutrition", { exact: true }).locator(".."),
  ).toHaveAttribute("aria-current", "step");
  await expect(
    page.getByRole("heading", { name: "Misal", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("region", { name: "Scan results", exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("progressbar", { name: "Scan progress" }),
  ).toHaveAttribute("aria-valuenow", "100");
  await expect(page.getByRole("region", { name: "Meal total" })).toContainText(
    "Protein",
  );
  await expect(
    page.getByRole("radiogroup", { name: "Meal", exact: true }),
  ).toHaveCount(0);
  await expect(
    page.getByText("AI portion guesses can be off - adjust if needed.", {
      exact: true,
    }),
  ).toHaveCount(1);
  await expect(page.getByTestId("portion-weight").first()).toHaveText(
    "0.75 katori (bowl) (≈ 135 g)",
  );
  const misalUnit = page.getByLabel("Unit for Misal", { exact: true });
  expect((await misalUnit.boundingBox())?.width).toBeGreaterThanOrEqual(144);
  await page.getByLabel("Portion of Misal", { exact: true }).fill("1.5");
  await expect(page.getByTestId("portion-weight").first()).toHaveText(
    "1.5 katori (bowl) (≈ 270 g)",
  );
  await misalUnit.selectOption("g");
  await expect(page.getByTestId("portion-weight").first()).toHaveText(
    "1.5 g",
  );
  await misalUnit.selectOption("katori");
  await page.getByLabel("Portion of Misal", { exact: true }).fill("0.75");
  await page.getByLabel("Portion of Pav").fill("3");
  await expect(page.getByLabel("Portion of Pav")).toHaveValue("3");
  await page
    .getByRole("button", { name: "Increase Pav by one", exact: true })
    .click();
  await expect(page.getByLabel("Portion of Pav")).toHaveValue("4");
  await page.getByRole("button", { name: "Remove Onion", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Onion", exact: true }),
  ).toHaveCount(0);
  await page.getByRole("button", { name: "+ Add item", exact: true }).click();
  await page
    .getByRole("textbox", { name: "Search foods to add", exact: true })
    .fill("banana");
  await page
    .getByRole("button", { name: "Search foods to add", exact: true })
    .click();
  await page
    .getByRole("region", { name: "Add a food search" })
    .getByRole("button")
    .filter({ has: page.getByText("Banana", { exact: true }) })
    .click();
  await expect(
    page.getByRole("heading", { name: "Banana", exact: true }),
  ).toBeVisible();
  await page.screenshot({
    path: testInfo.outputPath("scan-results.png"),
    fullPage: true,
  });
  const saved = page.waitForResponse(
    (response) =>
      response.url().endsWith("/meals") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: /^Log to Dinner · .* kcal$/ }).click();
  const savedResponse = await saved;
  expect(savedResponse.ok()).toBe(true);
  expect(savedResponse.request().postDataJSON() as unknown).toMatchObject({
    mealType: "DINNER",
  });
  await expect(page).toHaveURL("/");
});

test("failed scan offers retry with the same photo and search without charging the daily allowance", async ({
  page,
  request,
}, testInfo) => {
  const { headers, file } = await prepare(page, request);
  let uploads = 0;
  await page.route("**/ai/meal-photo", async (route) => {
    uploads++;
    if (uploads === 1)
      return route.fulfill({
        status: 503,
        json: {
          message:
            "Photo scan is offline right now. You can search or type your food instead.",
        },
      });
    return route.continue();
  });
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(
    page.getByText("Sorry, I could not finish this scan.", { exact: true }),
  ).toBeVisible();
  await expect(
    page.getByRole("button", { name: "Search instead", exact: true }),
  ).toBeVisible();
  const status = await request.get("http://localhost:3000/ai/photo-status", {
    headers,
  });
  expect(
    ((await status.json()) as { scansRemaining: number }).scansRemaining,
  ).toBe(20);
  await expect(
    page.getByRole("status", { name: "Photo scans remaining", exact: true }),
  ).toContainText("20 left");
  await page.screenshot({
    path: testInfo.outputPath("scan-failure.png"),
    fullPage: true,
  });
  await page.getByRole("button", { name: "Try again", exact: true }).click();
  await expect(
    page.getByRole("heading", { name: "Misal", exact: true }),
  ).toBeVisible();
  expect(uploads).toBe(2);
  await expect(
    page.getByRole("img", { name: "Your meal photo", exact: true }),
  ).toBeVisible();
  const after = await request.get("http://localhost:3000/ai/photo-status", {
    headers,
  });
  expect(
    ((await after.json()) as { scansRemaining: number }).scansRemaining,
  ).toBe(19);
});

test("live camera shutter captures, supported flash toggles, and camera tracks stop", async ({
  page,
  request,
}) => {
  await prepare(page, request, "mock");
  await expect
    .poll(() =>
      page
        .getByLabel("Camera preview")
        .evaluate((element) => (element as HTMLVideoElement).videoWidth),
    )
    .toBeGreaterThan(0);
  await page.getByRole("button", { name: "Flash", exact: true }).click();
  await expect(
    page.getByRole("button", { name: "Flash", exact: true }),
  ).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "Take photo", exact: true }).click();
  await expect(
    page.getByRole("region", { name: "Scan results", exact: true }),
  ).toBeVisible();
  expect(
    await page.evaluate(
      () =>
        (window as typeof window & { snaplogCameraStopped?: boolean })
          .snaplogCameraStopped,
    ),
  ).toBe(true);
});

test("cancel clears the chosen photo and search stays available during a pending scan", async ({
  page,
  request,
}) => {
  const { file } = await prepare(page, request);
  const scanId = "22222222-2222-4222-8222-222222222222";
  await page.route("**/ai/meal-photo", (route) =>
    route.fulfill({
      status: 202,
      json: { scanId, status: "queued", result: null, error: null },
    }),
  );
  await page.route("**/ai/scan/*", async (route) => {
    await route.fulfill({
      status: 200,
      json: {
        scanId,
        status:
          route.request().method() === "DELETE" ? "failed" : "finding_dishes",
        result: null,
        error: null,
      },
    });
  });
  await page.locator("input[type=file]").setInputFiles(file);
  await expect(
    page.getByRole("button", { name: "Cancel", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await expect(
    page.getByRole("img", { name: "Your meal photo", exact: true }),
  ).toHaveCount(0);
  await page.locator("input[type=file]").setInputFiles(file);
  await page
    .getByRole("button", { name: "Search instead", exact: true })
    .click();
  await expect(page).toHaveURL(/\/foods$/);
});
