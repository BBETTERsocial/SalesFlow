"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";

export function SignupForm() {
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setPending(true);
    setError("");

    const response = await fetch("/api/auth/register", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        full_name: fullName.trim(),
        email: email.trim(),
        password,
      }),
    });
    const payload = (await response.json()) as { error?: string };

    if (!response.ok) {
      setError(payload.error ?? "Could not create the account.");
      setPending(false);
      return;
    }

    const supabase = createClient();
    const { error: signInError } = await supabase.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    if (signInError) {
      window.location.assign("/login");
      return;
    }

    window.location.assign("/pending");
  }

  return (
    <form
      onSubmit={onSubmit}
      className="rounded-[28px] border border-line bg-surface p-8 shadow-[0_20px_60px_rgba(28,36,33,0.06)] md:p-10"
    >
      <h2 className="font-[family-name:var(--font-display)] text-3xl">Agent signup</h2>
      <p className="mt-2 text-muted">Your account stays pending until Admin accepts it. Use a real email address.</p>

      <label className="mt-8 block text-sm font-semibold">
        Full name
        <input
          className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
        />
      </label>
      <label className="mt-4 block text-sm font-semibold">
        Email
        <input
          className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      <label className="mt-4 block text-sm font-semibold">
        Password
        <input
          className="mt-2 w-full rounded-2xl border border-line bg-white px-4 py-3"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          required
        />
      </label>

      {error ? <p className="mt-4 rounded-2xl bg-[#f8e8e6] px-4 py-3 text-sm text-danger">{error}</p> : null}

      <button
        className="mt-6 w-full rounded-2xl bg-brand px-4 py-3 font-semibold text-white disabled:opacity-60"
        type="submit"
        disabled={pending}
      >
        {pending ? "Creating..." : "Create account"}
      </button>
      <p className="mt-4 text-sm text-muted">
        Already registered?{" "}
        <Link className="font-semibold text-brand" href="/login">
          Sign in
        </Link>
      </p>
    </form>
  );
}
