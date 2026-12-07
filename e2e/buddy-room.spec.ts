import { expect, test } from "@playwright/test";
import {
  WorldStateSchema,
  GameViewSchema,
  MeResponseSchema,
  comparisonWinner,
} from "@poshan/shared";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";
import { getWhichRound } from "../apps/api/test/e2e-world-controls";

test("legacy buddy bookmarks open Me and Studio with persistent outfit ownership", async ({
  page,
  request,
}) => {
  test.setTimeout(150000);
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  const register = async () => {
    const displayName = "Studio Tester";
    const email = uniqueEmail();
    const registration = await request.post(
      "http://localhost:3000/auth/register",
      {
        data: {
          email,
          password: "e2e-password-123",
          displayName,
          ...REQUIRED_SIGNUP_CONSENT,
        },
      },
    );
    expect(registration.ok()).toBe(true);
    const session = (await registration.json()) as {
      accessToken: string;
      user: { id: string };
    };
    const headers = { Authorization: `Bearer ${session.accessToken}` };
    const response = await request.post(
      "http://localhost:3000/onboarding/complete",
      {
        headers,
        data: {
          consentHealth: true,
          displayName,
          dateOfBirth: "1990-02-01",
          sex: "FEMALE",
          heightCm: 165,
          weightKg: 68,
          activityLevel: "LIGHT",
          dietType: "VEGETARIAN",
          goalType: "MAINTENANCE",
          language: "EN",
          gentleMode: false,
          buddyType: "SANTRA",
          buddyName: "Santra ji",
        },
      },
    );
    expect(response.ok()).toBe(true);
    return { email, headers };
  };
  const owner = await register();
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  await page.goto("/buddy?preview3d=1");
  await expect(page).toHaveURL(/\/profile$/);
  await expect(page.getByRole("button", { name: "Change look", exact: true })).toBeVisible();
  await expect(page.getByRole("dialog", { name: "Buddy Studio" })).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL("/");

  const asset = await page.request.get("/buddies/orange/orange.glb");
  expect(asset.ok()).toBe(true);
  expect((await asset.body()).subarray(0, 4).toString()).toBe("glTF");

  const logged = await request.post("http://localhost:3000/meals", {
    headers: owner.headers,
    data: {
      mealType: "LUNCH",
      items: [
        {
          quickAdd: true,
          name: "Roti",
          energyKcal: 180,
          proteinG: 5,
          carbsG: 30,
          fatG: 4,
        },
      ],
    },
  });
  expect(logged.ok()).toBe(true);
  const before = MeResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/me", { headers: owner.headers })
    ).json(),
  );
  for (let run = 0; run < 2; run += 1) {
    const started = await request.post("http://localhost:3000/world/games", {
      headers: owner.headers,
      data: { kind: "WHICH_MORE" },
    });
    const game = GameViewSchema.parse(await started.json());
    for (let round = 0; round < 10; round += 1) {
      const question = await getWhichRound(game.id, round);
      const metric = question.metric === "protein" ? "protein" : "calories";
      const answer = await request.post(
        `http://localhost:3000/world/games/${game.id}/answer`,
        {
          headers: owner.headers,
          data: {
            round,
            choice: comparisonWinner(
              question.left[metric],
              question.right[metric],
            ),
          },
        },
      );
      expect(answer.ok()).toBe(true);
    }
  }
  const after = MeResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/me", { headers: owner.headers })
    ).json(),
  );
  expect(after.companion.xp).toBe(before.companion.xp);

  const beforeShop = WorldStateSchema.parse(
    await (await request.get("http://localhost:3000/world", { headers: owner.headers })).json(),
  );
  const green = beforeShop.shop.find((item) => item.code === "green-kurta")!;
  expect(beforeShop.balance).toBeGreaterThanOrEqual(green.price);
  await page.goto("/buddy?preview3d=1#shop");
  const studio = page.getByRole("dialog", { name: "Buddy Studio" });
  await expect(studio.getByRole("tab", { name: "Outfit" })).toHaveAttribute("aria-selected", "true");
  await expect(page).toHaveURL(/\/profile$/);

  await studio.getByRole("button", { name: /^Green\b/ }).click();
  await studio.getByRole("button", { name: "Buy outfit", exact: true }).click();
  const boughtResponse = page.waitForResponse((response) =>
    response.url().endsWith("/world/shop/buy") && response.request().method() === "POST",
  );
  await studio.getByRole("button", { name: "Confirm purchase", exact: true }).click();
  const bought = await boughtResponse;
  expect(bought.ok()).toBe(true);
  const purchased = WorldStateSchema.parse(await bought.json());
  expect(purchased.shop.find((item) => item.id === green.id)).toMatchObject({ owned: true, equipped: false });
  expect(purchased.balance).toBe(beforeShop.balance - green.price);

  const equipResponse = page.waitForResponse((response) =>
    response.url().endsWith("/world/shop/equip") && response.request().method() === "PATCH",
  );
  await studio.getByRole("button", { name: "Equip", exact: true }).click();
  const equipped = await equipResponse;
  expect(equipped.ok()).toBe(true);
  const equipment = WorldStateSchema.parse(await equipped.json());
  expect(equipment.shop.find((item) => item.id === green.id)).toMatchObject({ owned: true, equipped: true });
  expect(equipment.balance).toBe(purchased.balance);
  const duplicate = await request.post("http://localhost:3000/world/shop/buy", {
    headers: owner.headers,
    data: { itemId: green.id },
  });
  expect(WorldStateSchema.parse(await duplicate.json()).balance).toBe(equipment.balance);

  await page.keyboard.press("Escape");
  await expect(studio).toHaveCount(0);
  await page.getByRole("button", { name: "Change look", exact: true }).click();
  await expect(studio.getByRole("button", { name: /^Green\b.*Equipped/ })).toBeVisible();
  await studio.getByRole("tab", { name: "Buddy", exact: true }).click();
  await studio.getByRole("button", { name: /^Kela\b/ }).click();
  await expect(studio.locator(".me-buddy-illustration")).toBeVisible();
  await expect(studio.getByRole("button", { name: /Santra.*Current buddy/ })).toBeVisible();
  await studio.getByRole("button", { name: "Close", exact: true }).click();
  await expect(studio).toHaveCount(0);
  await expect(page.getByRole("button", { name: "Change look", exact: true })).toBeFocused();

  const beforeSwitch = MeResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/me", { headers: owner.headers })
    ).json(),
  );
  const worldBeforeSwitch = WorldStateSchema.parse(
    await (
      await request.get("http://localhost:3000/world", {
        headers: owner.headers,
      })
    ).json(),
  );
  await page.goto("/profile");
  await page.getByRole("button", { name: "Change my buddy" }).click();
  await page.getByRole("radio", { name: /Kela/ }).click();
  const buddyUpdate = page.waitForResponse(
    (response) =>
      response.url().endsWith("/me/buddy") &&
      response.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Meet Kela ji" }).click();
  const buddyUpdateResponse = await buddyUpdate;
  expect(buddyUpdateResponse.ok()).toBe(true);
  expect((await buddyUpdateResponse.json()).companion.buddyType).toBe("KELA");
  let afterSwitch = beforeSwitch;
  await expect
    .poll(async () => {
      afterSwitch = MeResponseSchema.parse(
        await (
          await request.get("http://localhost:3000/me", {
            headers: owner.headers,
          })
        ).json(),
      );
      return afterSwitch.companion.buddyType;
    })
    .toBe("KELA");
  const worldAfterSwitch = WorldStateSchema.parse(
    await (
      await request.get("http://localhost:3000/world", {
        headers: owner.headers,
      })
    ).json(),
  );
  expect(afterSwitch.companion.buddyType).toBe("KELA");
  expect(afterSwitch.companion.xp).toBe(beforeSwitch.companion.xp);
  expect(afterSwitch.companion.stage).toBe(beforeSwitch.companion.stage);
  expect(worldAfterSwitch.balance).toBe(worldBeforeSwitch.balance);
  expect(
    worldAfterSwitch.shop
      .filter((item) => item.owned)
      .map((item) => [item.code, item.equipped])
      .sort(),
  ).toEqual(
    worldBeforeSwitch.shop
      .filter((item) => item.owned)
      .map((item) => [item.code, item.equipped])
      .sort(),
  );
  expect(browserErrors).toEqual([]);
});
