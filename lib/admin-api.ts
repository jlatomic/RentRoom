"use client";

import { useCallback, useEffect, useState } from "react";

import { withBasePath } from "@/lib/site";

let sessionToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}

export function authorizationHeaders(): Record<string, string> {
  return sessionToken ? { Authorization: `Bearer ${sessionToken}` } : {};
}

export class ApiError extends Error {
  readonly status: number;
  readonly fields: Record<string, string>;

  constructor(status: number, message: string, fields: Record<string, string> = {}) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.fields = fields;
  }
}

type ApiBody = { error?: string; fields?: Record<string, string> };

type FetchOptions = {
  method?: "GET" | "POST" | "PUT" | "PATCH" | "DELETE";
  body?: unknown;
};

export async function apiFetch<T>(path: string, options: FetchOptions = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: "application/json", ...authorizationHeaders() };
  if (options.body !== undefined) headers["Content-Type"] = "application/json";

  const response = await fetch(withBasePath(path), {
    method: options.method ?? "GET",
    headers,
    credentials: "same-origin",
    cache: "no-store",
    body: options.body === undefined ? undefined : JSON.stringify(options.body),
  });

  if (response.status === 401) {
    window.location.replace(withBasePath("/admin/login"));
    throw new ApiError(401, "Sesión caducada. Vuelve a iniciar sesión.");
  }

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? ((await response.json().catch(() => null)) as (T & ApiBody) | null)
    : null;

  if (!response.ok) {
    const fallback =
      response.status === 413
        ? "La subida es demasiado grande. Prueba con menos fotos o con fotos más pequeñas."
        : response.status === 504
          ? "La subida ha tardado demasiado. Inténtalo de nuevo."
          : "Error inesperado.";
    throw new ApiError(response.status, payload?.error ?? fallback, payload?.fields ?? {});
  }

  if (!payload) {
    throw new ApiError(response.status, "La respuesta del servidor no es válida.");
  }
  return payload as T;
}

export async function apiUpload<T>(path: string, files: File[]): Promise<T> {
  const formData = new FormData();
  for (const file of files) formData.append("files", file);

  const response = await fetch(withBasePath(path), {
    method: "POST",
    headers: { Accept: "application/json", ...authorizationHeaders() },
    credentials: "same-origin",
    cache: "no-store",
    body: formData,
  });

  if (response.status === 401) {
    window.location.replace(withBasePath("/admin/login"));
    throw new ApiError(401, "Sesión caducada. Vuelve a iniciar sesión.");
  }

  const payload = (await response.json().catch(() => null)) as (T & ApiBody) | null;

  if (!response.ok) {
    throw new ApiError(response.status, payload?.error ?? "Error inesperado.", payload?.fields ?? {});
  }

  return payload as T;
}

export function errorMessage(error: unknown): string {
  return error instanceof Error && error.message ? error.message : "Error inesperado.";
}

type AsyncState<T> = {
  data: T | null;
  error: string | null;
  loading: boolean;
};

export function useApi<T>(path: string) {
  const [state, setState] = useState<AsyncState<T>>({ data: null, error: null, loading: true });
  const [requestId, setRequestId] = useState(0);

  useEffect(() => {
    let active = true;

    apiFetch<T>(path).then(
      (data) => {
        if (active) setState({ data, error: null, loading: false });
      },
      (error: unknown) => {
        if (active) setState({ data: null, error: errorMessage(error), loading: false });
      },
    );

    return () => {
      active = false;
    };
  }, [path, requestId]);

  const reload = useCallback(() => {
    setState((current) => ({ ...current, loading: true, error: null }));
    setRequestId((current) => current + 1);
  }, []);

  const updateData = useCallback((updater: (current: T | null) => T | null) => {
    setState((current) => ({ ...current, data: updater(current.data) }));
  }, []);

  return { ...state, reload, updateData };
}
