"use client";

import { useEffect, useState } from "react";
import { getCurrentUser, updateCurrentUser } from "@/services/auth.service";
import { getStoredUser, saveAuthUser } from "@/utils/auth-storage";

export default function SettingsPage() {
  const [name, setName] = useState(() => getStoredUser()?.name ?? "");
  const [email, setEmail] = useState(() => getStoredUser()?.email ?? "");
  const [seniorExplanations, setSeniorExplanations] = useState(
    () => getStoredUser()?.preferences?.seniorExplanations ?? true
  );
  const [synthesizeCodeFixes, setSynthesizeCodeFixes] = useState(
    () => getStoredUser()?.preferences?.synthesizeCodeFixes ?? true
  );
  const [isSaving, setIsSaving] = useState(false);
  const [savedMessage, setSavedMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    let cancelled = false;

    async function loadProfile() {
      try {
        const data = await getCurrentUser();
        if (cancelled) return;
        saveAuthUser(data.user);
        setName(data.user.name);
        setEmail(data.user.email);
        setSeniorExplanations(data.user.preferences?.seniorExplanations ?? true);
        setSynthesizeCodeFixes(
          data.user.preferences?.synthesizeCodeFixes ?? true
        );
      } catch {
        // Keep cached user values if profile refresh fails
      }
    }

    void loadProfile();
    return () => {
      cancelled = true;
    };
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setErrorMessage("");
    setSavedMessage("");
    setIsSaving(true);

    try {
      const response = await updateCurrentUser({
        name: name.trim(),
        preferences: {
          seniorExplanations,
          synthesizeCodeFixes,
        },
      });
      saveAuthUser(response.user);
      setSavedMessage(response.message || "Settings saved.");
      setTimeout(() => setSavedMessage(""), 3500);
    } catch (error) {
      setErrorMessage(
        error instanceof Error ? error.message : "Failed to save settings."
      );
    } finally {
      setIsSaving(false);
    }
  }

  return (
    <div className="max-w-3xl pb-16">
      {/* Header */}
      <div className="border-b border-[var(--ink-hairline)] pb-6">
        <div className="font-mono text-xs text-[var(--ink-faint)] flex items-center gap-1.5">
          <span className="h-1.5 w-1.5 bg-[var(--pen)] rounded-[1px]" />
          <span>Ledger Preferences</span>
        </div>

        <h1 className="mt-2 font-serif text-3xl font-normal tracking-tight text-[var(--ink)]">
          Reviewer Settings
        </h1>

        <p className="mt-1 text-xs text-[var(--ink-faint)] max-w-xl">
          Manage your editorial profile and AI proofreading annotation preferences.
        </p>
      </div>

      {savedMessage ? (
        <div className="mt-6 rounded-[2px] border border-[var(--diff-add)]/30 bg-[var(--diff-add-bg)] px-3.5 py-2 text-xs font-mono text-[var(--diff-add)]">
          {savedMessage}
        </div>
      ) : null}

      {errorMessage ? (
        <div className="mt-6 rounded-[2px] border border-[var(--pen)]/30 bg-[var(--diff-del-bg)] px-3.5 py-2 text-xs font-mono text-[var(--pen)]">
          {errorMessage}
        </div>
      ) : null}

      {/* Unified Profile & Preferences Form */}
      <form onSubmit={handleSave} className="mt-8 space-y-6">
        <div className="rounded-[4px] border border-[var(--ink-hairline)] bg-[var(--paper)] p-6">
          <h2 className="font-serif text-lg font-normal text-[var(--ink)]">
            Reviewer Profile
          </h2>
          <p className="text-xs text-[var(--ink-faint)] mt-1">
            Identifies your markups and decisions in review threads.
          </p>

          <div className="mt-5 space-y-4 text-xs">
            <div>
              <label
                htmlFor="name"
                className="mb-1.5 block font-medium text-[var(--ink)]"
              >
                Full Name
              </label>

              <input
                id="name"
                type="text"
                required
                minLength={2}
                maxLength={60}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Your name"
                className="w-full sm:max-w-md rounded-[2px] border border-[var(--ink-hairline)] bg-[var(--paper)] px-3 py-2 text-xs text-[var(--ink)] outline-none focus:border-[var(--pen)]"
              />
            </div>

            <div>
              <label
                htmlFor="email"
                className="mb-1.5 block font-medium text-[var(--ink)]"
              >
                Email Address
              </label>

              <input
                id="email"
                type="email"
                value={email}
                readOnly
                disabled
                className="w-full sm:max-w-md rounded-[2px] border border-[var(--ink-hairline)] bg-[var(--paper-dim)] px-3 py-2 text-xs text-[var(--ink-faint)] cursor-not-allowed"
              />
              <p className="mt-1 font-mono text-[10px] text-[var(--ink-faint)]">
                Account email cannot be changed here.
              </p>
            </div>
          </div>
        </div>

        {/* Proofreading Annotations Preferences */}
        <div className="rounded-[4px] border border-[var(--ink-hairline)] bg-[var(--paper)] p-6">
          <h2 className="font-serif text-lg font-normal text-[var(--ink)]">
            Proofreading Options
          </h2>
          <p className="text-xs text-[var(--ink-faint)] mt-1">
            Configure how CodeScry AI generates candidate margin notes.
          </p>

          <div className="mt-5 space-y-3 text-xs">
            <label className="flex items-start gap-3 p-3 rounded-[2px] border border-[var(--ink-hairline)] bg-[var(--paper-raised)] cursor-pointer">
              <input
                type="checkbox"
                checked={seniorExplanations}
                onChange={(e) => setSeniorExplanations(e.target.checked)}
                className="mt-0.5 accent-[var(--pen)]"
              />
              <div>
                <p className="font-medium text-[var(--ink)]">
                  Senior Developer Explanations
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-faint)]">
                  Annotate why an anti-pattern or vulnerability is dangerous, like a teacher in the margin.
                </p>
              </div>
            </label>

            <label className="flex items-start gap-3 p-3 rounded-[2px] border border-[var(--ink-hairline)] bg-[var(--paper-raised)] cursor-pointer">
              <input
                type="checkbox"
                checked={synthesizeCodeFixes}
                onChange={(e) => setSynthesizeCodeFixes(e.target.checked)}
                className="mt-0.5 accent-[var(--pen)]"
              />
              <div>
                <p className="font-medium text-[var(--ink)]">
                  Synthesize Suggested Code Fixes
                </p>
                <p className="mt-0.5 text-[11px] text-[var(--ink-faint)]">
                  Provide unified diff proposals directly within the margin card for instant endorsement.
                </p>
              </div>
            </label>
          </div>

          <div className="mt-6 border-t border-[var(--ink-hairline)] pt-4">
            <button
              type="submit"
              disabled={isSaving}
              className="rounded-[4px] bg-[var(--pen)] px-4 py-2 text-xs font-medium text-white transition hover:bg-[var(--pen-hover)] disabled:opacity-50"
            >
              {isSaving ? "Saving..." : "Save Profile & Preferences"}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
