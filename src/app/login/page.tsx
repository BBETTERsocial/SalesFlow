import { LoginForm } from "@/components/login-form";
import { PublicHeader } from "@/components/public-header";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ disabled?: string }>;
}) {
  const params = await searchParams;

  return (
    <>
      <PublicHeader page="login" />
      <main className="mx-auto flex min-h-screen w-full max-w-6xl items-center px-5 py-10">
        <section className="grid w-full gap-8 lg:grid-cols-[1.1fr_0.9fr]">
          <div className="rounded-[28px] border border-line bg-surface p-8 shadow-[0_20px_60px_rgba(28,36,33,0.06)] md:p-12">
            <p className="text-sm font-semibold uppercase tracking-[0.18em] text-brand">SalesFlow</p>
            <h1 className="mt-4 max-w-md font-[family-name:var(--font-display)] text-4xl leading-tight md:text-5xl">
              One customer at a time.
            </h1>
            <p className="mt-4 max-w-lg text-lg leading-8 text-muted">
              Sign in, fetch one lead, call the customer, and save the result.
            </p>
          </div>
          <LoginForm disabled={params.disabled === "1"} />
        </section>
      </main>
    </>
  );
}
