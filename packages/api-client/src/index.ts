/**
 * Typed API client for Poshan web and (later) mobile.
 */

import {
  APP_NAME,
  PlanSchema,
  PlannedMealSchema,
  LifestyleSettingsSchema,
  InsightsSchema,
  type WeeklyPlan,
  type PlannedMeal,
  type LifestyleSettings,
  type Insights,
  WorldStateSchema,
  BuddyRoomContextSchema,
  GameViewSchema,
  PhotoLoggingStatusSchema,
  PhotoScanJobSchema,
  ParivaarListSchema,
  ParivaarGroupSchema,
  FamilyHighScoresSchema,
  FoodStorySchema,
  StoryHistorySchema,
  type GameKind,
  type ThaliTheme,
  ThaliBestScoresSchema,
  type GameAnswer,
  type WorldState,
  type BuddyRoomContext,
  type GameView,
  type PhotoLoggingStatus,
  type PhotoScanResponse,
  type PhotoScanJob,
  type ParivaarList,
  type ParivaarGroup,
  type FamilyHighScores,
  type FoodStory,
  type FoodStoryPeriod,
  type ParivaarCheerKind,
  AddFavoriteResponseSchema,
  AuthTokensResponseSchema,
  BarcodeLookupResponseSchema,
  CreateGoalResponseSchema,
  FavoritesListResponseSchema,
  FoodDetailResponseSchema,
  FoodSearchResponseSchema,
  MyFoodsResponseSchema,
  FoodHistorySchema,
  type FoodHistory,
  type MyFoodInput,
  GoalsListResponseSchema,
  HealthResponseSchema,
  MeResponseSchema,
  OnboardingCompleteResponseSchema,
  OtpRequestResponseSchema,
  UpdateProfileResponseSchema,
  UpdateSettingsResponseSchema,
  UpdateBuddyResponseSchema,
  type UpdateBuddyRequest,
  DashboardTodaySchema,
  MetabolismHistoryResponseSchema,
  WeeklySummaryResponseSchema,
  type DashboardToday,
  type MetabolismHistoryResponse,
  type WeeklySummaryResponse,
  CreateWeightResponseSchema,
  DaySummarySchema,
  MealResponseSchema,
  MealsListResponseSchema,
  ParseMealTextResponseSchema,
  RecipeResponseSchema,
  RecipesListResponseSchema,
  WeightListResponseSchema,
  type CreateMealRequest,
  type CreateRecipeRequest,
  type CreateWeightRequest,
  type CreateWeightResponse,
  type DaySummary,
  type LogAgainRequest,
  type MealResponse,
  type MealsListResponse,
  type ParseMealTextResponse,
  type RecipeResponse,
  type RecipesListResponse,
  type UpdateMealRequest,
  type UpdateRecipeRequest,
  type WeightListResponse,
  type AddFavoriteResponse,
  type AuthTokensResponse,
  type BarcodeLookupResponse,
  type CreateGoalRequest,
  type CreateGoalResponse,
  type FavoritesListResponse,
  type FoodDetailResponse,
  type FoodSearchResponse,
  type GoalsListResponse,
  type GoogleLoginRequest,
  type HealthResponse,
  type LoginRequest,
  type MeResponse,
  type OnboardingCompleteRequest,
  type OnboardingCompleteResponse,
  type OtpRequest,
  type OtpRequestResponse,
  type OtpVerifyRequest,
  type RegisterRequest,
  type UpdateProfileRequest,
  type UpdateProfileResponse,
  type UpdateSettingsRequest,
  type UpdateSettingsResponse,
} from "@poshan/shared";

export type ApiClientOptions = {
  baseUrl: string;
  getAccessToken?: () => string | null | Promise<string | null>;
  setAccessToken?: (token: string | null) => void;
};

type AuthApiResponse = {
  user: AuthTokensResponse["user"];
  accessToken: string;
};

export class ApiHttpError extends Error {
  constructor(message: string, readonly status: number, readonly code?: string) {
    super(message);
  }
}

export type MealWriteRequestOptions = { idempotencyKey: string; intendedDay: string };
export type MealWriteResponse = MealResponse & { idempotencyStatus?: "created" | "replayed" };

export class MealAcknowledgementError extends Error {}

