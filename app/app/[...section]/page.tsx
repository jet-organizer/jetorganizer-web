import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AccountSettings } from "@/features/auth/views/account-settings";
import { accountsPath, aircraftOwnersPath, aircraftPath, dashboardSections, dashboardSettings, usersPath } from "@/features/dashboard/navigation";
import { DashboardSectionView } from "@/features/dashboard/views/dashboard-section-view";
import { AccountBrandingSettings } from "@/features/settings/views/account-branding-settings";
import { SignoffSettingsCard } from "@/features/settings/views/signoff-settings";
import { MockModeSettings } from "@/features/settings/views/mock-mode-settings";
import { ModuleLoading } from "@/shared/ui/module-loading";

type SectionPageProps = { params: Promise<{ section: string[] }> };

const implementedPaths = new Set([accountsPath, aircraftOwnersPath, aircraftPath, usersPath, "/app/documents", "/app/scheduling", "/app/logbooks/aircraft", "/app/logbooks/maintenance"]);
const placeholderSections = dashboardSections.filter(({ href }) => !implementedPaths.has(href));

export function generateStaticParams() {
  return placeholderSections.map(({ href }) => ({ section: href.split("/").slice(2) }));
}

async function SectionContent({ params }: SectionPageProps) {
  const { section } = await params;
  const href = `/app/${section.join("/")}`;
  const item = placeholderSections.find((entry) => entry.href === href);

  if (!item) {
    notFound();
  }

  return (
    <DashboardSectionView title={item.title ?? item.label} icon={item.icon}>
      {href === dashboardSettings.href ? (
        <>
          <AccountSettings />
          <AccountBrandingSettings />
          <SignoffSettingsCard />
          <MockModeSettings />
        </>
      ) : undefined}
    </DashboardSectionView>
  );
}

export default function DashboardSectionPage({ params }: SectionPageProps) {
  return (
    <Suspense fallback={<ModuleLoading label="Loading section" />}>
      <SectionContent params={params} />
    </Suspense>
  );
}
