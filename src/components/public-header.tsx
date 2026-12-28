import Image from "next/image";
import { GuideButton } from "@/components/guide-button";

export function PublicHeader({ page }: { page: string }) {
  return (
    <header className="border-b border-line bg-surface">
      <div className="mx-auto flex h-14 w-full max-w-7xl items-center justify-between px-4 sm:px-6">
        <div className="flex items-center gap-2.5">
          <Image src="/salesflow-logo.png" alt="" width={32} height={32} className="h-8 w-8 shrink-0 rounded-lg" priority />
          <span className="text-base font-semibold tracking-tight">SalesFlow</span>
        </div>
        <GuideButton page={page} />
      </div>
    </header>
  );
}
