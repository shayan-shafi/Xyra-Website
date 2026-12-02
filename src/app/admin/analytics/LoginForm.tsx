"use client";

import { useState, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Button, Input } from "../_ui";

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
            <Input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoFocus
              autoComplete="current-password"
              aria-invalid={!!error}
              aria-describedby={error ? "login-error" : undefined}
              className="h-9 px-3 font-normal"
              required
            />
          </label>
          {error && (
            <p id="login-error" className="text-[13px] text-ui-bad" role="alert">
              {error}
            </p>
          )}
          <Button type="submit" variant="primary" disabled={loading} className="h-9">
            {loading ? "Checking…" : "Log in"}
          </Button>
        </form>
      </div>
    </main>
  );
}
