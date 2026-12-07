/**
 * Wax Seal Status Mark:
 * ■ Open — --ink
 * ■ Reviewed / Approved — --diff-add
 * ■ Changes requested / Failed — --pen
 */
export function WaxSealBadge({ status }: { status: string }) {
  const norm = (status || "").toLowerCase();

  if (norm === "approved") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--diff-add)]">
        <span className="text-[9px]">■</span>
        <span>Approved</span>
      </span>
    );
  }

  if (norm === "completed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--diff-add)]">
        <span className="text-[9px]">■</span>
        <span>Reviewed</span>
      </span>
    );
  }

  if (norm === "failed") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--pen)] font-medium">
        <span className="text-[9px]">■</span>
        <span>Failed</span>
      </span>
    );
  }

  if (norm === "changes requested" || norm === "rejected") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--pen)] font-medium">
        <span className="text-[9px]">■</span>
        <span>Changes requested</span>
      </span>
    );
  }

  if (norm === "max_revisions_reached") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--pen)] font-medium">
        <span className="text-[9px]">■</span>
        <span>Max revisions</span>
      </span>
    );
  }

  if (norm === "pending_approval") {
    return (
      <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink)]">
        <span className="text-[9px]">■</span>
        <span>Awaiting review</span>
      </span>
    );
  }

  return (
    <span className="inline-flex items-center gap-1.5 text-xs font-mono text-[var(--ink)]">
      <span className="text-[9px]">■</span>
      <span>Open</span>
    </span>
  );
}
