import { SignupForm } from "@/components/signup-form";
import { PublicHeader } from "@/components/public-header";

export default function SignupPage() {
  return (
    <>
      <PublicHeader page="signup" />
      <main className="mx-auto flex min-h-screen w-full max-w-xl items-center px-5 py-10">
        <SignupForm />
      </main>
    </>
  );
}
