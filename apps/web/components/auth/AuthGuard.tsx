"use client";

import { type ReactNode, useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { getCurrentUser } from "@/services/auth.service";
import { clearAuthSession, saveAuthUser } from "@/utils/auth-storage";

type AuthGuardProps = {
  children: ReactNode;
};

type AuthStatus = "checking" | "authenticated" | "unauthenticated" | "error";

export function AuthGuard({ children }: AuthGuardProps) {
  const router = useRouter();
  const [status, setStatus] = useState<AuthStatus>("checking");
  const [errorMessage, setErrorMessage] = useState("");

  const verifyAuth = useCallback(async () => {
    setStatus("checking");
    setErrorMessage("");
    try {
      const data = await getCurrentUser();
      saveAuthUser(data.user);
      setStatus("authenticated");
    } catch (error) {
      const statusCode =
        typeof error === "object" && error !== null && "status" in error
          ? (error as { status?: number }).status
          : undefined;

      if (statusCode === 401 || statusCode === 403) {
        clearAuthSession();
        setStatus("unauthenticated");
        router.replace("/login");
        return;
      }

      setErrorMessage(
        error instanceof Error
          ? error.message
          : "Unable to reach authentication service."
      );
      setStatus("error");
    }
  }, [router]);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!active) return;
      await verifyAuth();
    })();
    return () => {
      active = false;
    };
  }, [verifyAuth]);

  if (status === "checking") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--paper)] px-6 text-center">
        <div>
          <div className="mx-auto h-8 w-8 animate-spin rounded-full border-2 border-[var(--pen)] border-t-transparent" />
          <p className="mt-4 font-mono text-xs uppercase tracking-wider text-[var(--ink-faint)]">
            Verifying session...
          </p>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[var(--paper)] px-6 text-center">
        <div className="max-w-sm rounded-[4px] border border-[var(--ink-hairline)] bg-[var(--paper-dim)] p-6">
          <p className="font-mono text-xs uppercase tracking-wider text-[var(--pen)]">
            Session Verification Failed
          </p>
          <p className="mt-2 text-xs text-[var(--ink-faint)]">{errorMessage}</p>
          <div className="mt-4 flex justify-center gap-3">
            <button
              type="button"
              onClick={() => void verifyAuth()}
              className="rounded-[2px] border border-[var(--ink-hairline)] bg-[var(--paper)] px-4 py-2 font-mono text-xs text-[var(--ink)] hover:border-[var(--pen)]"
            >
              Retry
            </button>
            <button
              type="button"
              onClick={() => {
                clearAuthSession();
                router.replace("/login");
              }}
              className="rounded-[2px] bg-[var(--pen)] px-4 py-2 font-mono text-xs text-white"
            >
              Sign in
            </button>
          </div>
        </div>
      </div>
    );
  }

  if (status === "unauthenticated") {
    return null;
  }

  return <>{children}</>;
}
