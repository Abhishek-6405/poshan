import {
  expect,
  test,
  type APIRequestContext,
  type Browser,
} from "@playwright/test";
import { readFileSync } from "node:fs";
import { REQUIRED_SIGNUP_CONSENT, uniqueEmail } from "./test-users";
import {
  getParivaarQuestRewardSummary,
  prepareParivaarQuestForTest,
  restoreParivaarQuestTestFixture,
  seedKhelScoresForTest,
} from "../apps/api/test/e2e-world-controls";

type TestUser = { email: string; id: string; accessToken: string };
const PRIVATE_HEALTH_FIELDS = new Set([
  "weightKg",
  "heightCm",
  "caloriesKcal",
  "proteinG",
  "carbsG",
  "fatG",
  "targetWeightKg",
  "weeklyRatePct",
  "energyKcal",
]);

function readPrivateValues(value: unknown, result: string[] = []): string[] {
  if (Array.isArray(value)) {
    for (const item of value) readPrivateValues(item, result);
  } else if (value && typeof value === "object") {
    for (const [key, item] of Object.entries(value)) {
      if (
        PRIVATE_HEALTH_FIELDS.has(key) &&
        ["string", "number"].includes(typeof item)
      ) {
        result.push(String(item));
      }
      readPrivateValues(item, result);
    }
  }
  return result;
}

async function createUser(
  request: APIRequestContext,
  displayName: string,
  options: { weightKg?: number; targetWeightKg?: number } = {},
): Promise<TestUser> {
  const email = uniqueEmail();
  const register = await request.post("http://localhost:3000/auth/register", {
    data: {
      email,
      password: "e2e-password-123",
      displayName,
      ...REQUIRED_SIGNUP_CONSENT,
    },
  });
  expect(register.ok()).toBe(true);
  const session = (await register.json()) as {
    accessToken: string;
    user: { id: string };
  };
  const onboarding = await request.post(
    "http://localhost:3000/onboarding/complete",
    {
      headers: { Authorization: `Bearer ${session.accessToken}` },
      data: {
        consentHealth: true,
        displayName,
        dateOfBirth: "1990-02-01",
        sex: "FEMALE",
        heightCm: 165,
        weightKg: options.weightKg ?? 68,
        activityLevel: "LIGHT",
        dietType: "VEGETARIAN",
        goalType: options.targetWeightKg ? "FAT_LOSS" : "MAINTENANCE",
        ...(options.targetWeightKg
          ? { targetWeightKg: options.targetWeightKg, weeklyRatePct: 0.5 }
          : {}),
        language: "EN",
        gentleMode: false,
        buddyType: "MANGO",
        buddyName: `${displayName} Buddy`,
      },
    },
  );
  expect(onboarding.ok()).toBe(true);
  return { email, id: session.user.id, accessToken: session.accessToken };
}

function auth(user: TestUser) {
  return { Authorization: `Bearer ${user.accessToken}` };
}

async function screenshot(page: import("@playwright/test").Page, path: string) {
  await page.evaluate(() => document.fonts.ready);
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.screenshot({ path, fullPage: true, animations: "disabled" });
}

