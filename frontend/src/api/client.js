// All calls to the FastAPI backend go through here.
// In development Vite forwards /api to http://localhost:8000 (see vite.config.js).
const BASE_URL = (import.meta.env.VITE_API_URL || "").replace(/\/$/, "");
const TOKEN_KEY = "facelogin_token";
// Face matching can take a few seconds on slow laptops, and a free hosted backend
// can need up to a minute to wake up after sleeping.
const TIMEOUT_MS = 70000;

export class ApiError extends Error {
  constructor(status, message) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

export const tokenStore = {
  get: () => {
    try {
      return localStorage.getItem(TOKEN_KEY);
    } catch {
      return null;
    }
  },
  set: (token) => {
    try {
      localStorage.setItem(TOKEN_KEY, token);
    } catch {
      /* private mode: token lives only in memory for this tab */
    }
  },
  clear: () => {
    try {
      localStorage.removeItem(TOKEN_KEY);
    } catch {
      /* ignore */
    }
  },
};

const BACKEND_DOWN = BASE_URL
  ? "Can't reach the server. If it was asleep it can take up to a minute to wake up, so try again shortly."
  : "Can't reach the backend. Make sure it's running on port 8000 (python -m uvicorn app.main:app --reload).";

async function request(path, { method = "GET", body, auth = false } = {}) {
  const headers = { Accept: "application/json" };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (auth) {
    const token = tokenStore.get();
    if (token) headers.Authorization = `Bearer ${token}`;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);

  let response;
  try {
    response = await fetch(`${BASE_URL}${path}`, {
      method,
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: controller.signal,
    });
  } catch (err) {
    if (err.name === "AbortError") throw new ApiError(0, "The server took too long to answer. It may have been waking up, so try again.");
    throw new ApiError(0, navigator.onLine === false ? "You're offline. Check your connection." : BACKEND_DOWN);
  } finally {
    clearTimeout(timer);
  }

  if (response.status === 204) return null;

  let data = null;
  const text = await response.text();
  if (text) {
    try {
      data = JSON.parse(text);
    } catch {
      data = null;
    }
  }

  if (!response.ok) {
    // Vite's proxy answers 500/502/504 with no JSON when the backend is not running
    if (!data && response.status >= 500) throw new ApiError(response.status, BACKEND_DOWN);
    const message = typeof data?.detail === "string" ? data.detail : `Request failed (${response.status}).`;
    if (response.status === 401 && auth) {
      tokenStore.clear();
      window.dispatchEvent(new Event("auth:expired"));
    }
    throw new ApiError(response.status, message);
  }
  return data;
}

export const api = {
  config: () => request("/api/config"),
  health: () => request("/api/health"),

  register: (payload) => request("/api/auth/register", { method: "POST", body: payload }),
  loginWithFace: (username, frames) =>
    request("/api/auth/login/face", { method: "POST", body: { username, frames } }),
  loginWithPassword: (username, password) =>
    request("/api/auth/login/password", { method: "POST", body: { username, password } }),

  me: () => request("/api/users/me", { auth: true }),
  activity: (limit = 20) => request(`/api/users/me/activity?limit=${limit}`, { auth: true }),
  updateFace: (password, images) =>
    request("/api/users/me/face", { method: "PUT", body: { password, images }, auth: true }),
  deleteAccount: (password) => request("/api/users/me", { method: "DELETE", body: { password }, auth: true }),
};
