import { Spinner } from "@heroui/react";
import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense, type ReactNode } from "react";
import { getSchedulePage } from "@/features/scheduling/models/access";
import { getAircraftSession } from "@/features/aircraft/models/access";
import { getDirectorySession } from "@/features/users/models/access";
import { SignOutForm } from "@/features/auth/views/sign-out-form";
import { getOwnerSession } from "@/features/aircraft-owners/models/owner-access";
import { getVerifiedSession } from "@/features/auth/models/verified-client";
import { DashboardShell } from "@/features/dashboard/views/dashboard-shell";
import { getAccountBranding, getAccountLogoUrl } from "@/features/settings/models/account-branding";
import { getSupabaseConfig, isDashboardPreview } from "@/shared/supabase/config";

export const metadata: Metadata = { title: "Dashboard | JetOrganizer" };

async function AuthenticatedDashboard({ children }: { children: ReactNode }) {
  const session = await getVerifiedSession();

  if (!session) {
    redirect("/auth");
  }

  const { client, profile } = session;
  const [account, owners, directory, aircraft, scheduling] = await Promise.all([
    getAccountBranding(client), getOwnerSession(), getDirectorySession(), getAircraftSession(), getSchedulePage(),
  ]);
  if (!directory) {
    return <main className="grid min-h-dvh place-content-center gap-4 p-6">
      <h1 className="text-xl font-medium">Account unavailable</h1>
      <p className="text-sm text-muted">Contact your administrator to restore access.</p>
      <SignOutForm />
    </main>;
  }
  return (
    <DashboardShell
      testProfile={profile}
      logbooks={scheduling?.mode === "live" ? (scheduling.session.access.isAccount ? "account" : "owner") : "hidden"}
      showScheduling={Boolean(scheduling)}
      showAircraft={Boolean(aircraft)}
      showUsers={directory.actor.level !== "denied"}
      ownerMenu={owners?.access.menu ?? "hidden"}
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
