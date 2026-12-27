import { Button, Tooltip } from "@heroui/react";
import type { CSSProperties, ReactNode } from "react";

type Props = {
  detail: string;
  className: string;
  style: CSSProperties;
  pending: boolean;
  onOpen?: () => void;
  children: ReactNode;
};

export function EventTrigger({ detail, className, style, pending, onOpen, children }: Props) {
  const card = { "aria-label": detail, className, style };
  return (
    <Tooltip delay={250} closeDelay={80}>
      {onOpen ? (
        <Button {...card} size="sm" variant="ghost" isDisabled={pending} onPress={onOpen}>
          {children}
        </Button>
      ) : (
        <Tooltip.Trigger {...card} role="group" tabIndex={0}>{children}</Tooltip.Trigger>
      )}
      <Tooltip.Content placement="top" className="max-w-72 rounded-lg px-3 py-2 text-xs break-normal wrap-anywhere">
        {detail}
      </Tooltip.Content>
    </Tooltip>
  );
}
