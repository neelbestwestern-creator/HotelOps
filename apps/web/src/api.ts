import type { components } from "../../../packages/contracts/api";

export type Property = components["schemas"]["PropertyOutput"];
export type Me = components["schemas"]["MeOutput"];
export class ApiError extends Error {
  constructor(
    public status: number,
    message = `Request failed: ${status}`,
  ) {
    super(message);
  }
}

export type Page<T> = {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
};

export async function listAll<T>(path: string): Promise<T[]> {
  const results: T[] = [];
  for (let page = 1; ; page++) {
    const data = await get<Page<T>>(
      `${path}${path.includes("?") ? "&" : "?"}page=${page}`,
    );
    results.push(...data.results);
    if (!data.next) return results;
    if (page >= 100) throw new Error("Too many records. Narrow the selection.");
  }
}

export async function upload<T>(path: string, form: FormData): Promise<T> {
  let result = await fetch(`/api/v1/${path}`, {
    method: "POST",
    credentials: "same-origin",
    headers: { "X-CSRFToken": await csrf() },
    body: form,
  });
  if (result.status === 401) {
    await refreshAcrossTabs();
    result = await fetch(`/api/v1/${path}`, {
      method: "POST",
      credentials: "same-origin",
      headers: { "X-CSRFToken": await csrf() },
      body: form,
    });
  }
  if (!result.ok) {
    const error = await result.json().catch(() => ({}));
    throw new ApiError(
      result.status,
      typeof error.detail === "string"
        ? error.detail
        : Object.values(error).flat().join(" ") || "Upload failed",
    );
  }
  return result.json();
}

export async function download(path: string, filename: string): Promise<void> {
  let result = await fetch(`/api/v1/${path}`, { credentials: "same-origin" });
  if (result.status === 401) {
    await refreshAcrossTabs();
    result = await fetch(`/api/v1/${path}`, { credentials: "same-origin" });
  }
  if (!result.ok) throw new ApiError(result.status);
  const url = URL.createObjectURL(await result.blob());
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function write<T>(
  path: string,
  body: unknown,
  method = "POST",
  retry = true,
): Promise<T> {
  const result = await fetch(`/api/v1/${path}`, {
    method,
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": await csrf(),
    },
    body: JSON.stringify(body),
  });
  if (result.status === 401 && retry) {
    refreshing ??= refreshAcrossTabs().finally(() => {
      refreshing = null;
    });
    await refreshing;
    return write<T>(path, body, method, false);
  }
  if (!result.ok) {
    const data = await result.json().catch(() => ({}));
    const detail =
      typeof data.detail === "string"
        ? data.detail
        : Object.values(data).flat().join(" ");
    throw new ApiError(
      result.status,
      detail || `Request failed: ${result.status}`,
    );
  }
  return result.status === 204 ? (undefined as T) : result.json();
}
let refreshing: Promise<void> | null = null;

async function refreshAcrossTabs(): Promise<void> {
  // Shared cookies require refresh rotation to be serialized across hotel tabs.
  if (navigator.locks) {
    await navigator.locks.request("hotelops-token-refresh", () =>
      auth("refresh"),
    );
  } else {
    await auth("refresh");
  }
}

async function csrf(): Promise<string> {
  const result = await fetch("/api/v1/auth/csrf/", {
    credentials: "same-origin",
    cache: "no-store",
  });
  if (!result.ok) throw new ApiError(result.status);
  return (await result.json()).csrfToken;
}

export async function auth(
  action: "login" | "logout" | "refresh",
  body?: unknown,
): Promise<void> {
  const result = await fetch(`/api/v1/auth/${action}/`, {
    method: "POST",
    credentials: "same-origin",
    headers: {
      "Content-Type": "application/json",
      "X-CSRFToken": await csrf(),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!result.ok) throw new ApiError(result.status);
}

export async function get<T>(
  path: string,
  retry = true,
  signal?: AbortSignal,
): Promise<T> {
  const result = await fetch(`/api/v1/${path}`, {
    credentials: "same-origin",
    cache: "no-store",
    signal,
  });
  if (result.status === 401 && retry) {
    refreshing ??= refreshAcrossTabs().finally(() => {
      refreshing = null;
    });
    await refreshing;
    return get<T>(path, false, signal);
  }
  if (!result.ok) throw new ApiError(result.status);
  return result.json();
}
