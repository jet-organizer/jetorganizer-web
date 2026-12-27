import type { ContactRecord } from "@/features/accounts/models/new-account";
import type { OwnerMenu } from "@/features/dashboard/navigation";

export type OwnerAccess = {
  menu: OwnerMenu;
  accountId: string | null;
  canRead: boolean;
  canManage: boolean;
};

export type OwnerAccount = { id: string; name: string };
export type OwnerKey = { id: string; accountId: string; revision: string };
export type OwnerDetails = ContactRecord & OwnerKey;
export type OwnerRow = OwnerKey & {
  name: string;
  accountName: string;
  contactName: string;
  email: string;
  address: string;
  billingAddress: string;
  phone: string;
  type: "Company" | "Person" | "—";
  status: "Active" | "Inactive";
};
