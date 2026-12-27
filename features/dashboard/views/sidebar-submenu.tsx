"use client";

import { Button, Disclosure } from "@heroui/react";
import { ChevronRight, type LucideIcon } from "lucide-react";
import { useState, type ReactNode } from "react";
import { SidebarTooltip } from "./sidebar-tooltip";

type SidebarSubmenuProps = {
  label: string;
  icon: LucideIcon;
  collapsed: boolean;
  onExpandSidebar: () => void;
  hasActiveChild: boolean;
  defaultExpanded?: boolean;
  action?: ReactNode;
  children: ReactNode;
};

export function SidebarSubmenu({
  label,
  icon: Icon,
  collapsed,
  onExpandSidebar,
  hasActiveChild,
  defaultExpanded = hasActiveChild,
  action,
  children,
}: SidebarSubmenuProps) {
  const [isOpen, setIsOpen] = useState(defaultExpanded);
  const expanded = isOpen && !collapsed;

  return (
    <Disclosure
      isExpanded={expanded}
      onExpandedChange={(open) => {
        if (collapsed) onExpandSidebar();
        setIsOpen(open);
      }}
    >
      <div className="group/submenu flex items-center">
        <Disclosure.Heading className="min-w-0 flex-1">
          <SidebarTooltip enabled={collapsed} label={label} nativeTrigger={false}>
            <Button
              slot="trigger"
              variant="ghost"
              size="sm"
              aria-label={label}
              data-current={hasActiveChild && !expanded ? true : undefined}
              className="selection-item sidebar-item group"
            >
              <Icon aria-hidden="true" strokeWidth={1.75} />
              {!collapsed && (
                <>
                  {label}
                  <ChevronRight
                    aria-hidden="true"
                    className="ml-auto size-3.5 group-aria-expanded:rotate-90 motion-safe:transition-transform"
                    strokeWidth={1.75}
                  />
                </>
              )}
            </Button>
          </SidebarTooltip>
        </Disclosure.Heading>
        {!collapsed && action}
      </div>
      <Disclosure.Content>{children}</Disclosure.Content>
    </Disclosure>
  );
}
