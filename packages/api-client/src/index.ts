/**
 * Typed API client for Poshan web and (later) mobile.
 * Endpoints will expand as modules are built.
 */

import {
  APP_NAME,
  HealthResponseSchema,
  type HealthResponse,
} from "@poshan/shared";

export type ApiClientOptions = {
  /** Base URL of the NestJS API, e.g. http://localhost:3000 */
  baseUrl: string;
  /** Optional bearer token getter */
  getAccessToken?: () => string | null | Promise<string | null>;
};

export class PoshanApiClient {
  private readonly baseUrl: string;
  private readonly getAccessToken?: ApiClientOptions["getAccessToken"];

  constructor(options: ApiClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/$/, "");
    this.getAccessToken = options.getAccessToken;
  }

  /** GET /health — used to verify API is reachable during setup. */
  async getHealth(): Promise<HealthResponse> {
    const res = await fetch(`${this.baseUrl}/health`);
    if (!res.ok) {
      throw new Error(`Health check failed: ${res.status}`);
    }
    const json: unknown = await res.json();
    return HealthResponseSchema.parse(json);
  }
}

export function createApiClient(options: ApiClientOptions): PoshanApiClient {
  return new PoshanApiClient(options);
}

export { APP_NAME };
