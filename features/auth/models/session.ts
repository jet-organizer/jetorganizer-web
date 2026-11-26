import type { SupabaseClient } from "@supabase/supabase-js";

export async function getVerifiedUserId(client: SupabaseClient) {
  const { data } = await client.auth.getClaims();
  const claims = data?.claims;

  return claims?.sub && !claims.is_anonymous ? claims.sub : null;
}
