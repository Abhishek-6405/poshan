import { expect, test } from "@playwright/test";
import { writeFile } from "node:fs/promises";
import {
  BuddyRoomContextSchema,
  WorldStateSchema,
  GameViewSchema,
  MeResponseSchema,
  comparisonWinner,
} from "@poshan/shared";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";
import { getWhichRound } from "../apps/api/test/e2e-world-controls";

test("living buddy waves, reacts to meals, wears purchased clothes and shares a private room photo", async ({
  page,
  request,
}, testInfo) => {
  test.setTimeout(150000);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.addInitScript(() => {
    if (location.pathname === "/buddy") {
      Object.defineProperty(Math, "random", {
        configurable: true,
        value: () => 0.01,
      });
    }
  });
  const browserErrors: string[] = [];
  page.on("pageerror", (error) => browserErrors.push(error.message));
  const register = async (
    displayName: string,
    buddyType: "MANGO" | "KELA" | "SANTRA",
  ) => {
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
          buddyType,
          buddyName: `${buddyType === "MANGO" ? "Mango" : buddyType === "SANTRA" ? "Santra" : "Kela"} ji`,
        },
      },
    );
    expect(response.ok()).toBe(true);
    return { email, headers };
  };
  const owner = await register("Room Tester", "SANTRA");
  const guest = await register("Guest Tester", "KELA");
  const created = await request.post("http://localhost:3000/parivaar", {
    headers: owner.headers,
    data: { name: "Room friends" },
  });
  expect(created.ok()).toBe(true);
  const group = (await created.json()) as { inviteCode: string };
  const joined = await request.post("http://localhost:3000/parivaar/join", {
    headers: guest.headers,
    data: { code: group.inviteCode },
  });
  expect(joined.ok()).toBe(true);
  await page.goto("/login");
  await page.getByLabel("Email").fill(owner.email);
  await page.getByLabel("Password").fill("e2e-password-123");
  await page.getByRole("button", { name: "Log in", exact: true }).click();
  await expect(page).toHaveURL("/");
  const dayStart = new Date();
  dayStart.setHours(10, 0, 0, 0);
  await page.clock.setFixedTime(dayStart);
  const usePreview = true;
  await page.goto(usePreview ? "/buddy?preview3d=1" : "/buddy");
  const room = page.locator(".living-buddy-room");
  const screenshotStage = (filename: string) =>
    room.locator(".buddy-room-stage").screenshot({
      path: testInfo.outputPath(filename),
    });
  await expect(room).toHaveAttribute("data-buddy-id", "SANTRA");
  await expect(room).toHaveAttribute("data-action", "walk");
  await expect(room.getByRole("status")).toHaveText("Hi, Room Tester!");
  await expect(room).toHaveAttribute("data-room-spot", "centre", {
    timeout: 5000,
  });
  await expect(room).toHaveAttribute("data-action", "wave");
  const rendererInfo = await page.evaluate(() => {
    const reduced = matchMedia("(prefers-reduced-motion: reduce)").matches;
    let webgl2 = false;
    let webglContext: WebGL2RenderingContext | null = null;
    let rendererName = "";
    try {
      webglContext = document.createElement("canvas").getContext("webgl2");
      webgl2 = Boolean(webglContext);
      const debug = webglContext?.getExtension("WEBGL_debug_renderer_info");
      if (debug)
        rendererName = String(
          webglContext?.getParameter(debug.UNMASKED_RENDERER_WEBGL),
        );
    } catch {
      webgl2 = false;
    }
    webglContext?.getExtension("WEBGL_lose_context")?.loseContext();
    const preview =
      new URL(location.href).searchParams.get("preview3d") === "1";
    const softwareRenderer =
      /swiftshader|llvmpipe|software rasterizer|basic render driver/i.test(
        rendererName,
      );
    return {
      renderer:
        reduced || !webgl2 || (!preview && softwareRenderer) ? "svg" : "3d",
      rendererName,
      softwareRenderer,
      webgl2,
      reduced,
    };
  });
  await expect
    .poll(async () => room.getAttribute("data-renderer"), {
      timeout: 20000,
      message:
        "Orange buddy should use WebGL2 when the device supports it and reduced motion is off.",
    })
    .toBe(rendererInfo.renderer);
  const debugLine = room.getByTestId("buddy-3d-debug").first();
  await expect(debugLine).toContainText(
    `Renderer: ${rendererInfo.rendererName}`,
  );
  if (rendererInfo.renderer === "3d") {
    await expect(room.locator(".buddy-3d-canvas canvas")).toBeVisible();
    await expect(room).toHaveAttribute("data-model-load-ms", /^\d/);
    await expect(debugLine).toContainText("Buddy ID: SANTRA");
    await expect(debugLine).toContainText("3D file found: yes");
    await expect(debugLine).toContainText("3D active");
    await screenshotStage("buddy-room-webgl.png");
    const colourCount = await room
      .locator(".buddy-3d-canvas canvas")
      .evaluate((canvas: HTMLCanvasElement) => {
        const sample = document.createElement("canvas");
        sample.width = 64;
        sample.height = 64;
        const context = sample.getContext("2d")!;
        context.drawImage(canvas, 0, 0, 64, 64);
        const rgba = context.getImageData(0, 0, 64, 64).data;
        const alphaPixels = Array.from(
          { length: rgba.length / 4 },
          (_, index) => index,
        ).filter((index) => rgba[index * 4 + 3] > 16);
        const colourCount = new Set(
          alphaPixels.map(
            (index) =>
              `${rgba[index * 4]},${rgba[index * 4 + 1]},${rgba[index * 4 + 2]}`,
          ),
        ).size;
        const bounds = alphaPixels.length
          ? {
              minX: Math.min(...alphaPixels.map((index) => index % 64)),
              maxX: Math.max(...alphaPixels.map((index) => index % 64)),
              minY: Math.min(
                ...alphaPixels.map((index) => Math.floor(index / 64)),
              ),
              maxY: Math.max(
                ...alphaPixels.map((index) => Math.floor(index / 64)),
              ),
            }
          : null;
        return {
          colourCount,
          alphaPixels: alphaPixels.length,
          bounds,
          width: canvas.width,
          height: canvas.height,
        };
      });
    expect(colourCount.alphaPixels).toBeGreaterThan(20);
  } else {
    await expect(
      room.locator(".buddy-room-stage [data-room-buddy]"),
    ).toBeVisible();
    await expect(debugLine).toContainText("Buddy ID: SANTRA");
    await expect(debugLine).toContainText("3D file found: yes");
    const reason = rendererInfo.reduced
      ? "Reduced motion is enabled"
      : !rendererInfo.webgl2
        ? "WebGL2 is unavailable"
        : rendererInfo.softwareRenderer
          ? "Software renderer detected"
          : "SVG fallback:";
    await expect(debugLine).toContainText(`SVG fallback: ${reason}`);
  }
  const morning = new Date();
  morning.setHours(8, 0, 0, 0);
  await page.clock.setSystemTime(morning);
  await page.evaluate(() => {
    Object.defineProperty(Math, "random", {
      configurable: true,
      value: () => 0,
    });
  });
  await expect(room).toHaveAttribute("data-action", "stretch", {
    timeout: 12000,
  });
  await expect(room).toHaveAttribute("data-room-spot", "centre");
  await screenshotStage("buddy-room-floor-3d.png");
  const afternoon = new Date();
  afternoon.setHours(14, 0, 0, 0);
  await page.clock.setSystemTime(afternoon);
  await page.evaluate(() => {
    Object.defineProperty(Math, "random", {
      configurable: true,
      value: () => 0.01,
    });
  });
  await expect(room).toHaveAttribute("data-action", "sit", {
    timeout: 12000,
  });
  await expect(room).toHaveAttribute("data-room-spot", "sofa");
  await screenshotStage("buddy-room-sofa-3d.png");
  if (usePreview) {
    await page.goto("/buddy");
    await page.clock.setSystemTime(new Date());
    await expect(room).toHaveAttribute("data-renderer", "svg");
    await expect(room.getByTestId("buddy-3d-debug").first()).toContainText(
      "SVG fallback: Software renderer detected",
    );
    await page.reload();
    await expect(room).toHaveAttribute("data-buddy-id", "SANTRA");
  }
  await page
    .getByRole("button", { name: "Play with Santra ji", exact: true })
    .click();
  await expect(room).toHaveAttribute("data-action", /giggle|jump|high-five/);
  await screenshotStage("buddy-room-tap.png");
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
  await page.reload();
  await expect(room).toHaveAttribute("data-action", "eat", { timeout: 20000 });
  await expect(
    room.locator('.buddy-room-stage [data-food-icon="flatbread"]'),
  ).toBeVisible();
  await screenshotStage("buddy-room-meal.png");
  const before = MeResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/me", { headers: owner.headers })
    ).json(),
  );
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
  const after = MeResponseSchema.parse(
    await (
      await request.get("http://localhost:3000/me", { headers: owner.headers })
    ).json(),
  );
  expect(after.companion.xp).toBe(before.companion.xp);
  await page.reload();
  const boughtResponse = page.waitForResponse((response) =>
    response.url().endsWith("/world/shop/buy"),
  );
  await page
    .getByRole("button", { name: "Buy Green kurta", exact: true })
    .click();
  const purchased = WorldStateSchema.parse(await (await boughtResponse).json());
  expect(
    purchased.shop.find((item) => item.code === "green-kurta")?.owned,
  ).toBe(true);
  await page
    .getByRole("button", { name: "Place Green kurta", exact: true })
    .click();
  await expect(room).toHaveAttribute("data-worn", "green-kurta");
  const secondGameResponse = await request.post(
    "http://localhost:3000/world/games",
    { headers: owner.headers, data: { kind: "WHICH_MORE" } },
  );
  const secondGame = GameViewSchema.parse(await secondGameResponse.json());
  for (let round = 0; round < 10; round += 1) {
    const question = await getWhichRound(secondGame.id, round);
    const metric = question.metric === "protein" ? "protein" : "calories";
    const answer = await request.post(
      `http://localhost:3000/world/games/${secondGame.id}/answer`,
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
  const beforeRoomItem = WorldStateSchema.parse(
    await (
      await request.get("http://localhost:3000/world", {
        headers: owner.headers,
      })
    ).json(),
  );
  const wovenMat = beforeRoomItem.shop.find(
    (item) => item.code === "woven-mat",
  )!;
  const rugPurchase = await request.post(
    "http://localhost:3000/world/shop/buy",
    {
      headers: owner.headers,
      data: { itemId: wovenMat.id },
    },
  );
  expect(rugPurchase.ok()).toBe(true);
  const rugEquip = await request.patch(
    "http://localhost:3000/world/shop/equip",
    {
      headers: owner.headers,
      data: { itemId: wovenMat.id, equipped: true },
    },
  );
  expect(rugEquip.ok()).toBe(true);
  await page
    .getByRole("button", { name: "Invite a buddy", exact: true })
    .click();
  await page.getByRole("button", { name: "Kela ji", exact: true }).click();
  await expect(
    room.getByText("Kela ji is visiting!", { exact: true }),
  ).toBeVisible();
  const context = BuddyRoomContextSchema.parse(
    await (
      await request.get("http://localhost:3000/world/room", {
        headers: owner.headers,
      })
    ).json(),
  );
  expect(Object.keys(context.visitors[0]).sort()).toEqual([
    "buddyName",
    "buddyType",
    "clothes",
  ]);
  await page.getByRole("button", { name: "Photo mode", exact: true }).click();
  const photo = page.getByRole("dialog", {
    name: "Buddy room photo",
    exact: true,
  });
  await expect(photo).toBeVisible();
  const nonblank = await photo
    .locator("img")
    .evaluate((image: HTMLImageElement) => {
      if (!image.complete || image.naturalWidth === 0 || image.naturalHeight === 0)
        return 0;
      const canvas = document.createElement("canvas");
      canvas.width = 96;
      canvas.height = 68;
      const drawing = canvas.getContext("2d")!;
      drawing.drawImage(image, 0, 0, 96, 68);
      const pixels = drawing.getImageData(0, 0, 96, 68).data;
      return new Set(
        Array.from(
          { length: pixels.length / 4 },
          (_, index) =>
            `${pixels[index * 4]},${pixels[index * 4 + 1]},${pixels[index * 4 + 2]}`,
        ),
      ).size;
    });
  expect(nonblank).toBeGreaterThan(30);
  await expect(
    room.locator('.buddy-photo-source [data-plant-stage="2"]'),
  ).toHaveCount(1);
  await expect(room.locator(".buddy-photo-source foreignObject")).toHaveCount(
    0,
  );
  await page.screenshot({ path: testInfo.outputPath("buddy-room-photo.png") });
  const download = page.waitForEvent("download");
  await photo.getByRole("button", { name: "Download", exact: true }).click();
  expect((await download).suggestedFilename()).toBe("poshan-buddy-room.png");
  await page.keyboard.press("Escape");
  await expect(photo).toHaveCount(0);
  await page
    .getByRole("button", { name: "Play with Santra ji", exact: true })
    .click();
  const softwarePreview = usePreview && rendererInfo.softwareRenderer;
  const frames = softwarePreview
    ? []
    : await page.evaluate(
        () =>
          new Promise<number[]>((resolve) => {
            const samples: number[] = [];
            let previous = performance.now();
            const timeout = window.setTimeout(
              () => resolve(samples.sort((left, right) => left - right)),
              3000,
            );
            const frame = (current: number) => {
              samples.push(current - previous);
              previous = current;
              if (samples.length < 60) requestAnimationFrame(frame);
              else {
                window.clearTimeout(timeout);
                resolve(samples.sort((left, right) => left - right));
              }
            };
            requestAnimationFrame(frame);
          }),
      );
  const frameP95 = frames.length
    ? frames[Math.floor(frames.length * 0.95)]
    : null;
  const modelTransfer = await page.evaluate(async () => {
    const started = performance.now();
    const response = await fetch("/buddies/orange/orange.glb", {
      cache: "no-store",
    });
    const bytes = await response.arrayBuffer();
    return {
      milliseconds: performance.now() - started,
      bytes: bytes.byteLength,
      status: response.status,
    };
  });
  expect(modelTransfer.status).toBe(200);
  expect(modelTransfer.bytes).toBeGreaterThan(2_000_000);
  const performancePath = testInfo.outputPath("room-performance.json");
  await writeFile(
    performancePath,
    JSON.stringify(
      {
        viewport: testInfo.project.name,
        samples: frames.length,
        p95ms: frameP95,
        frameSampleUnavailable: softwarePreview,
        glbTransferMs:
          testInfo.project.name === "mobile"
            ? modelTransfer.milliseconds
            : undefined,
        glbBytes: modelTransfer.bytes,
      },
      null,
      2,
    ),
  );
  await testInfo.attach("room-frame-p95", {
    path: performancePath,
    contentType: "application/json",
  });
  if (!softwarePreview) {
    expect(frames.length).toBeGreaterThan(5);
    expect(frameP95).toBeLessThan(150);
  }
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(room).toHaveAttribute("data-motion", "reduced");
  await page
    .getByRole("button", { name: "Play with Santra ji", exact: true })
    .click();
  await expect(room).toHaveAttribute("data-action", /giggle|jump|high-five/);
  await screenshotStage("buddy-room-reduced-motion.png");
  const water = await request.post("http://localhost:3000/world/water", {
    headers: owner.headers,
    data: { amountMl: 250 },
  });
  expect(water.ok()).toBe(true);
  await page.reload();
  await expect(room).toHaveAttribute("data-action", "drink", {
    timeout: 20000,
  });
  await page.emulateMedia({ reducedMotion: "no-preference" });
  const steps = await request.put("http://localhost:3000/planning/steps", {
    headers: owner.headers,
    data: { steps: 8000 },
  });
  expect(steps.ok()).toBe(true);
  await page.reload();
  await expect(room).toHaveAttribute("data-action", "walk", { timeout: 20000 });
  await expect(room).toHaveAttribute("data-room-spot", "door");
  await expect(room).toHaveAttribute("data-room-spot", "centre", {
    timeout: 12000,
  });
  const night = new Date();
  night.setHours(23, 0, 0, 0);
  await page.clock.setSystemTime(night);
  await expect(room).toHaveAttribute("data-action", "sleep", {
    timeout: 15000,
  });
  await expect
    .poll(() =>
      room
        .locator('.buddy-room-stage [data-buddy-action="sleep"]')
        .evaluate((actor) => {
          const body = actor.getBoundingClientRect();
          const stage = actor
            .closest("svg.buddy-room-scene")!
            .getBoundingClientRect();
          return (
            body.left > stage.left + stage.width * 0.65 &&
            body.width > body.height
          );
        }),
    )
    .toBe(true);
  await screenshotStage("buddy-room-night.png");
  await page
    .getByRole("button", { name: "Play with Santra ji", exact: true })
    .click();
  await expect(room).toHaveAttribute("data-action", "stretch");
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
