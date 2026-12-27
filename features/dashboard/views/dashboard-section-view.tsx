import { CardContent, CardRoot } from "@heroui/react";
import type { ReactNode } from "react";

export function DashboardSectionView({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <section className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 py-5 sm:px-6 sm:py-8">
      <h1 className="mb-1 text-xl leading-7 font-medium tracking-[-0.01em]">{title}</h1>
      {children ?? (
        <CardRoot className="rounded-[9px] border border-dashed border-border shadow-none">
          <CardContent className="min-h-28 justify-center px-4 py-6">
            <p className="text-sm text-muted">This section is awaiting migration from Bubble.</p>
          </CardContent>
        </CardRoot>
      )}
    </section>
  );
}
