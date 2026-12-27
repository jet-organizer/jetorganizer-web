"use client";

import { Button, Input, Modal } from "@heroui/react";
import { ArrowUpRight, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { dashboardLinks, visibleLinks, type LogbookMenu, type OwnerMenu } from "@/features/dashboard/navigation";
import { SidebarTooltip } from "./sidebar-tooltip";

const searchLabelClass = "shrink-0 md:group-data-[collapsed=true]/sidebar:opacity-0 motion-safe:md:transition-opacity motion-safe:md:duration-150";

export function DashboardSearch({
  ownerMenu,
  logbooks, showScheduling, showAircraft, showUsers,
  compact,
  iconOnly = false,
  onNavigate,
}: {
  ownerMenu: OwnerMenu;
  logbooks: LogbookMenu; showScheduling: boolean; showAircraft: boolean; showUsers: boolean;
  compact: boolean;
  iconOnly?: boolean;
  onNavigate: () => void;
}) {
  const router = useRouter();
  const [isOpen, setIsOpen] = useState(false);
  const [query, setQuery] = useState("");
  const searchTerm = query.trim().toLowerCase();
  const results = visibleLinks(dashboardLinks, ownerMenu, showUsers, showAircraft, showScheduling, logbooks).filter(({ label, title }) =>
    (title ?? label).toLowerCase().includes(searchTerm),
  );

  useEffect(() => {
    function handleShortcut(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setIsOpen(true);
      }
    }

    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, []);

  function changeOpen(open: boolean) {
    setIsOpen(open);
    if (!open) setQuery("");
  }

  function finishNavigation() {
    changeOpen(false);
    onNavigate();
  }

  return (
    <>
      {iconOnly ? (
        <Button
          isIconOnly
          aria-label="Search dashboard"
          aria-keyshortcuts="Meta+K Control+K"
          aria-haspopup="dialog"
          aria-expanded={isOpen}
          variant="ghost"
          size="sm"
          className="ml-auto text-(--home-secondary)"
          onPress={() => changeOpen(true)}
        >
          <Search aria-hidden="true" />
        </Button>
      ) : (
        <SidebarTooltip enabled={compact && !isOpen} label="Search dashboard">
          <button
            type="button"
            aria-label="Search dashboard"
            aria-keyshortcuts="Meta+K Control+K"
            aria-haspopup="dialog"
            aria-expanded={isOpen}
            onClick={() => changeOpen(true)}
            className="selection-item sidebar-item cursor-pointer"
          >
            <Search aria-hidden="true" strokeWidth={1.75} />
            <span className={searchLabelClass}>Search</span>
            <kbd aria-hidden="true" className={`${searchLabelClass} ml-auto rounded-md border border-border px-1.5 py-0.5 text-xs leading-none`}>
              ⌘ K
            </kbd>
          </button>
        </SidebarTooltip>
      )}

      <Modal.Backdrop isOpen={isOpen} onOpenChange={changeOpen}>
        <Modal.Container placement="top">
          <Modal.Dialog className="selection-panel w-full gap-2 p-3">
            <Modal.CloseTrigger aria-label="Close search" />
            <Modal.Header>
              <Modal.Heading>Search dashboard</Modal.Heading>
            </Modal.Header>
            <Modal.Body>
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  const firstResult = results[0];
                  if (!firstResult) return;
                  finishNavigation();
                  router.push(firstResult.href);
                }}
              >
                <Input
                  autoFocus
                  aria-label="Search dashboard sections"
                  placeholder="Search sections…"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  className="w-full bg-(--search-background)"
                />
              </form>
              {results.length === 0 ? (
                <p className="px-2 py-3 text-sm text-muted" role="status">No sections found.</p>
              ) : (
                <ul className="selection-list max-h-[min(55dvh,20rem)] overflow-y-auto" aria-label="Search results">
                  {results.map(({ href, icon: Icon, label, title }) => (
                    <li key={href}>
                      <Link
                        href={href}
                        onNavigate={finishNavigation}
                        className="selection-item flex items-center text-foreground focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-focus"
                      >
                        {Icon && <Icon aria-hidden="true" size={14} />}
                        {title ?? label}
                        <ArrowUpRight aria-hidden="true" className="ml-auto size-3.5 shrink-0 text-muted" />
                      </Link>
                    </li>
                  ))}
                </ul>
              )}
            </Modal.Body>
          </Modal.Dialog>
        </Modal.Container>
      </Modal.Backdrop>
    </>
  );
}
