"use client";

import { FormEvent, useState } from "react";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import { recordAgentLogin, recordAgentLogout } from "@/lib/agent-session";
import { PasswordInput } from "@/components/ui/password-input";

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
      await recordAgentLogout(supabase);
      await supabase.auth.signOut({ scope: "local" });
      setError("This account is disabled. Contact Admin.");
      setPending(false);
      return;
    }

    await recordAgentLogin(supabase);
    window.location.assign("/");
  }

  return (
    <form
      onSubmit={onSubmit}
      className="card w-full p-6 sm:p-8"
    >
      <h1 className="page-title">Sign in</h1>
      <p className="mt-2 text-sm text-muted">Agents can also create an account and wait for Admin approval.</p>

      <label className="field-label mt-6">
        Email
        <input
          className="input !min-h-10"
          type="email"
          autoComplete="username"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          required
        />
      </label>

      <PasswordInput
        autoComplete="current-password"
        value={password}
        onChange={(event) => setPassword(event.target.value)}
        required
      />

      {error ? (
        <p role="alert" className="mt-4 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm text-danger">{error}</p>
      ) : null}

      <button
        className="btn btn-primary mt-6 !min-h-10 w-full"
        type="submit"
        disabled={pending}
      >
        {pending ? "Signing in..." : "Sign in"}
      </button>
      <p className="mt-4 text-sm text-muted">
        New agent?{" "}
        <Link className="font-medium text-brand hover:underline" href="/signup">
          Create an account
        </Link>
      </p>
    </form>
  );
}
