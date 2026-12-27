import { Button, Popover } from "@heroui/react";
import { CircleHelp } from "lucide-react";

export function DashboardHelp({ placement = "bottom end" }: { placement?: "bottom end" | "top start" }) {
  return (
    <Popover>
      <Button
        isIconOnly
        size="sm"
        variant="ghost"
        aria-label="Help"
        className="shrink-0 text-inherit"
      >
        <CircleHelp aria-hidden="true" className="size-[18px]" strokeWidth={1.75} />
      </Button>
      <Popover.Content placement={placement} className="selection-panel w-64">
        <Popover.Dialog>
          <Popover.Heading>Help</Popover.Heading>
          <p className="mt-2 text-sm text-muted">
            Use Search to find a dashboard section. Press <kbd>⌘ K</kbd> on Mac or{" "}
            <kbd>Ctrl K</kbd> on Windows.
          </p>
        </Popover.Dialog>
      </Popover.Content>
    </Popover>
  );
}
