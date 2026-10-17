import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import { LEGAL_DOCUMENT_VERSION } from "@poshan/shared";
import { uniqueEmail } from "./test-users";

test("public legal drafts, signup consent, data download and account deletion", async ({
  page,
  request,
}) => {
  await page.goto("/privacy");
  await expect(
    page.getByRole("heading", { name: "Privacy Policy" }),
  ).toBeVisible();
  await expect(page.getByText("Draft - pending legal review")).toBeVisible();
  await expect(page.locator("main")).toContainText(
    "Meal photos and service providers",
  );
  await expect(page.locator("main")).toContainText("Parivaar members");

  await page.goto("/terms");
  await expect(
    page.getByRole("heading", { name: "Terms of Service" }),
  ).toBeVisible();
  await expect(page.getByText("Draft - pending legal review")).toBeVisible();
  await expect(page.locator("main")).toContainText("not medical advice");

  const email = uniqueEmail();
  await page.goto("/signup");
  await page.getByLabel("Name").fill("Legal Rights Tester");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill("e2e-password-123");
  const checkboxes = page.getByRole("checkbox");
  await expect(checkboxes).toHaveCount(2);

  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  await checkboxes.nth(0).check();
  await page.getByRole("button", { name: "Sign up" }).click();
  await expect(page).toHaveURL(/\/signup$/);

  await checkboxes.nth(1).check();
  const registration = page.waitForResponse(
    (response) =>
      response.url().endsWith("/auth/register") &&
      response.request().method() === "POST",
  );
  await page.getByRole("button", { name: "Sign up" }).click();
  const registrationResponse = await registration;
  expect(registrationResponse.ok()).toBe(true);
  const registrationBody = registrationResponse.request().postDataJSON() as {
    legalAccepted: boolean;
    legalDocumentVersion: string;
    ageGuardianConsent: boolean;
  };
  expect(registrationBody).toMatchObject({
    legalAccepted: true,
    legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
    ageGuardianConsent: true,
  });
  const session = (await registrationResponse.json()) as {
    accessToken: string;
  };
  await expect(page).toHaveURL(/\/onboarding$/);

  const headers = { Authorization: `Bearer ${session.accessToken}` };
  const complete = await request.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers,
      data: {
        consentHealth: true,
        displayName: "Legal Rights Tester",
        dateOfBirth: "2011-04-02",
        sex: "FEMALE",
        heightCm: 155,
        weightKg: 52,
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
  expect(complete.ok(), await complete.text()).toBe(true);

  const exportedResponse = await request.get(
    "http://localhost:3000/me/export",
    { headers },
  );
  expect(exportedResponse.ok()).toBe(true);
  const exported = (await exportedResponse.json()) as {
    email: string;
    legalDocumentVersion: string;
    legalAcceptedAt: string;
    ageGuardianConsentAt: string;
  };
  expect(exported).toMatchObject({
    email,
    legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
  });
  expect(exported.legalAcceptedAt).toBeTruthy();
  expect(exported.ageGuardianConsentAt).toBeTruthy();

  await page.goto("/profile");
  await expect(
    page.getByRole("link", { name: "Privacy Policy" }),
  ).toBeVisible();
  await expect(page.getByRole("link", { name: "Terms" })).toBeVisible();
  const downloadPromise = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download my data" }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toBe("poshan-data.json");
  const downloadPath = await download.path();
  expect(downloadPath).toBeTruthy();
  const downloaded = JSON.parse(
    await readFile(downloadPath!, "utf8"),
  ) as typeof exported;
  expect(downloaded).toMatchObject({
    email,
    legalDocumentVersion: LEGAL_DOCUMENT_VERSION,
  });

  page.once("dialog", (dialog) => dialog.accept());
  await page.getByRole("button", { name: "Delete account" }).click();
  await expect(page).toHaveURL(/\/signup$/);
  const loginAfterDelete = await request.post(
    "http://localhost:3000/auth/login",
    {
      data: { email, password: "e2e-password-123" },
    },
  );
  expect(loginAfterDelete.status()).toBe(401);
});
