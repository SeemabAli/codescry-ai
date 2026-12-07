import Link from "next/link";

export default function AppNotFound() {
  return (
    <div className="flex min-h-[60vh] items-center justify-center px-6">
      <div className="max-w-md rounded-[4px] border border-[var(--ink-hairline)] bg-[var(--paper-dim)] p-6 text-center">
        <p className="font-mono text-xs uppercase tracking-wider text-[var(--ink-faint)]">
          404 · Missing Folio
        </p>
        <h2 className="mt-2 font-serif text-2xl font-normal text-[var(--ink)]">
          Page not found
        </h2>
        <p className="mt-2 text-xs text-[var(--ink-faint)]">
          The requested ledger entry or review dossier could not be located.
        </p>
        <div className="mt-5 flex justify-center gap-3 font-mono text-xs">
          <Link
            href="/dashboard"
            className="rounded-[3px] bg-[var(--pen)] px-4 py-2 text-white hover:bg-[var(--pen-hover)] transition"
          >
            Back to Dashboard
          </Link>
          <Link
            href="/reviews"
            className="rounded-[3px] border border-[var(--ink-hairline)] bg-[var(--paper)] px-4 py-2 text-[var(--ink)] hover:border-[var(--pen)] transition"
          >
            View Archives
          </Link>
        </div>
      </div>
    </div>
  );
}