test("Parivaar invites, privacy, limits, cheers and membership lifecycle", async ({
  browser,
  request,
}, testInfo) => {
  test.setTimeout(180_000);
  const users: TestUser[] = [];
  for (const [index, name] of [
    "Family Owner",
    "Family Link Member",
    "Family Code Member",
    "Family Four",
    "Family Five",
    "Family Six",
    "Family Seven",
    "Family Eight",
    "Family Nine",
  ].entries()) {
    users.push(
      await createUser(
        request,
        name,
        index === 0
          ? { weightKg: 74.5, targetWeightKg: 61.5 }
          : { weightKg: 68 },
      ),
    );
  }
  const [
    owner,
    linkMember,
    codeMember,
    fourth,
    fifth,
    sixth,
    seventh,
    eighth,
    ninth,
  ] = users;
  const ownerHeaders = auth(owner);
  const linkHeaders = auth(linkMember);
  const ownerGroupResponse = await request.post(
    "http://localhost:3000/parivaar",
    {
      headers: ownerHeaders,
      data: { name: "Invite Test Family" },
    },
  );
  expect(ownerGroupResponse.status()).toBe(201);
  const ownerGroup = (await ownerGroupResponse.json()) as {
    id: string;
    inviteCode: string;
  };
  const groupUrl = `http://localhost:3000/parivaar/${ownerGroup.id}`;

  const wrongCode = await request.post("http://localhost:3000/parivaar/join", {
    headers: auth(ninth),
    data: { code: "NO-SUCH-CODE" },
  });
  expect(wrongCode.status()).toBe(404);

  const linkContext = await browser.newContext({
    baseURL: "http://localhost:5173",
  });
  try {
    const linkPage = await linkContext.newPage();
    await linkPage.goto("/login");
    await linkPage.getByLabel("Email").fill(linkMember.email);
    await linkPage.getByLabel("Password").fill("e2e-password-123");
    await linkPage.getByRole("button", { name: "Log in" }).click();
    await expect(linkPage).toHaveURL("/");
    await linkPage.goto(
      `/parivaar?code=${encodeURIComponent(ownerGroup.inviteCode)}`,
    );
    await expect(linkPage.getByLabel("Invite code")).toHaveValue(
      ownerGroup.inviteCode,
    );
    await linkPage.getByRole("button", { name: "Join", exact: true }).click();
    await expect(
      linkPage.getByRole("heading", { name: "Invite Test Family" }),
    ).toBeVisible();
    await screenshot(linkPage, testInfo.outputPath("parivaar-invite-link.png"));
  } finally {
    await linkContext.close();
  }

  const codeJoin = await request.post("http://localhost:3000/parivaar/join", {
    headers: auth(codeMember),
    data: { code: ownerGroup.inviteCode.toLowerCase() },
  });
  expect(codeJoin.ok()).toBe(true);
  for (const user of [fourth, fifth, sixth, seventh, eighth]) {
    const joined = await request.post("http://localhost:3000/parivaar/join", {
      headers: auth(user),
      data: { code: ownerGroup.inviteCode },
    });
    expect(joined.ok()).toBe(true);
  }
  const groupResponse = await request.get(groupUrl, { headers: ownerHeaders });
  expect(groupResponse.ok()).toBe(true);
  const safeGroup = (await groupResponse.json()) as {
    members: {
      userId: string;
      questTicks: boolean[];
      checkInTicks: boolean[];
    }[];
    nextQuests: { code: string; votes: number }[];
  };
  expect(safeGroup.members).toHaveLength(8);
  expect(JSON.stringify(safeGroup)).not.toMatch(
    /weightKg|caloriesKcal|proteinG|carbsG|fatG|targetWeightKg|foodsEaten|macroTarget|mealLog|goals/i,
  );
  expect(
    safeGroup.members.every((member) => member.questTicks.length === 7),
  ).toBe(true);
  expect(
    safeGroup.members.every((member) => member.checkInTicks.length === 7),
  ).toBe(true);

  const ninthJoin = await request.post("http://localhost:3000/parivaar/join", {
    headers: auth(ninth),
    data: { code: ownerGroup.inviteCode },
  });
  expect(ninthJoin.status()).toBe(400);

  const groupTwo = (await (
    await request.post("http://localhost:3000/parivaar", {
      headers: ownerHeaders,
      data: { name: "Owner Group Two" },
    })
  ).json()) as { id: string; inviteCode: string };
  const groupThree = (await (
    await request.post("http://localhost:3000/parivaar", {
      headers: ownerHeaders,
      data: { name: "Owner Group Three" },
    })
  ).json()) as { id: string; inviteCode: string };
  const fourthGroup = await request.post("http://localhost:3000/parivaar", {
    headers: ownerHeaders,
    data: { name: "Owner Group Four" },
  });
  expect(fourthGroup.status()).toBe(400);

  for (const group of [groupTwo, groupThree]) {
    const joined = await request.post("http://localhost:3000/parivaar/join", {
      headers: linkHeaders,
      data: { code: group.inviteCode },
    });
    expect(joined.ok()).toBe(true);
  }
  const otherOwnedGroup = (await (
    await request.post("http://localhost:3000/parivaar", {
      headers: auth(fourth),
      data: { name: "Other Owner Group" },
    })
  ).json()) as { id: string; inviteCode: string };
  const fourthMembership = await request.post(
    "http://localhost:3000/parivaar/join",
    {
      headers: linkHeaders,
      data: { code: otherOwnedGroup.inviteCode },
    },
  );
  expect(fourthMembership.status()).toBe(400);

  const badCheer = await request.post(`${groupUrl}/cheers`, {
    headers: linkHeaders,
    data: {
      toUserId: owner.id,
      kind: "PROUD_OF_YOU",
      text: "custom free text",
    },
  });
  expect(badCheer.status()).toBe(400);
  for (let index = 0; index < 5; index += 1) {
    const cheer = await request.post(`${groupUrl}/cheers`, {
      headers: linkHeaders,
      data: { toUserId: owner.id, kind: "PROUD_OF_YOU" },
    });
    expect(cheer.status()).toBe(201);
  }
  const sixthCheer = await request.post(`${groupUrl}/cheers`, {
    headers: linkHeaders,
    data: { toUserId: owner.id, kind: "YOU_GOT_THIS" },
  });
  expect(sixthCheer.status()).toBe(400);

  const vote = await request.post(`${groupUrl}/votes`, {
    headers: linkHeaders,
    data: { questCode: "water-four-days" },
  });
  expect(vote.ok()).toBe(true);
  const votedGroup = (await vote.json()) as {
    myNextQuestVote: string;
    nextQuests: { code: string; votes: number }[];
  };
  expect(votedGroup.myNextQuestVote).toBe("water-four-days");
  expect(
    votedGroup.nextQuests.find((quest) => quest.code === "water-four-days")
      ?.votes,
  ).toBe(1);

  const ownerQuery = `?from=2026-10-01&to=2026-10-31&userId=${owner.id}`;
  const healthRoutes = [
    `/weight${ownerQuery}`,
    `/me/goals?userId=${owner.id}`,
    `/dashboard/today?userId=${owner.id}`,
    `/metabolism/history?userId=${owner.id}`,
    `/me/export?userId=${owner.id}`,
    `/me?userId=${owner.id}`,
  ];
  const [ownerResponses, memberResponses] = await Promise.all([
    Promise.all(
      healthRoutes.map((path) =>
        request.get(`http://localhost:3000${path}`, { headers: ownerHeaders }),
      ),
    ),
    Promise.all(
      healthRoutes.map((path) =>
        request.get(`http://localhost:3000${path}`, { headers: linkHeaders }),
      ),
    ),
  ]);
  const ownerBodies: unknown[] = [];
  const memberBodies: unknown[] = [];
  for (const response of ownerResponses) {
    expect(response.ok()).toBe(true);
    ownerBodies.push(await response.json());
  }
  for (const response of memberResponses) {
    expect(response.ok()).toBe(true);
    const parsed = await response.json();
    memberBodies.push(parsed);
    const body = JSON.stringify(parsed);
    expect(body).not.toContain(owner.id);
    expect(body).not.toContain(owner.email);
    expect(body).not.toContain("FAT_LOSS");
  }
  const ownerPrivateValues = readPrivateValues(ownerBodies);
  const memberPrivateValues = new Set(readPrivateValues(memberBodies));
  const ownerOnlyHealthValues = [...new Set(ownerPrivateValues)].filter(
    (value) => value !== "0" && !memberPrivateValues.has(value),
  );
  expect(ownerOnlyHealthValues).toContain("74.5");
  expect(ownerOnlyHealthValues).toContain("61.5");
  expect(ownerOnlyHealthValues.length).toBeGreaterThanOrEqual(3);
  const groupPrivacy = JSON.stringify(
    await (await request.get(groupUrl, { headers: linkHeaders })).json(),
  );
  expect(groupPrivacy).not.toMatch(
    /weightKg|caloriesKcal|proteinG|carbsG|fatG|targetWeightKg|foodsEaten|macroTarget|mealLog|goals/i,
  );

  const removed = await request.delete(`${groupUrl}/members/${eighth.id}`, {
    headers: ownerHeaders,
  });
  expect(removed.ok()).toBe(true);
  expect(
    (await request.get(groupUrl, { headers: auth(eighth) })).status(),
  ).toBe(404);
  const removedHighScores = (await (
    await request.get("http://localhost:3000/parivaar/high-scores", {
      headers: auth(eighth),
    })
  ).json()) as { scores: unknown[] };
  expect(removedHighScores.scores).toHaveLength(0);
  const left = await request.post(`${groupUrl}/leave`, {
    headers: linkHeaders,
  });
  expect(left.ok()).toBe(true);
  expect((await request.get(groupUrl, { headers: linkHeaders })).status()).toBe(
    404,
  );
  expect(
    (
      await request.get("http://localhost:3000/parivaar/high-scores", {
        headers: auth(ninth),
      })
    ).status(),
  ).toBe(200);
});

