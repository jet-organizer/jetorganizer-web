import { parsePhoneNumberFromString } from "libphonenumber-js";

export const typeLabels = { jetorg: "JetOrganizer", account: "Account", aircraft_owner: "Aircraft Owner" } as const;
export type UserType = keyof typeof typeLabels;
export type Access = {
  id: string;
  type: UserType;
  level: "denied" | "reader" | "admin" | "superadmin";
  account: string | null;
  owner: string | null;
};

export type Profile = Omit<Access, "level"> & {
  first: string | null;
  last: string | null;
  name: string;
  email: string;
  phone: string;
  organization: string;
  codes: string[];
  status: "active" | "inactive";
  pending: boolean;
  revision: string;
  createdAt: string;
};

export type Directory = {
  rows: Profile[];
  roles: Record<string, string>;
  accounts: Record<string, string>;
  owners: Record<string, string>;
};

export function targetTypes(type: UserType): UserType[] {
  if (type === "jetorg") return ["jetorg", "account"];
  if (type === "account") return ["account", "aircraft_owner"];
  return ["aircraft_owner"];
}

export function readUser(form: FormData, actor: Access, editing: boolean) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const first = field("first");
  const last = field("last");
  const email = field("email").toLowerCase();
  const phone = parsePhoneNumberFromString(field("phone"), { defaultCountry: "US", extract: false });
  const codes = form.getAll("codes").map(String);
  const status = editing ? field("status") : "active";
  const type = field("type") as UserType;
  const account = actor.account ?? (type === "account" ? field("account") : null);
  const owner = actor.owner ?? (type === "aircraft_owner" ? field("owner") : null);

  if (!first || !last || first.length > 100 || last.length > 100) return { error: "Enter a first and last name of up to 100 characters each." };
  if (!editing && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) return { error: "Enter a valid email address." };
  if (!phone?.isValid() || phone.ext) return { error: "Enter a valid phone number, including the country code for numbers outside the U.S." };
  if (!codes.length) return { error: "Select at least one role." };
  if (actor.level !== "superadmin" && (actor.level !== "admin" || codes.includes("superadmin"))) return { error: "You cannot assign these roles." };
  if (!editing && (!targetTypes(actor.type).includes(type) || (type !== "jetorg" && !account) || (type === "aircraft_owner" && !owner))) {
    return { error: "Choose a valid user type and organization." };
  }
  if (status !== "active" && status !== "inactive") return { error: "Choose a valid status." };
  return { email, details: {
    first, last, phone: phone.number, country: "+" + phone.countryCallingCode, national: phone.nationalNumber,
    codes, status, ...(editing ? {} : { type, account, owner }),
  } };
}
