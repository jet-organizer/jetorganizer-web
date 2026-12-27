import { CardDescription, CardFooter, CardHeader, CardRoot } from "@heroui/react";
import { LogIn } from "lucide-react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { SignOutForm } from "@/features/auth/views/sign-out-form";
import { getSupabaseConfig } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

export async function AccountSettings() {
  const isConfigured = Boolean(getSupabaseConfig());
  let email: string | undefined;

  if (isConfigured) {
    const client = await createSupabaseClient();
    const { data: { user } } = await client.auth.getUser();

    if (!user || user.is_anonymous) {
      redirect("/auth");
    }

    email = user.email;
  }

  return (
    <CardRoot className="gap-4 rounded-[9px] border border-border p-4 shadow-none sm:p-5">
      <CardHeader>
        <h2 className="text-sm font-medium text-foreground">Account</h2>
        <CardDescription className="text-[13px] wrap-anywhere">
          {isConfigured ? email : "Sign-in is unavailable in this preview."}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        {isConfigured ? (
          <SignOutForm />
        ) : (
          <Link
            href="/auth"
            className="inline-flex min-h-8 items-center gap-2 rounded-lg border border-border px-3 text-[13px] font-medium text-foreground hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <LogIn aria-hidden="true" className="size-4" />
            Back to sign in
          </Link>
        )}
      </CardFooter>
    </CardRoot>
  );
}
