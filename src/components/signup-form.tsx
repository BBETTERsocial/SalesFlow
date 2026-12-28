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
      className="card w-full p-6 sm:p-8"
    >
      <h1 className="page-title">Agent signup</h1>
      <p className="mt-2 text-sm text-muted">Your account stays pending until Admin accepts it. Use a real email address.</p>

      <label className="field-label mt-6">
        Full name
        <input
          className="input !min-h-10"
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          required
        />
      </label>
      <label className="field-label mt-4">
        Email
        <input
          className="input !min-h-10"
          type="email"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>
      <label className="field-label mt-4">
        Password
        <input
          className="input !min-h-10"
          type="password"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          minLength={8}
          required
        />
      </label>

      {error ? <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">{error}</p> : null}

      <button
        className="btn btn-primary mt-6 !min-h-10 w-full"
        type="submit"
        disabled={pending}
      >
        {pending ? "Creating..." : "Create account"}
      </button>
      <p className="mt-4 text-sm text-muted">
        Already registered?{" "}
        <Link className="font-medium text-brand hover:underline" href="/login">
          Sign in
        </Link>
      </p>
    </form>
  );
}
