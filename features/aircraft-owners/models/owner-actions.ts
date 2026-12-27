"use server";

import { revalidatePath } from "next/cache";
import { logoExtensions, readAircraftOwner } from "@/features/accounts/models/new-account";
import { aircraftOwnersPath } from "@/features/dashboard/navigation";
import { getOwnerSession, ownerLogoBucket } from "./owner-access";
import type { OwnerKey } from "./owner";

const denied = "You do not have permission to manage aircraft owners for this account.";
const uuid = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;

function failure(code?: string) {
  if (code === "42501") return denied;
  if (code === "40001" || code === "23505") return "This aircraft owner has changed. Reload the directory and try again.";
  if (code === "23503") return "This owner has linked aircraft or users. Reassign them before deleting the owner.";
  if (code === "22023") return "Check the contact details and logo. The original email cannot be changed.";
  return "The request could not be completed. Reload the page and try again.";
}

export async function saveAircraftOwner(id: string, revision: string | null, form: FormData) {
  const session = await getOwnerSession();
  if (!session?.access.canManage) return denied;
  if (!uuid.test(id) || (revision !== null && !uuid.test(revision))) return failure();
  const parsed = readAircraftOwner(form);
  if (parsed.error) return parsed.error;
  const { accountId, details, file } = parsed;
  if (session.access.accountId && session.access.accountId !== accountId) return denied;

  const bucket = session.client.storage.from(ownerLogoBucket);
  let logoPath: string | null | undefined = form.get("remove_logo") === "on" ? null : undefined;
  if (file) {
    logoPath = `${accountId}/${id}/${crypto.randomUUID()}.${logoExtensions[file.type]}`;
    const { error } = await bucket.upload(logoPath, file, { contentType: file.type });
    if (error) return "The logo could not be uploaded. Try again.";
  }
  const { data, error } = await session.client.rpc("save_aircraft_owner", {
    target_id: id,
    target_account: accountId,
    expected_revision: revision,
    details: { ...details, logo_path: logoPath },
  });
  if (error || !data) {
    if (logoPath) await bucket.remove([logoPath]);
    return failure(error?.code);
  }
  revalidatePath(aircraftOwnersPath);
  if (data.previous_logo && data.previous_logo !== data.logo_path) await bucket.remove([data.previous_logo]);
  return null;
}

export async function deleteAircraftOwner({ id, accountId, revision }: OwnerKey) {
  const session = await getOwnerSession();
  if (!session?.access.canManage || (session.access.accountId && session.access.accountId !== accountId)) return denied;
  if (![id, accountId, revision].every((value) => uuid.test(value))) return failure();
  const { data, error } = await session.client.rpc("delete_aircraft_owner", {
    target_id: id, target_account: accountId, expected_revision: revision,
  });
  if (error || !data) return failure(error?.code);
  revalidatePath(aircraftOwnersPath);
  if (data.previous_logo) await session.client.storage.from(ownerLogoBucket).remove([data.previous_logo]);
  return null;
}
