import { GuideButton } from "@/components/guide-button";

export function PublicHeader({ page }: { page: string }) {
  return (
    <div className="mx-auto flex w-full max-w-6xl justify-end px-5 pt-5">
      <GuideButton page={page} />
    </div>
  );
}
