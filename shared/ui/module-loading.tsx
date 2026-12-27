import { Spinner } from "@heroui/react";

export function ModuleLoading({ label }: { label: string }) {
  return (
    <div className="grid h-full w-full place-items-center">
      <Spinner aria-label={label} />
    </div>
  );
}
