import { Plane } from "lucide-react";
import type { ReactNode } from "react";

export function AircraftEmptyState({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center sm:py-20">
      <div aria-hidden="true" className="mb-6 grid size-16 place-items-center rounded-full bg-surface-secondary text-muted">
        <Plane size={28} strokeWidth={1.5} />
      </div>
      <div role="status" className="max-w-sm">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        <p className="mt-2 text-sm leading-6 text-muted">{description}</p>
      </div>
      <div className="mt-5">{children}</div>
    </div>
  );
}
