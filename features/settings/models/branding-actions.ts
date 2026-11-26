"use server";

import { revalidatePath } from "next/cache";
import { getVerifiedUserId } from "@/features/auth/models/session";
import { createSupabaseClient } from "@/shared/supabase/server";
import { accountLogoBucket, canManageAccountBranding, getAccountBranding } from "./account-branding";

type BrandingResult = { success: boolean; message: string } | null;

const logoExtensions: Readonly<Record<string, string>> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
};

export async function saveAccountBranding(_previous: BrandingResult, formData: FormData): Promise<BrandingResult> {
  const client = await createSupabaseClient();
  const userId = await getVerifiedUserId(client);
  if (!userId || !await canManageAccountBranding(client, userId)) {
    return { success: false, message: "Only account admins can edit branding." };
  }

  const account = await getAccountBranding(client);
  if (!account) {
    return { success: false, message: "Your account is unavailable." };
  }

  const color = formData.get("brandColor");
  if (typeof color !== "string" || (color !== "" && !/^#[0-9a-f]{6}$/i.test(color))) {
    return { success: false, message: "Enter a valid six-digit hex color." };
  }

  const file = formData.get("logo");
  const logo = file instanceof File && file.size > 0 ? file : null;
  const removeLogo = formData.get("removeLogo") === "on";
  const bucket = client.storage.from(accountLogoBucket);
  let logoPath = removeLogo ? null : account.logo_path;

  if (logo) {
    const extension = Object.hasOwn(logoExtensions, logo.type) ? logoExtensions[logo.type] : undefined;
    if (!extension || logo.size > 768 * 1024) {
      return { success: false, message: "Choose a PNG, JPEG, or WebP image up to 768 KB." };
    }

    logoPath = `${account.id}/${crypto.randomUUID()}.${extension}`;
    const { error } = await bucket.upload(logoPath, logo, { contentType: logo.type });
    if (error) {
      return { success: false, message: "The logo could not be uploaded. Try again." };
    }
  }

  // Keep concurrent logo changes from overwriting each other.
  const update = client.from("accounts")
    .update({ brand_color: color.toUpperCase() || null, logo_path: logoPath })
    .eq("id", account.id);
  const { data, error } = await (account.logo_path
    ? update.eq("logo_path", account.logo_path)
    : update.is("logo_path", null)).select("id").maybeSingle();

  if (error || !data) {
    if (logo && logoPath) await bucket.remove([logoPath]);
    return { success: false, message: "Branding could not be saved. Reload the page and try again." };
  }

  if (account.logo_path && account.logo_path !== logoPath) {
    await bucket.remove([account.logo_path]);
  }

  revalidatePath("/app", "layout");
  return { success: true, message: "Branding saved." };
}
