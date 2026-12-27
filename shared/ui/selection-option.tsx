import { ListBox } from "@heroui/react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

export function SelectionOption({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return (
    <>
      <Icon aria-hidden="true" size={14} />
      <span className="min-w-0">{children}</span>
      <ListBox.ItemIndicator className="static ml-auto translate-y-0" />
    </>
  );
}
