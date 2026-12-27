import { Card } from "@heroui/react";
import { getVerifiedUserId } from "@/features/auth/models/session";
import { canManageAccountBranding, getAccountBranding, getAccountLogoUrl } from "@/features/settings/models/account-branding";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";
import { AccountBrandingForm } from "./account-branding-form";

export async function AccountBrandingSettings() {
  if (!getSupabaseConfig()) return null;

  const client = await createSupabaseClient();
  const userId = await getVerifiedUserId(client);
  if (!userId || !await canManageAccountBranding(client, userId)) return null;

  const account = await getAccountBranding(client);
  if (!account) return null;

  return (
    <Card className="gap-4 rounded-[9px] border border-border p-4 shadow-none sm:p-5">
      <Card.Header>
        <Card.Title className="text-sm font-medium">Account branding</Card.Title>
        <Card.Description className="text-[13px]">Set the logo and accent color for {account.account_name}.</Card.Description>
      </Card.Header>
      <Card.Content>
        <AccountBrandingForm
          color={account.brand_color}
          logoUrl={getAccountLogoUrl(account.logo_path)}
          accountName={account.account_name}
        />
      </Card.Content>
    </Card>
  );
}
