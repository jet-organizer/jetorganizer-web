"use client";

import { Button } from "@heroui/react";
import { CalendarDays, Mail, Plus, Radio, ShieldCheck, UserRound, Users } from "lucide-react";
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
      title="All users"
      icon={Users}
      itemName="user"
      itemPlural="users"
      columns={columns}
      defaultSort="name"
      rows={mockMode ? sampleUsers : []}
      isLoading={mockMode === null}
      minWidth="57rem"
      renderAddButton={(size) => (
        <Button size={size} variant="primary" className="rounded-lg" isDisabled>
          <Plus aria-hidden="true" size={16} />
          Add user
        </Button>
      )}
      renderRowActions={(user) => (
        <div className="flex items-center justify-end">
          <RecordTableActions name={user.name} />
        </div>
      )}
    />
  );
}
