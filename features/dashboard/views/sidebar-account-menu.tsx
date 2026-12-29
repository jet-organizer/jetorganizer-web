"use client";

import { Button, Dropdown } from "@heroui/react";
import { ChevronDown, LogOut } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { signOut } from "@/features/auth/models/actions";
import { dashboardSettings } from "@/features/dashboard/navigation";
import { AccountBrand } from "@/features/settings/views/account-brand";

export function SidebarAccountMenu({ logoUrl, brandName, onNavigate }: {
  logoUrl?: string;
  brandName?: string;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [error, setError] = useState<string>();
  const [pending, startTransition] = useTransition();

  function logOut() {
    startTransition(async () => {
      const message = await signOut();
      if (message) {
        setError(message);
        setOpen(true);
      }
    });
  }

  return (
    <Dropdown isOpen={open} onOpenChange={(next) => {
      setOpen(next);
      if (!next) setError(undefined);
    }}>
      <Button
        aria-label={pending ? "Logging out…" : `Account menu for ${brandName || "JetOrganizer"}`}
        variant="ghost"
        isPending={pending}
        className="h-9 min-w-0 gap-1 rounded-lg px-1.5 [--button-bg-hover:var(--sidebar-item-background)] aria-expanded:bg-(--sidebar-item-background) md:group-data-[collapsed=true]/sidebar:px-1"
      >
        <span className="flex min-w-0 items-center overflow-hidden md:group-data-[collapsed=true]/sidebar:w-7 [&_img]:max-w-full">
          <AccountBrand logoUrl={logoUrl} name={brandName} />
        </span>
        <ChevronDown aria-hidden="true" className="size-3.5 shrink-0 text-muted md:group-data-[collapsed=true]/sidebar:hidden" />
      </Button>
      <Dropdown.Popover placement="bottom start" className="record-actions-popover">
        <Dropdown.Menu aria-label="Account menu">
          <Dropdown.Item id="settings" textValue={dashboardSettings.label} onAction={() => {
            onNavigate();
            router.push(dashboardSettings.href);
          }}>
            <dashboardSettings.icon aria-hidden="true" size={14} />
            {dashboardSettings.label}
          </Dropdown.Item>
          <Dropdown.Item id="logout" textValue="Log out" onAction={logOut}>
            <LogOut aria-hidden="true" size={14} />
            Log out
          </Dropdown.Item>
        </Dropdown.Menu>
        {error && <p role="alert" className="max-w-56 px-3 pb-2 text-sm text-danger">{error}</p>}
      </Dropdown.Popover>
    </Dropdown>
  );
}
