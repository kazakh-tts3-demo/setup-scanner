import { useState, useCallback, useEffect } from "react";
import client from "../api/client";
import type { User } from "../api/types";

interface TokenResponse {
  access_token: string;
  token_type: string;
}

export function useAuth() {
  const [user, setUser] = useState<User | null>(() => {
    const stored = localStorage.getItem("user");
    return stored ? JSON.parse(stored) : null;
  });

  const [isAuthenticated, setIsAuthenticated] = useState<boolean>(
    () => !!localStorage.getItem("token")
  );

  useEffect(() => {
    const token = localStorage.getItem("token");
    setIsAuthenticated(!!token);
  }, []);

  const fetchUser = async () => {
    try {
      const { data } = await client.get<User>("/auth/me");
      localStorage.setItem("user", JSON.stringify(data));
      setUser(data);
      return data;
    } catch {
      return null;
    }
  };

  const login = useCallback(async (email: string, password: string) => {
    const { data } = await client.post<TokenResponse>("/auth/login", {
      email,
      password,
    });
    localStorage.setItem("token", data.access_token);
    setIsAuthenticated(true);
    return await fetchUser();
  }, []);

  const register = useCallback(async (email: string, password: string) => {
    const { data } = await client.post<TokenResponse>("/auth/register", {
      email,
      password,
    });
    localStorage.setItem("token", data.access_token);
    setIsAuthenticated(true);
    return await fetchUser();
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    setUser(null);
    setIsAuthenticated(false);
  }, []);

  return { user, isAuthenticated, login, register, logout };
}
