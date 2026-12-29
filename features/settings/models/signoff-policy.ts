import type { Operation } from "@/features/logbooks/signoff";

export const maintenanceLicenses = ["A&P", "Avionics"];
export type Permission = { operation: Operation } & (
  { type: string; scope?: "inspector" } | { scope: "required"; type?: never }
);
export type PolicyChange = {
  revision: number;
  at: string;
  actor: string;
  previous: Permission[];
  policy: Permission[];
};
export type SignoffSettings = {
  account: string;
  name: string;
  editable: boolean;
  supportsInspections?: boolean;
  revision: number;
  policy: Permission[];
  history: PolicyChange[];
};

export function includesPermission(policy: Permission[], permission: Permission) {
  return policy.some(row => row.scope === permission.scope && row.type === permission.type && row.operation === permission.operation);
}

export function policyChanges(previous: Permission[], next: Permission[]) {
  return [
    ...next.filter(row => !includesPermission(previous, row)).map(row => ({ ...row, enabled: true })),
    ...previous.filter(row => !includesPermission(next, row)).map(row => ({ ...row, enabled: false })),
  ];
}