export class PoshanApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: ApiClientOptions["getAccessToken"];
  private readonly setAccessToken?: ApiClientOptions["setAccessToken"];

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.getAccessToken = options.getAccessToken;
    this.setAccessToken = options.setAccessToken;
  }

  async getHealth(): Promise<HealthResponse> {
    const res = await this.request("/health", { method: "GET", auth: false });
    return HealthResponseSchema.parse(await res.json());
  }

  async myFoods() {
    return MyFoodsResponseSchema.parse(
      await (
        await this.request("/foods/mine", { method: "GET", auth: true })
      ).json(),
    );
  }

  async saveMyFood(body: MyFoodInput, id?: string) {
    return FoodDetailResponseSchema.parse(
      await (
        await this.request(id ? `/foods/mine/${id}` : "/foods/mine", {
          method: id ? "PATCH" : "POST",
          body,
          auth: true,
        })
      ).json(),
    );
  }

  async deleteMyFood(id: string) {
    await this.request(`/foods/mine/${id}`, { method: "DELETE", auth: true });
  }

  async foodHistory(): Promise<FoodHistory> {
    return FoodHistorySchema.parse(
      await (
        await this.request("/foods/history", { method: "GET", auth: true })
      ).json(),
    );
  }

  async planningSettings(): Promise<LifestyleSettings> {
    return LifestyleSettingsSchema.parse(
      await (
        await this.request("/planning/settings", { method: "GET", auth: true })
      ).json(),
    );
  }
  async savePlanningSettings(
    body: LifestyleSettings,
  ): Promise<LifestyleSettings> {
    return LifestyleSettingsSchema.parse(
      await (
        await this.request("/planning/settings", {
          method: "PUT",
          body,
          auth: true,
        })
      ).json(),
    );
  }
  async currentPlan(): Promise<WeeklyPlan | null> {
    const body: unknown = await (
      await this.request("/planning/plan", { method: "GET", auth: true })
    ).json();
    return body === null ? null : PlanSchema.parse(body);
  }
  async generatePlan(budgetInr: number): Promise<WeeklyPlan> {
    return PlanSchema.parse(
      await (
        await this.request("/planning/plan", {
          method: "POST",
          body: { budgetInr },
          auth: true,
        })
      ).json(),
    );
  }
  async planAlternatives(
    id: string,
    day: number,
    slot: number,
  ): Promise<PlannedMeal[]> {
    const body: unknown = await (
      await this.request(`/planning/plan/${id}/alternatives`, {
        method: "POST",
        body: { day, slot },
        auth: true,
      })
    ).json();
    if (!Array.isArray(body)) throw new Error("Invalid alternatives response");
    return body.map((item: unknown) => PlannedMealSchema.parse(item));
  }
  async swapPlanMeal(
    id: string,
    day: number,
    slot: number,
    mainId: string,
  ): Promise<WeeklyPlan> {
    return PlanSchema.parse(
      await (
        await this.request(`/planning/plan/${id}/swap`, {
          method: "POST",
          body: { day, slot, mainId },
          auth: true,
        })
      ).json(),
    );
  }
  async tickPlanGrocery(
    id: string,
    index: number,
    checked: boolean,
  ): Promise<WeeklyPlan> {
    return PlanSchema.parse(
      await (
        await this.request(`/planning/plan/${id}/grocery`, {
          method: "PUT",
          body: { index, checked },
          auth: true,
        })
      ).json(),
    );
  }
  async logPlanMeal(
    id: string,
    day: number,
    slot: number,
  ): Promise<MealResponse> {
    return MealResponseSchema.parse(
      await (
        await this.request(`/planning/plan/${id}/log`, {
          method: "POST",
          body: { day, slot },
          auth: true,
        })
      ).json(),
    );
  }
  async saveFoodPrice(foodId: string, priceInr: number): Promise<void> {
    await this.request("/planning/prices", {
      method: "PUT",
      body: { foodId, priceInr },
      auth: true,
    });
  }
  async insights(): Promise<Insights> {
    return InsightsSchema.parse(
      await (
        await this.request("/planning/insights", { method: "GET", auth: true })
      ).json(),
    );
  }
  async saveSteps(steps: number): Promise<Insights> {
    return InsightsSchema.parse(
      await (
        await this.request("/planning/steps", {
          method: "PUT",
          body: { steps },
          auth: true,
        })
      ).json(),
    );
  }
  async addWaterGlass(): Promise<Insights> {
    return InsightsSchema.parse(
      await (
        await this.request("/planning/water", { method: "POST", auth: true })
      ).json(),
    );
  }

  async register(body: RegisterRequest): Promise<AuthApiResponse> {
    const res = await this.request("/auth/register", {
      method: "POST",
      body,
      auth: false,
    });
    const json = AuthTokensResponseSchema.omit({ refreshToken: true }).parse(
      await res.json(),
    );
    this.setAccessToken?.(json.accessToken);
    return json;
  }

  async login(body: LoginRequest): Promise<AuthApiResponse> {
    const res = await this.request("/auth/login", {
      method: "POST",
      body,
      auth: false,
    });
    const json = AuthTokensResponseSchema.omit({ refreshToken: true }).parse(
      await res.json(),
    );
    this.setAccessToken?.(json.accessToken);
    return json;
  }

  async loginWithGoogle(body: GoogleLoginRequest): Promise<AuthApiResponse> {
    const res = await this.request("/auth/google", {
      method: "POST",
      body,
      auth: false,
    });
    const json = AuthTokensResponseSchema.omit({ refreshToken: true }).parse(
      await res.json(),
    );
    this.setAccessToken?.(json.accessToken);
    return json;
  }

  async requestOtp(body: OtpRequest): Promise<OtpRequestResponse> {
    const res = await this.request("/auth/otp/request", {
      method: "POST",
      body,
      auth: false,
    });
    return OtpRequestResponseSchema.parse(await res.json());
  }

  async verifyOtp(body: OtpVerifyRequest): Promise<AuthApiResponse> {
    const res = await this.request("/auth/otp/verify", {
      method: "POST",
      body,
      auth: false,
    });
    const json = AuthTokensResponseSchema.omit({ refreshToken: true }).parse(
      await res.json(),
    );
    this.setAccessToken?.(json.accessToken);
    return json;
  }

  async refresh(validateSession?: (userId: string) => void): Promise<AuthApiResponse> {
    const previousToken = this.getAccessToken?.();
    const startingToken = typeof previousToken === "object" && previousToken !== null
      ? await previousToken
      : previousToken;
    const res = await this.request("/auth/refresh", {
      method: "POST",
      body: {},
      auth: false,
    });
    const json = AuthTokensResponseSchema.omit({ refreshToken: true }).parse(
      await res.json(),
    );
    // A refresh must not replace credentials installed by sign-in or cleared by sign-out.
    const currentToken = this.getAccessToken?.();
    const activeToken = typeof currentToken === "object" && currentToken !== null
      ? await currentToken
      : currentToken;
    if (activeToken !== startingToken) throw new Error("Session changed during refresh");
    validateSession?.(json.user.id);
    this.setAccessToken?.(json.accessToken);
    return json;
  }

  async logout(): Promise<void> {
    await this.request("/auth/logout", {
      method: "POST",
      body: {},
      auth: false,
    });
    this.setAccessToken?.(null);
  }

  async getMe(): Promise<MeResponse> {
    const res = await this.request("/me", { method: "GET", auth: true });
    return MeResponseSchema.parse(await res.json());
  }

  async completeOnboarding(
    body: OnboardingCompleteRequest,
  ): Promise<OnboardingCompleteResponse> {
    const res = await this.request("/onboarding/complete", {
      method: "POST",
      body,
      auth: true,
    });
    return OnboardingCompleteResponseSchema.parse(await res.json());
  }

  async updateProfile(
    body: UpdateProfileRequest,
  ): Promise<UpdateProfileResponse> {
    const res = await this.request("/me/profile", {
      method: "PATCH",
      body,
      auth: true,
    });
    return UpdateProfileResponseSchema.parse(await res.json());
  }

  async updateSettings(
    body: UpdateSettingsRequest,
  ): Promise<UpdateSettingsResponse> {
    const res = await this.request("/me/settings", {
      method: "PATCH",
      body,
      auth: true,
    });
    return UpdateSettingsResponseSchema.parse(await res.json());
  }

  async createGoal(body: CreateGoalRequest): Promise<CreateGoalResponse> {
    const res = await this.request("/me/goals", {
      method: "POST",
      body,
      auth: true,
    });
    return CreateGoalResponseSchema.parse(await res.json());
  }

  async listGoals(): Promise<GoalsListResponse> {
    const res = await this.request("/me/goals", { method: "GET", auth: true });
    return GoalsListResponseSchema.parse(await res.json());
  }

  async searchFoods(q: string, limit = 20): Promise<FoodSearchResponse> {
    const params = new URLSearchParams({ q, limit: String(limit) });
    const res = await this.request(`/foods/search?${params.toString()}`, {
      method: "GET",
      auth: true,
    });
    return FoodSearchResponseSchema.parse(await res.json());
  }

  async getFood(id: string): Promise<FoodDetailResponse> {
    const res = await this.request(`/foods/${encodeURIComponent(id)}`, {
      method: "GET",
      auth: true,
    });
    return FoodDetailResponseSchema.parse(await res.json());
  }

  async lookupBarcode(code: string): Promise<BarcodeLookupResponse> {
    const res = await this.request(
      `/foods/barcode/${encodeURIComponent(code)}`,
      {
        method: "GET",
        auth: true,
      },
    );
    return BarcodeLookupResponseSchema.parse(await res.json());
  }

  async listFavorites(): Promise<FavoritesListResponse> {
    const res = await this.request("/foods/favorites", {
      method: "GET",
      auth: true,
    });
    return FavoritesListResponseSchema.parse(await res.json());
  }

  async addFavorite(foodId: string): Promise<AddFavoriteResponse> {
    const res = await this.request("/foods/favorites", {
      method: "POST",
      body: { foodId },
      auth: true,
    });
    return AddFavoriteResponseSchema.parse(await res.json());
  }

  async removeFavorite(foodId: string): Promise<void> {
    await this.request(`/foods/favorites/${encodeURIComponent(foodId)}`, {
      method: "DELETE",
      auth: true,
    });
  }

  // --- Meals ---

  async createMeal(body: CreateMealRequest, options?: MealWriteRequestOptions): Promise<MealWriteResponse> {
    return this.writeMeal("/meals", body, options);
  }

  async getDay(date: string): Promise<DaySummary> {
    const res = await this.request(`/meals/day/${encodeURIComponent(date)}`, {
      method: "GET",
      auth: true,
    });
    return DaySummarySchema.parse(await res.json());
  }

  async listMeals(from: string, to: string): Promise<MealsListResponse> {
    const params = new URLSearchParams({ from, to });
    const res = await this.request(`/meals?${params.toString()}`, {
      method: "GET",
      auth: true,
    });
    return MealsListResponseSchema.parse(await res.json());
  }

  async updateMeal(id: string, body: UpdateMealRequest): Promise<MealResponse> {
    const res = await this.request(`/meals/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body,
      auth: true,
    });
    return MealResponseSchema.parse(await res.json());
  }

  async deleteMeal(id: string): Promise<MealResponse> {
    const res = await this.request(`/meals/${encodeURIComponent(id)}`, {
      method: "DELETE",
      auth: true,
    });
    return MealResponseSchema.parse(await res.json());
  }

  async logMealAgain(body: LogAgainRequest, options?: MealWriteRequestOptions): Promise<MealWriteResponse> {
    return this.writeMeal("/meals/log-again", body, options);
  }

  private async writeMeal(
    path: string, body: CreateMealRequest | LogAgainRequest, options?: MealWriteRequestOptions,
  ): Promise<MealWriteResponse> {
    const res = await this.request(path, {
      method: "POST",
      body,
      auth: true,
      headers: options && {
        "Idempotency-Key": options.idempotencyKey,
        "Idempotency-Local-Date": options.intendedDay,
      },
    });
    const status = options && res.headers.get("Idempotency-Status");
    if (options && status !== "created" && status !== "replayed") throw new MealAcknowledgementError();
    const meal = MealResponseSchema.parse(await res.json());
    return options && (status === "created" || status === "replayed")
      ? { ...meal, idempotencyStatus: status }
      : meal;
  }

  async parseMealText(text: string): Promise<ParseMealTextResponse> {
    const res = await this.request("/meals/parse-text", {
      method: "POST",
      body: { text },
      auth: true,
    });
    return ParseMealTextResponseSchema.parse(await res.json());
  }

  async getPhotoLoggingStatus(): Promise<PhotoLoggingStatus> {
    const res = await this.request("/ai/photo-status", {
      method: "GET",
      auth: true,
    });
    return PhotoLoggingStatusSchema.parse(await res.json());
  }

  async acceptPhotoPrivacyNotice(): Promise<PhotoLoggingStatus> {
    const res = await this.request("/ai/photo-notice", {
      method: "POST",
      body: { accepted: true },
      auth: true,
    });
    return PhotoLoggingStatusSchema.parse(await res.json());
  }

  async scanMealPhoto(photo: Blob): Promise<PhotoScanResponse> {
    let job = await this.startPhotoScan(photo);
    while (job.status !== "done" && job.status !== "failed") {
      await new Promise((resolve) => setTimeout(resolve, 2000));
      job = await this.getPhotoScan(job.scanId);
    }
    if (job.status === "failed" || !job.result)
      throw new Error(job.error ?? "Photo scan is unavailable right now.");
    return job.result;
  }

  async startPhotoScan(photo: Blob): Promise<PhotoScanJob> {
    const form = new FormData();
    form.append("photo", photo, "meal.jpg");
    const res = await this.request("/ai/meal-photo", {
      method: "POST",
      body: form,
      auth: true,
    });
    return PhotoScanJobSchema.parse(await res.json());
  }

  async getPhotoScan(scanId: string): Promise<PhotoScanJob> {
    const response = await this.request(
      `/ai/scan/${encodeURIComponent(scanId)}`,
      { method: "GET", auth: true },
    );
    return PhotoScanJobSchema.parse(await response.json());
  }

  async cancelPhotoScan(scanId: string): Promise<PhotoScanJob> {
    const response = await this.request(
      `/ai/scan/${encodeURIComponent(scanId)}`,
      { method: "DELETE", auth: true },
    );
    return PhotoScanJobSchema.parse(await response.json());
  }

  async getParivaars(): Promise<ParivaarList> {
    const res = await this.request("/parivaar", { method: "GET", auth: true });
    return ParivaarListSchema.parse(await res.json());
  }

  async createParivaar(name: string): Promise<ParivaarGroup> {
    const res = await this.request("/parivaar", {
      method: "POST",
      body: { name },
      auth: true,
    });
    return ParivaarGroupSchema.parse(await res.json());
  }

  async joinParivaar(code: string): Promise<ParivaarGroup> {
    const res = await this.request("/parivaar/join", {
      method: "POST",
      body: { code },
      auth: true,
    });
    return ParivaarGroupSchema.parse(await res.json());
  }

  async getParivaar(id: string): Promise<ParivaarGroup> {
    const res = await this.request(`/parivaar/${encodeURIComponent(id)}`, {
      method: "GET",
      auth: true,
    });
    return ParivaarGroupSchema.parse(await res.json());
  }

  async leaveParivaar(id: string): Promise<void> {
    await this.request(`/parivaar/${encodeURIComponent(id)}/leave`, {
      method: "POST",
      auth: true,
    });
  }

  async removeParivaarMember(id: string, userId: string): Promise<void> {
    await this.request(
      `/parivaar/${encodeURIComponent(id)}/members/${encodeURIComponent(userId)}`,
      { method: "DELETE", auth: true },
    );
  }

  async sendParivaarCheer(
    id: string,
    toUserId: string,
    kind: ParivaarCheerKind,
  ): Promise<{ ok: boolean; text?: string }> {
    const res = await this.request(
      `/parivaar/${encodeURIComponent(id)}/cheers`,
      {
        method: "POST",
        body: { toUserId, kind },
        auth: true,
      },
    );
    return res.json() as Promise<{ ok: boolean; text?: string }>;
  }

  async voteParivaarQuest(
    id: string,
    questCode: string,
  ): Promise<ParivaarGroup> {
    const res = await this.request(
      `/parivaar/${encodeURIComponent(id)}/votes`,
      {
        method: "POST",
        body: { questCode },
        auth: true,
      },
    );
    return ParivaarGroupSchema.parse(await res.json());
  }

  async getFamilyHighScores(): Promise<FamilyHighScores> {
    const res = await this.request("/parivaar/high-scores", {
      method: "GET",
      auth: true,
    });
    return FamilyHighScoresSchema.parse(await res.json());
  }

  async storyHistory() {
    const res = await this.request("/stories/history", {
      method: "GET",
      auth: true,
    });
    return StoryHistorySchema.parse(await res.json());
  }

  async getFoodStory(
    period: FoodStoryPeriod,
    start?: string,
  ): Promise<FoodStory> {
    const res = await this.request(
      `/stories/${period}${start ? `?start=${encodeURIComponent(start)}` : ""}`,
      {
        method: "GET",
        auth: true,
      },
    );
    return FoodStorySchema.parse(await res.json());
  }

  // --- Recipes ---

  async listRecipes(): Promise<RecipesListResponse> {
    const res = await this.request("/recipes", { method: "GET", auth: true });
    return RecipesListResponseSchema.parse(await res.json());
  }

  async getRecipe(id: string): Promise<RecipeResponse> {
    const res = await this.request(`/recipes/${encodeURIComponent(id)}`, {
      method: "GET",
      auth: true,
    });
    return RecipeResponseSchema.parse(await res.json());
  }

  async createRecipe(body: CreateRecipeRequest): Promise<RecipeResponse> {
    const res = await this.request("/recipes", {
      method: "POST",
      body,
      auth: true,
    });
    return RecipeResponseSchema.parse(await res.json());
  }

  async updateRecipe(
    id: string,
    body: UpdateRecipeRequest,
  ): Promise<RecipeResponse> {
    const res = await this.request(`/recipes/${encodeURIComponent(id)}`, {
      method: "PATCH",
      body,
      auth: true,
    });
    return RecipeResponseSchema.parse(await res.json());
  }

  async deleteRecipe(id: string): Promise<void> {
    await this.request(`/recipes/${encodeURIComponent(id)}`, {
      method: "DELETE",
      auth: true,
    });
  }

  // --- Weight ---

  async logWeight(body: CreateWeightRequest): Promise<CreateWeightResponse> {
    const res = await this.request("/weight", {
      method: "POST",
      body,
      auth: true,
    });
    return CreateWeightResponseSchema.parse(await res.json());
  }

  async listWeight(from?: string, to?: string): Promise<WeightListResponse> {
    const params = new URLSearchParams();
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    const qs = params.toString();
    const res = await this.request(`/weight${qs ? `?${qs}` : ""}`, {
      method: "GET",
      auth: true,
    });
    return WeightListResponseSchema.parse(await res.json());
  }

  async deleteWeight(id: string): Promise<void> {
    await this.request(`/weight/${encodeURIComponent(id)}`, {
      method: "DELETE",
      auth: true,
    });
  }

  async getWorld(): Promise<WorldState> {
    return WorldStateSchema.parse(
      await (
        await this.request("/world", { method: "GET", auth: true })
      ).json(),
    );
  }

  async getBuddyRoom(): Promise<BuddyRoomContext> {
    const response = await this.request("/world/room", {
      method: "GET",
      auth: true,
    });
    return BuddyRoomContextSchema.parse(await response.json());
  }
  async buyWorldItem(itemId: string): Promise<WorldState> {
    return WorldStateSchema.parse(
      await (
        await this.request("/world/shop/buy", {
          method: "POST",
          body: { itemId },
          auth: true,
        })
      ).json(),
    );
  }
  async equipWorldItem(itemId: string, equipped: boolean): Promise<WorldState> {
    return WorldStateSchema.parse(
      await (
        await this.request("/world/shop/equip", {
          method: "PATCH",
          body: { itemId, equipped },
          auth: true,
        })
      ).json(),
    );
  }
  async startAdventure(): Promise<WorldState> {
    return WorldStateSchema.parse(
      await (
        await this.request("/world/adventure", {
          method: "POST",
          body: {},
          auth: true,
        })
      ).json(),
    );
  }
  async collectAdventure(id: string): Promise<WorldState> {
    return WorldStateSchema.parse(
      await (
        await this.request(
          `/world/adventure/${encodeURIComponent(id)}/collect`,
          { method: "POST", body: {}, auth: true },
        )
      ).json(),
    );
  }
  async logWater(amountMl: number): Promise<WorldState> {
    return WorldStateSchema.parse(
      await (
        await this.request("/world/water", {
          method: "POST",
          body: { amountMl },
          auth: true,
        })
      ).json(),
    );
  }
  async startGame(kind: GameKind, theme?: ThaliTheme): Promise<GameView> {
    return GameViewSchema.parse(
      await (
        await this.request("/world/games", {
          method: "POST",
          body: { kind, theme },
          auth: true,
        })
      ).json(),
    );
  }
  async thaliBestScores() {
    return ThaliBestScoresSchema.parse(
      await (
        await this.request("/world/games/bests", { method: "GET", auth: true })
      ).json(),
    );
  }
  async getGame(id: string): Promise<GameView> {
    return GameViewSchema.parse(
      await (
        await this.request(`/world/games/${encodeURIComponent(id)}`, {
          method: "GET",
          auth: true,
        })
      ).json(),
    );
  }
  async answerGame(id: string, body: GameAnswer): Promise<GameView> {
    return GameViewSchema.parse(
      await (
        await this.request(`/world/games/${encodeURIComponent(id)}/answer`, {
          method: "POST",
          body,
          auth: true,
        })
      ).json(),
    );
  }

  async updateBuddy(body: UpdateBuddyRequest) {
    const res = await this.request("/me/buddy", {
      method: "PATCH",
      body,
      auth: true,
    });
    return UpdateBuddyResponseSchema.parse(await res.json());
  }

  async getProfileStats(): Promise<{ daysLogged: number; badges: number }> {
    const res = await this.request("/me/stats", { method: "GET", auth: true });
    return res.json() as Promise<{ daysLogged: number; badges: number }>;
  }

  async exportData(): Promise<unknown> {
    const res = await this.request("/me/export", { method: "GET", auth: true });
    return res.json() as Promise<unknown>;
  }

  async deleteAccount(): Promise<void> {
    await this.request("/me", {
      method: "DELETE",
      body: { confirm: true },
      auth: true,
    });
    this.setAccessToken?.(null);
  }

  // --- Dashboard & metabolism ---

  async getDashboard(): Promise<DashboardToday> {
    const res = await this.request("/dashboard/today", {
      method: "GET",
      auth: true,
    });
    return DashboardTodaySchema.parse(await res.json());
  }

  async getWeeklySummary(): Promise<WeeklySummaryResponse> {
    const res = await this.request("/dashboard/weekly-summary", {
      method: "GET",
      auth: true,
    });
    return WeeklySummaryResponseSchema.parse(await res.json());
  }

  async recalculateMetabolism(): Promise<WeeklySummaryResponse> {
    const res = await this.request("/metabolism/recalculate", {
      method: "POST",
      body: {},
      auth: true,
    });
    return WeeklySummaryResponseSchema.parse(await res.json());
  }

  async getMetabolismHistory(): Promise<MetabolismHistoryResponse> {
    const res = await this.request("/metabolism/history", {
      method: "GET",
      auth: true,
    });
    return MetabolismHistoryResponseSchema.parse(await res.json());
  }

  async setDayIncomplete(
    date: string,
    incomplete: boolean,
  ): Promise<DaySummary> {
    const res = await this.request(`/meals/day/${encodeURIComponent(date)}`, {
      method: "PATCH",
      body: { incomplete },
      auth: true,
    });
    return DaySummarySchema.parse(await res.json());
  }

  private async request(
    path: string,
    options: {
      method: string;
      body?: unknown;
      auth: boolean;
      headers?: Record<string, string>;
    },
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...options.headers,
    };
    const isFormData =
      typeof FormData !== "undefined" && options.body instanceof FormData;
    if (options.body !== undefined && !isFormData) {
      headers["Content-Type"] = "application/json";
    }
    if (options.auth) {
      const token = (await this.getAccessToken?.()) ?? null;
      if (token) {
        headers.Authorization = `Bearer ${token}`;
      }
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method: options.method,
      headers,
      body:
        options.body === undefined
          ? undefined
          : isFormData
            ? (options.body as FormData)
            : JSON.stringify(options.body),
      credentials: "include",
    });

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      let code: string | undefined;
      try {
        const errJson: unknown = await res.json();
        if (errJson && typeof errJson === "object" && "code" in errJson && typeof errJson.code === "string")
          code = errJson.code;
        if (
          errJson &&
          typeof errJson === "object" &&
          "message" in errJson &&
          typeof (errJson as { message: unknown }).message === "string"
        ) {
          message = (errJson as { message: string }).message;
        } else if (
          errJson &&
          typeof errJson === "object" &&
          "message" in errJson &&
          Array.isArray((errJson as { message: unknown }).message)
        ) {
          message = (errJson as { message: string[] }).message.join("; ");
        }
      } catch {
        // keep default message
      }
      throw new ApiHttpError(message, res.status, code);
    }

    return res;
  }
}

export function createApiClient(options: ApiClientOptions): PoshanApiClient {
  return new PoshanApiClient(options);
}

export { APP_NAME };
