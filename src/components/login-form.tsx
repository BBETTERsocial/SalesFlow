"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export function LoginForm({ disabled }: { disabled?: boolean }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(disabled ? "This account is disabled. Contact Admin." : "");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      setError("Email or password is incorrect.");
      setPending(false);
      return;
    }

    const { data: profile } = await supabase.rpc("get_session_profile");
    if (profile?.approval_status === "PENDING") {
      window.location.assign("/pending");
      return;
    }
    if (profile && profile.is_active === false) {
      await supabase.auth.signOut();
      setError("This account is disabled. Contact Admin.");
      setPending(false);
      return;
    }

    window.location.assign("/");
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-[28px] border border-line bg-surface p-8 shadow-[0_20px_60px_rgba(28,36,33,0.06)] md:p-10"
    >
      <h2 className="font-[family-name:var(--font-display)] text-3xl">Sign in</h2>
      <p className="mt-2 text-muted">Agents can also create an account and wait for Admin approval.</p>

      <label className="mt-8 block text-sm font-semibold">
        Email
        <input
          className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none ring-brand focus:ring-2"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>

      <label className="mt-4 block text-sm font-semibold">
        Password
        <input
          className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3 outline-none ring-brand focus:ring-2"
          type="password"
          autoComplete="current-password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          required
        />
      </label>

      {error ? (
        <p className="mt-4 rounded-2xl bg-[#f8e8e6] px-4 py-3 text-sm text-danger">{error}</p>
      ) : null}

      <button
        className="mt-6 w-full rounded-2xl bg-brand px-4 py-3 font-semibold text-white transition hover:bg-brand-dark disabled:opacity-60"
        type="submit"
        disabled={pending}
      >
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <p className="mt-4 text-sm text-muted">
        New agent?{" "}
        <Link className="font-semibold text-brand" href="/signup">
          Create an account
        </Link>
      </p>
    </form>
  );
}
