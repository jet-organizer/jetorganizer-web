"use server";

import { revalidatePath } from "next/cache";
import { accountsPath } from "@/features/dashboard/navigation";
import { accountLogoBucket } from "@/features/settings/models/account-branding";
import { getAccountProvisioningClient } from "./account-access";
import { logoExtensions, readNewAccount } from "./new-account";

export async function createAccount(id: string, formData: FormData) {
  const client = await getAccountProvisioningClient();
  if (!client) return "Only JetOrganizer superadmins can create accounts.";
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(id)) {
    return "This account request is invalid. Reopen the form and try again.";
  }

  const result = readNewAccount(formData);
  if (result.error) return result.error;

  const { account, settings, file } = result;
  const bucket = client.storage.from(accountLogoBucket);
  let logoPath: string | null = null;
  if (file) {
    logoPath = `${id}/${crypto.randomUUID()}.${logoExtensions[file.type]}`;
    const { error } = await bucket.upload(logoPath, file, { contentType: file.type });
    if (error) return "The logo could not be uploaded. Try again.";
  }

  const { data, error } = await client.rpc("create_managed_account", {
    target_id: id,
    details: { ...account, logo_path: logoPath },
    settings,
  });

  if (logoPath && data?.logo_path !== logoPath) await bucket.remove([logoPath]);
  if (error || !data) return "The account could not be created. Try again.";

  revalidatePath(accountsPath);
  return null;
}
