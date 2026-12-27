import type { Access as DirectoryAccess } from "@/features/users/models/directory";

export function canPreviewSchedule(actor: DirectoryAccess | undefined, environment: string) {
  return environment === "development" && actor?.type === "jetorg" && actor.level === "superadmin";
}
