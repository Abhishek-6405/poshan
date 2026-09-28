/**
 * Typed API client for Poshan web and (later) mobile.
 */

import {
  APP_NAME,
  AuthTokensResponseSchema,
  CreateGoalResponseSchema,
  GoalsListResponseSchema,
  HealthResponseSchema,
  MeResponseSchema,
  OnboardingCompleteResponseSchema,
  OtpRequestResponseSchema,
  UpdateProfileResponseSchema,
  UpdateSettingsResponseSchema,
  type AuthTokensResponse,
  type CreateGoalRequest,
  type CreateGoalResponse,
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

  async refresh(): Promise<AuthApiResponse> {
    const res = await this.request("/auth/refresh", {
      method: "POST",
      body: {},
      auth: false,
    });
    const json = AuthTokensResponseSchema.omit({ refreshToken: true }).parse(
      await res.json(),
    );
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

  async updateProfile(body: UpdateProfileRequest): Promise<UpdateProfileResponse> {
    const res = await this.request("/me/profile", { method: "PATCH", body, auth: true });
    return UpdateProfileResponseSchema.parse(await res.json());
  }

  async updateSettings(body: UpdateSettingsRequest): Promise<UpdateSettingsResponse> {
    const res = await this.request("/me/settings", { method: "PATCH", body, auth: true });
    return UpdateSettingsResponseSchema.parse(await res.json());
  }

  async createGoal(body: CreateGoalRequest): Promise<CreateGoalResponse> {
    const res = await this.request("/me/goals", { method: "POST", body, auth: true });
    return CreateGoalResponseSchema.parse(await res.json());
  }

  async listGoals(): Promise<GoalsListResponse> {
    const res = await this.request("/me/goals", { method: "GET", auth: true });
    return GoalsListResponseSchema.parse(await res.json());
  }

  private async request(
    path: string,
    options: {
      method: string;
      body?: unknown;
      auth: boolean;
    },
  ): Promise<Response> {
    const headers: Record<string, string> = {
      Accept: "application/json",
    };
    if (options.body !== undefined) {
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
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      credentials: "include",
    });

    if (!res.ok) {
      let message = `Request failed (${res.status})`;
      try {
        const errJson: unknown = await res.json();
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
          message = ((errJson as { message: string[] }).message).join("; ");
        }
      } catch {
        // keep default message
      }
      throw new Error(message);
    }

    return res;
  }
}

export function createApiClient(options: ApiClientOptions): PoshanApiClient {
  return new PoshanApiClient(options);
}

export { APP_NAME };
