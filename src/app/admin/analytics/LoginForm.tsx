"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";

// Admin password gate (used by every /admin page). Styled with the admin
// tokens from the layout; behaviour unchanged: POST /api/admin/login, then
// refresh so the page re-runs its server-side cookie check.
export default function LoginForm() {
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });
      if (res.ok) {
        router.refresh();
      } else {
        setError("Wrong password");
      }
    } catch {
      setError("Couldn't reach the server. Try again.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-ui-canvas px-4">
      <div className="w-full max-w-[340px] rounded-[10px] border border-ui-line bg-ui-surface p-6">
        <p className="flex items-baseline gap-2">
          <span className="font-serif text-[22px] font-semibold leading-none text-ui-fg">xyra</span>
          <span className="text-[13px] font-medium text-ui-muted">admin</span>
        </p>
        <form onSubmit={handleSubmit} className="mt-5 flex flex-col gap-3">
          <label className="flex flex-col gap-1.5 text-[13px] font-medium text-ui-fg-2">
            Password
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : undefined}
              className="h-9 rounded-md border border-ui-line-strong bg-ui-surface px-3 text-[14px] font-normal text-ui-fg outline-none focus:border-ui-accent"
              required
            />
          </label>
          {error && (
            <p id="login-error" className="text-[13px] text-ui-bad" role="alert">
              {error}
            </p>
          )}
          <button
            type="submit"
            disabled={loading}
            className="h-9 rounded-md bg-ui-fg text-[14px] font-medium text-ui-surface transition-colors hover:bg-ui-fg/85 disabled:opacity-50"
          >
            {loading ? "Checking…" : "Log in"}
          </button>
        </form>
      </div>
    </main>
  );
}
