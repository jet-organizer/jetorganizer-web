"use client";

import { Button, Dropdown } from "@heroui/react";
import { Check, ChevronDown, FlaskConical } from "lucide-react";
import { useTransition } from "react";
import { switchTestProfile } from "./actions";
import { profiles, type TestProfile } from "./profiles";

export function TestModeBar({ profile }: { profile: TestProfile }) {
  const [pending, startTransition] = useTransition();
  return (
    <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border bg-surface-secondary px-3 py-1 text-xs">
      <span className="flex items-center gap-2 font-medium">
        <FlaskConical aria-hidden size={15} />
        Local test mode
        <span className="hidden font-normal text-muted sm:inline">Isolated data</span>
      </span>
      <Dropdown>
        <Button variant="ghost" size="sm" isPending={pending} aria-label={`Switch test profile: ${profiles[profile]}`}>
          {profiles[profile]} <ChevronDown aria-hidden size={14} />
        </Button>
        <Dropdown.Popover placement="bottom end">
          <Dropdown.Menu aria-label="Test profile">
            {(Object.keys(profiles) as TestProfile[]).map(key => (
              <Dropdown.Item key={key} id={key} textValue={profiles[key]}
                onAction={() => { if (profile !== key) startTransition(() => switchTestProfile(key)); }}>
                <Check aria-hidden size={14} className={profile === key ? "" : "invisible"} />
                {profiles[key]}
              </Dropdown.Item>
            ))}
          </Dropdown.Menu>
        </Dropdown.Popover>
      </Dropdown>
    </div>
  );
}
