import { API_URL, IS_DEMO_MODE } from "../config";
import { demoRequest } from "../demo/api";
import { DemoStorageError } from "../demo/storage";
import { useSeasonStore } from "../../store/seasonStore";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string, public details?: unknown) {
    super(message);
    this.name = "ApiError";
  }
}

async function responseFor(path: string, options?: RequestInit): Promise<Response> {
  const headers = new Headers(options?.headers);
  if (!headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_URL}${path}`, {
    ...options,
    headers,
  });
  if (!response.ok) {
    let payload: {error?: {code?: string; message?: string; details?: unknown}} = {};
    try { payload = await response.json(); } catch { /* Non-JSON proxy errors retain HTTP status. */ }
    throw new ApiError(response.status, payload?.error?.code ?? "HTTP_ERROR",
      payload?.error?.message ?? `HTTP ${response.status}: ${response.statusText}`, payload?.error?.details);
  }
  return response;
}

export async function requestJson<T>(path: string, options?: RequestInit): Promise<T> {
  let result: T;
  try {
    result = IS_DEMO_MODE ? await demoRequest<T>(path, options) : await (await responseFor(path, options)).json();
  } catch (error) {
    if (error instanceof DemoStorageError) useSeasonStore.setState({error});
    if (error instanceof Error && "status" in error && "code" in error && !(error instanceof ApiError)) {
      throw new ApiError(Number(error.status), String(error.code), error.message, "details" in error ? error.details : undefined);
    }
    throw error;
  }
  if (options?.method && !["GET", "HEAD"].includes(options.method.toUpperCase())) {
    useSeasonStore.getState().invalidateData();
  }
  return result;
}

export async function requestBlob(path: string, options?: RequestInit): Promise<Blob> {
  if (IS_DEMO_MODE) return demoRequest<Blob>(path, options);
  return (await responseFor(path, options)).blob();
}

export const withSeason = (path: string, seasonId?: string) =>
  seasonId ? `${path}${path.includes("?") ? "&" : "?"}${new URLSearchParams({seasonId})}` : path;

export const apiClient = {
  get: <T>(path: string) => requestJson<T>(path),
  post: <T>(path: string, body: unknown) => requestJson<T>(path, { method: "POST", body: JSON.stringify(body) }),
  put: <T>(path: string, body: unknown) => requestJson<T>(path, { method: "PUT", body: JSON.stringify(body) }),
  patch: <T>(path: string, body: unknown) => requestJson<T>(path, { method: "PATCH", body: JSON.stringify(body) }),
  delete: <T>(path: string) => requestJson<T>(path, { method: "DELETE" }),
};
