import { SignupForm } from "@/components/signup-form";
import { PublicHeader } from "@/components/public-header";

export const metadata = { title: "Sign up | SalesFlow" };

export default function SignupPage() {
  return (
    <>
      <PublicHeader page="signup" />
      <main className="mx-auto flex min-h-[calc(100vh-56px)] w-full max-w-[452px] items-center px-4 py-10">
        <SignupForm />
      </main>
    </>
  );
}
