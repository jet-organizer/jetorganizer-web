import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { accountLogoBucket, accountLogoTypes, getAccountBranding } from "@/features/settings/models/account-branding";

export async function GET(_request: Request, { params }: { params: Promise<{ filename: string }> }) {
  const { filename } = await params;
  const headers = { "Cache-Control": "private, no-store", "X-Content-Type-Options": "nosniff" };
  const notFound = () => new Response(null, { status: 404, headers });
  const session = await getVerifiedSession();
  if (!session || session.profile) return notFound();

  const { client } = session;
  const account = await getAccountBranding(client);
  if (!account?.logo_path || account.logo_path !== `${account.id}/${filename}`) return notFound();

  const { data } = await client.storage.from(accountLogoBucket).download(account.logo_path);
  if (!data || !accountLogoTypes.some((mime) => mime === data.type)) return notFound();

  return new Response(data, { headers: { ...headers, "Content-Type": data.type } });
}
