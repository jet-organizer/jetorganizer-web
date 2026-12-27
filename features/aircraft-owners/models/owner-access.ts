import "server-only";

import { cache } from "react";
import { getVerifiedClient } from "@/features/auth/models/verified-client";
import type { OwnerAccess, OwnerAccount, OwnerDetails, OwnerRow } from "./owner";

export const ownerLogoBucket = "aircraft-owner-logos";

export const getOwnerSession = cache(async () => {
  const client = await getVerifiedClient();
  if (!client) return null;
  const { data, error } = await client.rpc("aircraft_owner_access");
  if (error || !data) return null;
  const access: OwnerAccess = data;
  return { access, client };
});

type Session = NonNullable<Awaited<ReturnType<typeof getOwnerSession>>>;

// PostgREST limits each response. Never silently drop later accounts or owners.
async function allRows<T>(query: (from: number, to: number) => PromiseLike<{
  data: T[] | null; error: unknown;
}>) {
  const rows: T[] = [];
  const size = 500;
  while (true) {
    const { data, error } = await query(rows.length, rows.length + size - 1);
    if (error || !data) return null;
    rows.push(...data);
    if (data.length < size) return rows;
  }
}

export async function loadOwnerAccounts({ client }: Session) {
  return allRows<OwnerAccount>((from, to) => client.rpc("aircraft_owner_accounts")
    .order("name").order("id").range(from, to));
}

export async function loadOwnerDirectory(session: Session) {
  const [accounts, records] = await Promise.all([
    loadOwnerAccounts(session),
    allRows((from, to) => session.client.from("aircraft_owners")
      .select(`
        id, account_id, revision, aircraft_owner_name, is_company, is_person, status,
        contact_first_name, contact_last_name, contact_email, phone_international_number,
        address_line_1, address_line_2, city, state, postal_code, country,
        billing_address_line_1, billing_address_line_2, billing_city, billing_state, billing_postal_code, billing_country
      `)
      .order("aircraft_owner_name").order("id").range(from, to)),
  ]);
  if (!accounts || !records) return null;
  const names = new Map(accounts.map(({ id, name }) => [id, name]));

  const rows = records.map((row): OwnerRow => ({
    id: row.id,
    accountId: row.account_id,
    revision: row.revision,
    name: row.aircraft_owner_name,
    accountName: names.get(row.account_id) ?? "—",
    contactName: [row.contact_first_name, row.contact_last_name].filter(Boolean).join(" ") || "—",
    email: row.contact_email ?? "—",
    address: [row.address_line_1, row.address_line_2, row.city, row.state, row.postal_code, row.country].filter(Boolean).join(", ") || "—",
    billingAddress: [row.billing_address_line_1, row.billing_address_line_2, row.billing_city,
      row.billing_state, row.billing_postal_code, row.billing_country].filter(Boolean).join(", ") || "—",
    phone: row.phone_international_number ?? "—",
    type: row.is_company ? "Company" : row.is_person ? "Person" : "—",
    status: row.status === "active" ? "Active" : "Inactive",
  }));
  return { rows, hasAccounts: accounts.length > 0 };
}

export async function loadOwner({ client }: Session, id: string): Promise<OwnerDetails | null> {
  const { data, error } = await client.from("aircraft_owners").select("*").eq("id", id).maybeSingle();
  if (error && error.code !== "22P02") throw new Error("The aircraft owner could not be loaded.");
  if (!data) return null;
  const { aircraft_owner_name, account_id, revision, ...fields } = data;
  const owner: OwnerDetails = {
    id, accountId: account_id, revision,
    account: { ...fields, account_name: aircraft_owner_name, company_name: fields.is_company ? aircraft_owner_name : null },
  };
  if (fields.logo_path) {
    const { data: logo } = await client.storage.from(ownerLogoBucket).createSignedUrl(fields.logo_path, 3600);
    owner.logoUrl = logo?.signedUrl;
  }
  return owner;
}
