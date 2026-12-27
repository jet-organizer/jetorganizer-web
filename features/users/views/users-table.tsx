"use client";

import { Building2, CalendarDays, Mail, Phone, Radio, ShieldCheck, UserRound, Users } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { sampleDocumentsPath, samplePilot } from "@/features/crew/models/sample";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { formatRecordDate, RecordTable, RecordTableActions } from "@/shared/ui/record-table";
import { typeLabels, type Access, type Directory, type Profile } from "../models/directory";
import { sampleUsers, type User } from "../models/user";
import { UserDialog, type DialogState } from "./user-dialog";
import { PilotActivityDialog } from "./pilot-activity-dialog";

const columns = [
  { id: "name", label: "Contact name", icon: UserRound, isRowHeader: true },
  { id: "email", label: "Email", icon: Mail, className: "wrap-anywhere" },
  { id: "phone", label: "Phone number", icon: Phone, format: (value: string) => value || "—" },
  { id: "roles", label: "Roles", icon: ShieldCheck, format: (value: string) => value || "—" },
  { id: "userType", label: "User type", icon: Users },
  { id: "organization", label: "Organization", icon: Building2 },
  { id: "createdAt", label: "Creation date", icon: CalendarDays, format: formatRecordDate },
  { id: "status", label: "Status", icon: Radio },
] as const;

type Row = User & { phone: string; organization: string; profile?: Profile };

export function UsersTable({ actor, directory, crewIds = [] }: { actor?: Access; directory?: Directory; crewIds?: string[] }) {
  const router = useRouter();
  const mock = useMockMode();
  const [dialog, setDialog] = useState<DialogState | null>(null);
  const [activity, setActivity] = useState<Profile | null>(null);
  const [message, setMessage] = useState("");
  const superadmin = actor?.level === "superadmin";
  const manager = !mock && directory && (superadmin || actor?.level === "admin");
  const rows: Row[] = mock ? sampleUsers.map(user => ({ ...user, phone: "", organization: user.id === samplePilot.id ? samplePilot.organization : "—" })) :
    directory?.rows.map(profile => ({
      ...profile, profile, userType: typeLabels[profile.type],
      roles: profile.codes.map(code => directory.roles[code]).join(", "),
      email: profile.email + (profile.pending ? " (invited)" : ""),
      status: profile.status === "active" ? "Active" : "Inactive",
    })) ?? [];

  function open(state: DialogState) {
    setMessage("");
    setDialog(state);
  }

  return (
    <>
      {message && <p role="status" className="mx-6 mt-4 text-sm text-success">{message}</p>}
      <RecordTable
        headingId="users-heading" title="Users" icon={Users} itemName="user" itemPlural="users"
        columns={columns} defaultSort="createdAt" newestFirst rows={rows} isLoading={mock === null}
        emptyDescription={directory || !actor ? "Invite someone to join your organization." : "The directory is unavailable. Reload the page to try again."}
        addLabel="Invite user" onAdd={manager ? () => open({ operation: "invite" }) : undefined}
        renderRowActions={({ id, profile, name }) => {
          if (mock) return <RecordTableActions name={name}
            onDocuments={id === samplePilot.id ? () => router.push(sampleDocumentsPath) : undefined} />;
          if (!profile) return null;
          const readOnly = !manager || (!superadmin && profile.codes.includes("superadmin"));
          const crew = crewIds.includes(profile.id);
          if (readOnly && !crew) return null;
          return <div className="flex justify-end">
            <RecordTableActions name={name} readOnly={readOnly}
              onActivity={profile.account && profile.codes.includes("pilot") ? () => setActivity(profile) : undefined}
              onDocuments={crew ? () => router.push("/app/documents?user=" + profile.id) : undefined}
              onEdit={() => open({ operation: "edit", profile })}
              onDelete={superadmin && profile.id !== actor?.id ? () => open({ operation: "delete", profile }) : undefined}
            />
          </div>;
        }}
      />
      {activity && manager && directory && (
        <PilotActivityDialog pilot={activity} catalog={directory.aircraftTypes} close={() => setActivity(null)} />
      )}
      {dialog && manager && actor && directory && (
        <UserDialog state={dialog} actor={actor} directory={directory} close={(success) => {
          setDialog(null);
          if (success) setMessage(success);
        }} />
      )}
    </>
  );
}
