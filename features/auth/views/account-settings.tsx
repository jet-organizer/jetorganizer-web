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
    <CardRoot className="mt-6 max-w-md border border-border p-5 shadow-none">
      <CardHeader>
        <h2 className="font-semibold text-foreground">Account</h2>
        <CardDescription className="break-all">
          {isConfigured ? email : "Sign-in is unavailable in this preview."}
        </CardDescription>
      </CardHeader>
      <CardFooter>
        {isConfigured ? (
          <SignOutForm />
        ) : (
          <Link
            href="/auth"
            className="inline-flex min-h-9 items-center gap-2 rounded-lg px-2 text-sm font-medium text-foreground hover:bg-surface-secondary focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
          >
            <LogIn aria-hidden="true" className="size-4" />
            Back to sign in
          </Link>
        )}
      </CardFooter>
    </CardRoot>
  );
}