test("team quest ticks reward everyone once and Khel ranks only current-week scores", async ({
  request,
}, testInfo) => {
  test.setTimeout(90_000);
  const owner = await createUser(request, "Quest Owner");
  const member = await createUser(request, "Quest Member");
  const created = await request.post("http://localhost:3000/parivaar", {
    headers: auth(owner),
    data: { name: "Quest Family" },
  });
  expect(created.ok()).toBe(true);
  const group = (await created.json()) as { id: string; inviteCode: string };
  expect(
    (
      await request.post("http://localhost:3000/parivaar/join", {
        headers: auth(member),
        data: { code: group.inviteCode },
      })
    ).ok(),
  ).toBe(true);

  const fixture = await prepareParivaarQuestForTest(group.id, [
    owner.id,
    member.id,
  ]);
  try {
    const endpoint = `http://localhost:3000/parivaar/${group.id}`;
    const first = await request.get(endpoint, { headers: auth(owner) });
    expect(first.ok()).toBe(true);
    const firstBody = (await first.json()) as {
      quest: { completed: boolean };
      members: { questTicks: boolean[] }[];
    };
    expect(firstBody.quest.completed).toBe(true);
    expect(firstBody.members).toHaveLength(2);
    expect(
      firstBody.members.every(
        (entry) => entry.questTicks.filter(Boolean).length >= 1,
      ),
    ).toBe(true);
    expect(JSON.stringify(firstBody)).not.toMatch(
      /proteinG|waterMl|breakfastCount|progress|completedDays/i,
    );
    const beforeSecondRead = await getParivaarQuestRewardSummary(
      group.id,
      fixture.weekStart,
    );
    expect(beforeSecondRead).toMatchObject({ count: 2, amount: 200, xp: 100 });

    const second = await request.get(endpoint, { headers: auth(member) });
    expect(second.ok()).toBe(true);
    const afterSecondRead = await getParivaarQuestRewardSummary(
      group.id,
      fixture.weekStart,
    );
    expect(afterSecondRead).toEqual(beforeSecondRead);

    await seedKhelScoresForTest(owner.id);
    const scoresResponse = await request.get(
      "http://localhost:3000/parivaar/high-scores",
      {
        headers: auth(member),
      },
    );
    expect(scoresResponse.ok()).toBe(true);
    const scores = JSON.stringify(await scoresResponse.json());
    expect(scores).toContain('"score":7');
    expect(scores).not.toContain('"score":99');
    expect(scores).not.toMatch(/calories|protein|weight|foodsEaten/i);
  } finally {
    await restoreParivaarQuestTestFixture(
      [owner.id, member.id],
      fixture.originalTargetDays,
    );
  }
});

