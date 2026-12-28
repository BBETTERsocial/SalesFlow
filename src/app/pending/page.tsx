import { redirect } from "next/navigation";
import { Clock3 } from "lucide-react";
import { PublicHeader } from "@/components/public-header";
import { SignOutButton } from "@/components/sign-out-button";
import { getSessionProfile } from "@/lib/auth";

export const metadata = { title: "Waiting for approval | SalesFlow" };

export default async function PendingPage() {
  const { profile } = await getSessionProfile();

  if (!profile) {
    redirect("/login");
  }
  if (profile.approval_status === "APPROVED" && profile.is_active) {
    redirect("/");
  }

  return (
    <>
      <PublicHeader page="pending" />
      <main className="flex min-h-[calc(100vh-56px)] items-center justify-center px-4 py-10">
        <div className="card w-full max-w-[440px] p-6 sm:p-8">
          <div className="mb-4 flex h-10 w-10 items-center justify-center rounded-lg border border-amber-200 bg-amber-50 text-warn">
            <Clock3 className="h-5 w-5" strokeWidth={1.75} aria-hidden="true" />
          </div>
          <h1 className="text-xl font-semibold tracking-tight">Waiting for Admin approval.</h1>
          <p className="mt-2 text-sm leading-6 text-muted">
            {profile.full_name}, your agent account is pending. You can sign in, but calling stays locked until Admin accepts you.
          </p>
          <div className="mt-6">
            <SignOutButton />
          </div>
        </div>
      </main>
    </>
  );
}
