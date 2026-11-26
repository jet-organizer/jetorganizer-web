import { Spinner } from "@heroui/react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getVerifiedUserId } from "@/features/auth/models/session";
import { DashboardShell } from "@/features/dashboard/views/dashboard-shell";
import { getAccountBranding, getAccountLogoUrl } from "@/features/settings/models/account-branding";
import { getSupabaseConfig, isDashboardPreview } from "@/shared/supabase/config";
import { createSupabaseClient } from "@/shared/supabase/server";

export const metadata: Metadata = { title: "Dashboard | JetOrganizer" };

async function AuthenticatedDashboard({ children }: { children: ReactNode }) {
  const client = await createSupabaseClient();

  if (!(await getVerifiedUserId(client))) {
    redirect("/auth");
  }

  const account = await getAccountBranding(client);
  return (
    <DashboardShell
      brandColor={account?.brand_color ?? undefined}
      logoUrl={getAccountLogoUrl(account?.logo_path ?? null)}
      brandName={account?.account_name}
    >
      {children}
    </DashboardShell>
  );
}

export default function DashboardLayout({ children }: { children: ReactNode }) {
  if (isDashboardPreview()) {
    return <DashboardShell>{children}</DashboardShell>;
  }

  if (!getSupabaseConfig()) {
    redirect("/auth");
  }

  return (
    <Suspense
      fallback={
        <main className="grid min-h-dvh place-items-center" aria-label="Loading dashboard">
          <Spinner aria-label="Loading dashboard" />
        </main>
      }
    >
      <AuthenticatedDashboard>{children}</AuthenticatedDashboard>
    </Suspense>
  );
}
