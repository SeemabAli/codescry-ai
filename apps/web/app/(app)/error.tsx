"use client";

import Link from "next/link";

export default function AppErrorBoundary({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6">
      <div className="max-w-md rounded-[4px] border border-[var(--pen)]/30 bg-[var(--paper-dim)] p-6 text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--pen)]">
          ■ Editorial Desk Interrupted
        </p>
        <h2 className="mt-2 font-serif text-2xl font-normal text-[var(--ink)]">
          Something went wrong
        </h2>
        <p className="mt-2 text-xs text-[var(--ink-faint)]">
          {error.message || "An unexpected error occurred while rendering this view."}
        </p>
        <div className="mt-5 flex justify-center gap-3 font-mono text-xs">
          <button
            type="button"
            onClick={reset}
            className="rounded-[3px] bg-[var(--pen)] px-4 py-2 text-white hover:bg-[var(--pen-hover)] transition"
          >
            Try Again
          </button>
          <Link
            href="/dashboard"
            className="rounded-[3px] border border-[var(--ink-hairline)] bg-[var(--paper)] px-4 py-2 text-[var(--ink)] hover:border-[var(--pen)] transition"
          >
            Return to Desk
          </Link>
        </div>
      </div>
    </div>
  );
}
