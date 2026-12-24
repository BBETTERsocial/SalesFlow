import { LoginForm } from "@/components/login-form";

export default function LoginPage() {
  return (
    <main className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-5 py-10">
      <section className="grid w-full gap-8 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="rounded-[28px] border border-line bg-surface p-8 shadow-[0_20px_60px_rgba(28,36,33,0.06)] md:p-12">
          <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand">
            SalesFlow
          </p>
          <h1 className="mt-4 max-w-md font-[family-name:var(--font-display)] text-4xl leading-tight md:text-5xl">
            One customer at a time.
          </h1>
          <p className="mt-4 max-w-lg text-lg leading-8 text-muted">
            Sign in, fetch one lead, call the customer, and save the result.
            The next lead opens only after the save is confirmed.
          </p>
          <ol className="mt-8 grid gap-3 text-sm text-ink">
            <li className="rounded-2xl border border-line bg-bg px-4 py-3">
              1. Fetch or resume your current lead
            </li>
            <li className="rounded-2xl border border-line bg-bg px-4 py-3">
              2. Call and choose a clear outcome
            </li>
            <li className="rounded-2xl border border-line bg-bg px-4 py-3">
              3. Save the remark, then take the next lead
            </li>
          </ol>
        </div>
        <LoginForm />
      </section>
    </main>
  );
}
