import type { AuthUser } from "@/types/auth";

const AUTH_USER_KEY = "codescry_user";
const LEGACY_TOKEN_KEY = "codescry_token";

/**
 * Stores only non-sensitive user profile metadata for instant UI display.
 * Authentication tokens are managed exclusively via HttpOnly cookies set by apps/api.
 */
export function saveAuthUser(user: AuthUser) {
  if (typeof window === "undefined") return;

  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.setItem(AUTH_USER_KEY, JSON.stringify(user));
}

export function getStoredUser(): AuthUser | null {
  if (typeof window === "undefined") return null;

  const user = localStorage.getItem(AUTH_USER_KEY);
  if (!user) return null;

  try {
    return JSON.parse(user) as AuthUser;
  } catch {
    return null;
  }
}

export function clearAuthSession() {
  if (typeof window === "undefined") return;

  localStorage.removeItem(LEGACY_TOKEN_KEY);
  localStorage.removeItem(AUTH_USER_KEY);
}
