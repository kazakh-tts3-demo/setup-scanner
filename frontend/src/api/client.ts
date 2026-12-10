import axios from "axios";

export function getErrorMessage(err: unknown): string {
  if (axios.isAxiosError(err)) {
    return err.response?.data?.detail || err.message;
  }
  return "An unexpected error occurred";
}

function getTokenExpiry(): number | null {
  const token = localStorage.getItem("token");
  if (!token) return null;
  try {
    const payload = JSON.parse(atob(token.split(".")[1]));
    return payload.exp * 1000;
  } catch {
    return null;
  }
}

let refreshPromise: Promise<void> | null = null;

async function refreshTokenIfNeeded() {
  const expiry = getTokenExpiry();
  if (!expiry) return;
  const fiveMinutes = 5 * 60 * 1000;
  if (expiry - Date.now() > fiveMinutes) return;
  if (expiry < Date.now()) return;

  if (refreshPromise) return refreshPromise;

  refreshPromise = (async () => {
    try {
      const { data } = await axios.post("/api/auth/refresh", null, {
        headers: { Authorization: `Bearer ${localStorage.getItem("token")}` },
      });
      localStorage.setItem("token", data.access_token);
    } catch {
      // Token refresh failed, will get 401 on next request
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

const client = axios.create({
  baseURL: "/api",
  headers: {
    "Content-Type": "application/json",
  },
});

client.interceptors.request.use(async (config) => {
  await refreshTokenIfNeeded();
  const token = localStorage.getItem("token");
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  return config;
});

client.interceptors.response.use(
  (response) => response,
  (error) => {
    if (error.response?.status === 401) {
      localStorage.removeItem("token");
      localStorage.removeItem("user");
      window.location.href = "/login";
    }
    return Promise.reject(error);
  }
);

export async function downloadFile(url: string, filename: string) {
  const token = localStorage.getItem("token");
  const response = await fetch(`/api${url}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  const blob = await response.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  a.click();
  URL.revokeObjectURL(a.href);
}

export default client;
