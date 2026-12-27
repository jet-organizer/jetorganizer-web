import { buttonVariants } from "@heroui/styles";
import { Layers, type LucideIcon } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { EmptyState } from "@/shared/ui/empty-state";

export function DashboardSectionView({ title, icon = Layers, children }: {
  title: string;
  icon?: LucideIcon;
  children?: ReactNode;
}) {
  if (!children) {
    return (
      <section aria-labelledby="section-heading" className="flex min-h-full flex-col p-4 sm:p-8">
        <EmptyState
          headingId="section-heading"
          icon={icon}
          title={title}
          description="This section is still in development."
        >
          <Link href="/app" className={buttonVariants({ variant: "primary", className: "rounded-full" })}>
            Back to Home
          </Link>
        </EmptyState>
      </section>
    );
  }

  return (
    <section className="mx-auto flex w-full max-w-[760px] flex-col gap-4 px-4 py-5 sm:px-6 sm:py-8">
      <h1 className="mb-1 text-xl leading-7 font-medium tracking-[-0.01em]">{title}</h1>
      {children}
    </section>
  );
}
