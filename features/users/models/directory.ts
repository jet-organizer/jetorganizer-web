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
  ratings: string[];
  aircraft: string[];
  technicianAircraft: string[];
  inspectorAircraft?: string[];
  status: "active" | "inactive";
  pending: boolean;
  revision: string;
  createdAt: string;
};

export type DirectoryAircraft = {
  id: string;
  registration: string;
  type: string;
  account: string;
  owner: string;
  ownerName: string;
};

export function pilotFleet(aircraft: DirectoryAircraft[], account: string | null, owner: string | null) {
  return aircraft.filter(plane => plane.account === account && (owner === null || plane.owner === owner));
}

// Keep unmatched selections in the draft so restoring a rating also restores its registrations.
export function ratedAircraft(fleet: DirectoryAircraft[], ratings: string[], assigned: string[]) {
  const types = new Set(ratings);
  const ids = new Set(assigned);
  const eligible = fleet.filter(plane => types.has(plane.type));
  const selected = eligible.filter(plane => ids.has(plane.id)).map(plane => plane.id);
  const removed = fleet.filter(plane => ids.has(plane.id) && !types.has(plane.type));
  return { eligible, selected, removed };
}

export type Directory = {
  rows: Profile[];
  canAssignTechnicianAircraft: boolean;
  canAssignInspector?: boolean;
  aircraftTypes: string[];
  aircraft: DirectoryAircraft[];
  roles: Record<string, string>;
  accounts: Record<string, string>;
  owners: Record<string, string>;
};

export function targetTypes(type: UserType): UserType[] {
  if (type === "jetorg") return ["jetorg", "account"];
  if (type === "account") return ["account", "aircraft_owner"];
  return ["aircraft_owner"];
}

function validAircraft(ids: string[]) {
  return new Set(ids.map(id => id.toLowerCase())).size === ids.length &&
    ids.every(id => /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id));
}

export function readUser(form: FormData, actor: Access, editing: boolean) {
  const field = (key: string) => String(form.get(key) ?? "").trim();
  const first = field("first");
  const last = field("last");
  const email = field("email").toLowerCase();
  const phone = parsePhoneNumberFromString(field("phone"), { defaultCountry: "US", extract: false });
  const codes = form.getAll("codes").map(String);
  const ratings = form.getAll("ratings").map(String);
  const aircraft = form.getAll("aircraft").map(String);
  const status = editing ? field("status") : "active";
  const type = field("type") as UserType;
  const account = actor.account ?? (type === "account" ? field("account") : null);
  const owner = actor.owner ?? (type === "aircraft_owner" ? field("owner") : null);

  if (!first || !last || first.length > 100 || last.length > 100) return { error: "Enter a first and last name of up to 100 characters each." };
  if (!editing && (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254)) return { error: "Enter a valid email address." };
  if (!phone?.isValid() || phone.ext) return { error: "Enter a valid phone number, including the country code for numbers outside the U.S." };
  if (!codes.length) return { error: "Select at least one role." };
  const pilot = codes.includes("pilot") && type !== "jetorg";
  if (pilot && !ratings.length) return { error: "Select at least one aircraft type rating for this pilot." };
  if (ratings.length && (!pilot || new Set(ratings).size !== ratings.length ||
    ratings.some(code => !/^[A-Z0-9]{2,4}$/.test(code)))) {
    return { error: "Choose distinct aircraft type ratings from the catalog." };
  }
  if (aircraft.length && (!pilot || !validAircraft(aircraft))) {
    return { error: "Choose valid aircraft for this pilot." };
  }
  const technicianAircraft = form.getAll("technicianAircraft").map(String);
  const technician = actor.type === "account" && type === "account" && codes.includes("technician");
  if (technicianAircraft.length && (!technician || !validAircraft(technicianAircraft))) {
    return { error: "Choose valid aircraft for this technician." };
  }
  const inspectorAircraft = form.getAll("inspectorAircraft").map(String);
  const editInspector = form.has("editInspectorAircraft") || inspectorAircraft.length > 0;
  if (editInspector && (!editing || !technician || actor.level !== "superadmin" || !validAircraft(inspectorAircraft)
    || inspectorAircraft.some(id => !technicianAircraft.includes(id)))) {
    return { error: "Only an Account Superadmin can authorize inspection on assigned technician aircraft." };
  }
  if (actor.level !== "superadmin" && (actor.level !== "admin" || codes.includes("superadmin"))) return { error: "You cannot assign these roles." };
  if (!editing && (!targetTypes(actor.type).includes(type) || (type !== "jetorg" && !account) || (type === "aircraft_owner" && !owner))) {
    return { error: "Choose a valid user type and organization." };
  }
  if (status !== "active" && status !== "inactive") return { error: "Choose a valid status." };
  return { email, details: {
    first, last, phone: phone.number, country: "+" + phone.countryCallingCode, national: phone.nationalNumber,
    codes, ratings, aircraft, status,
    ...(technician && (technicianAircraft.length || form.has("editTechnicianAircraft")) ? { technicianAircraft } : {}),
    ...(editInspector ? { inspectorAircraft } : {}),
    ...(editing ? {} : { type, account, owner }),
  } };
}
