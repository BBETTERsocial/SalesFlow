import { LoginForm } from "@/components/login-form";
import { PublicHeader } from "@/components/public-header";

export const metadata = { title: "Sign in | SalesFlow" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ disabled?: string }>;
}) {
  const params = await searchParams;

  return (
    <>
      <PublicHeader page="login" />
      <main className="flex min-h-[calc(100vh-56px)] w-full items-center justify-center px-4 py-10">
        <div className="w-full max-w-[420px]">
          <LoginForm disabled={params.disabled === "1"} />
          <p className="mt-6 text-center text-xs text-muted">SalesFlow · One customer at a time.</p>
        </div>
      </main>
    </>
  );
}
