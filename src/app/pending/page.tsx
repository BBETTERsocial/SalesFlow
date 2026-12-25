import { redirect } from "next/navigation";
import { PublicHeader } from "@/components/public-header";
import { SignOutButton } from "@/components/sign-out-button";
import { getSessionProfile } from "@/lib/auth";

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
      <main className="mx-auto max-w-xl px-5 py-16">
        <div className="rounded-[28px] border border-line bg-surface p-8">
          <h1 className="font-[family-name:var(--font-display)] text-3xl">Waiting for Admin approval.</h1>
          <p className="mt-3 text-muted">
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
