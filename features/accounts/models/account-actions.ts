"use server";

import { revalidatePath } from "next/cache";
import { accountsPath } from "@/features/dashboard/navigation";
import { accountLogoBucket } from "@/features/settings/models/account-branding";
import { getAccountProvisioningClient } from "./account-access";
import { logoExtensions, readNewAccount } from "./new-account";

const permissionError = "Only JetOrganizer superadmins can manage accounts.";
const staleError = "This account has changed or was deleted. Reload the page before continuing.";

export async function saveManagedAccount(id: string, formData: FormData, revision?: string) {
  const client = await getAccountProvisioningClient();
  if (!client) return permissionError;
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    return "This account request is invalid. Reopen the form and try again.";
  }

  const result = readNewAccount(formData);
  if (result.error) return result.error;

  const { account, settings, file } = result;
  const bucket = client.storage.from(accountLogoBucket);
  // Omit the path to preserve the stored logo. Only an explicit removal clears it.
  let logoPath: string | null | undefined = formData.get("remove_logo") === "on" ? null : undefined;
  if (file) {
    logoPath = `${id}/${crypto.randomUUID()}.${logoExtensions[file.type]}`;
    const { error } = await bucket.upload(logoPath, file, { contentType: file.type });
    if (error) return "The logo could not be uploaded. Try again.";
  }

  const payload = { target_id: id, details: { ...account, logo_path: logoPath }, settings };
  const { data, error } = revision === undefined
    ? await client.rpc("create_managed_account", payload)
    : await client.rpc("update_managed_account", { ...payload, revision });

  if (logoPath && data?.logo_path !== logoPath) await bucket.remove([logoPath]);
  if (error?.code === "40001") return staleError;
  if (error || !data) return "The account could not be saved. Try again.";

  revalidatePath(accountsPath);
  if (data.previous_logo && data.previous_logo !== data.logo_path) {
    await bucket.remove([data.previous_logo]);
  }
  return null;
}

export async function deleteManagedAccount(id: string, name: string) {
  const client = await getAccountProvisioningClient();
  if (!client) return permissionError;
  const { data, error } = await client.rpc("delete_managed_account", {
    target_id: id, expected_name: name,
  });
  if (error?.code === "23503") return "This account has linked records. Reassign them before deleting the account.";
  if (error?.code === "40001") return staleError;
  if (error || !data) return "The account could not be deleted. Try again.";

  revalidatePath(accountsPath);
  if (data.previous_logo) await client.storage.from(accountLogoBucket).remove([data.previous_logo]);
  return null;
}