test("Home story reminders and share image use recap-only content", async ({
  browser,
  request,
}, testInfo) => {
  test.setTimeout(90_000);
  const user = await createUser(request, "Story Tester");
  const context = await browser.newContext({
    baseURL: "http://localhost:5173",
  });
  try {
    const page = await context.newPage();
    await page.goto("/login");
    await page.getByLabel("Email").fill(user.email);
    await page.getByLabel("Password").fill("e2e-password-123");
    await page.getByRole("button", { name: "Log in" }).click();
    await expect(page).toHaveURL("/");

    await page.clock.install({ time: new Date("2026-10-01T12:00:00.000Z") });
    await page.reload();
    await expect(
      page.getByText("Your month is ready", { exact: false }),
    ).toBeVisible();
    await page.clock.fastForward(4 * 24 * 60 * 60 * 1000);
    await expect(
      page.getByText("Your week is ready", { exact: false }),
    ).toBeVisible();

    await page.goto("/story/month");
    await expect(
      page.getByRole("heading", { name: "different foods on your plate" }),
    ).toBeVisible();
    await expect(page.getByTestId("food-story-different-foods")).toHaveText(
      "0",
    );
    await expect(page.getByRole("link", { name: "Month" })).toHaveAttribute(
      "aria-current",
      "page",
    );
    await expect(page.locator("main")).not.toContainText(
      /weight|body measurement|calories|macros/i,
    );
    await page.evaluate(() => {
      Object.defineProperty(navigator, "share", {
        configurable: true,
        value: undefined,
      });
      Object.defineProperty(navigator, "canShare", {
        configurable: true,
        value: undefined,
      });
      const target = window as Window & { __storyCanvasText?: string[] };
      target.__storyCanvasText = [];
      const original = CanvasRenderingContext2D.prototype.fillText;
      CanvasRenderingContext2D.prototype.fillText = function (...args) {
        target.__storyCanvasText?.push(String(args[0]));
        return original.apply(this, args);
      };
    });
    const downloadEvent = page.waitForEvent("download");
    await page.getByRole("button", { name: "Share my story" }).click();
    const download = await downloadEvent;
    expect(download.suggestedFilename()).toBe("poshan-month-food-story.png");
    const imageBytes = readFileSync((await download.path())!);
    expect([...imageBytes.subarray(0, 8)]).toEqual([
      137, 80, 78, 71, 13, 10, 26, 10,
    ]);
    const canvasText = await page.evaluate(
      () =>
        (window as Window & { __storyCanvasText?: string[] })
          .__storyCanvasText ?? [],
    );
    expect(canvasText.join(" ")).not.toMatch(
      /weight|body measurement|calories|macro|target/i,
    );
    await screenshot(page, testInfo.outputPath("food-story-month-share.png"));
  } finally {
    await context.close();
  }
});
