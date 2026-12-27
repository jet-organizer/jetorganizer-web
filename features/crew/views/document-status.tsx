import { Chip } from "@heroui/react";
import { BookOpen, FileBadge, GraduationCap, HeartPulse } from "lucide-react";
import type { DocumentItem } from "../models/record";

export const documentIcons = { license: FileBadge, medical: HeartPulse, passport: BookOpen, training: GraduationCap };
const colors = { Current: "success", Expired: "danger", "Due soon": "warning", "No expiration": "default" } as const;

export function DocumentStatus({ status }: Pick<DocumentItem, "status">) {
  return (
    <Chip size="sm" variant="soft" color={colors[status]} className="gap-1.5 px-2"
      title={status === "Due soon" ? "Expires within 30 days" : undefined}>
      <span aria-hidden className="size-1.5 rounded-full bg-current" />
      {status}
    </Chip>
  );
}
