"use client";

import { CalendarDays, Mail, Radio, ShieldCheck, UserRound, Users } from "lucide-react";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { formatRecordDate, RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import { sampleUsers } from "../models/user";

const columns = [
  { id: "name", label: "Name", icon: UserRound, isRowHeader: true },
  { id: "email", label: "Email", icon: Mail, className: "wrap-anywhere" },
  { id: "userType", label: "User type", icon: Users },
  { id: "roles", label: "Roles", icon: ShieldCheck, format: (value: string) => value || "—" },
  { id: "createdAt", label: "Creation date", icon: CalendarDays, format: formatRecordDate },
  { id: "status", label: "Status", icon: Radio },
] as const;

export function UsersTable() {
  const mockMode = useMockMode();

  return (
    <RecordTable
      headingId="users-heading"
      title="Users"
      icon={Users}
      itemName="user"
      itemPlural="users"
      columns={columns}
      defaultSort="name"
      rows={mockMode ? sampleUsers : []}
      isLoading={mockMode === null}
      emptyDescription="People with access to your account will appear here with their roles and status."
      renderRowActions={(user) => (
        <div className="flex items-center justify-end">
          <RecordTableActions name={user.name} />
        </div>
      )}
    />
  );
}
