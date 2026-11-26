import { Spinner } from "@heroui/react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { getVerifiedUserId } from "@/features/auth/models/session";
import { LoginUnavailable, LoginView } from "@/features/auth/views/login-view";
import { SignInForm } from "@/features/auth/views/sign-in-form";
import { getSupabaseConfig, isDashboardPreview } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

export const metadata: Metadata = { title: "Sign in | JetOrganizer" };

async function SignInContent() {
  const client = await createSupabaseClient();

  if (await getVerifiedUserId(client)) {
    redirect("/app");
  }

  return <SignInForm />;
}

export default function LoginPage() {
  return (
    <LoginView>
      {getSupabaseConfig() ? (
        <Suspense fallback={<Spinner size="sm" aria-label="Loading sign in" />}>
          <SignInContent />
        </Suspense>
      ) : (
        <LoginUnavailable canPreview={isDashboardPreview()} />
      )}
    </LoginView>
  );
}
