import { getVerifiedUserId } from "@/features/auth/models/session";
import { accountLogoBucket, accountLogoTypes, getAccountBranding } from "@/features/settings/models/account-branding";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const notFound = () => new Response(null, { status: 404, headers });
  if (!getSupabaseConfig()) return notFound();

  const client = await createSupabaseClient();
  if (!await getVerifiedUserId(client)) return notFound();

  const account = await getAccountBranding(client);
  if (!account?.logo_path || account.logo_path !== `${account.id}/${filename}`) return notFound();

  const { data } = await client.storage.from(accountLogoBucket).download(account.logo_path);
  if (!data || !accountLogoTypes.some((mime) => mime === data.type)) return notFound();

  return new Response(data, { headers: { ...headers, "Content-Type": data.type } });
}
