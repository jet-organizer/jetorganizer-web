"use client";

import { Card, Description, Label, Switch } from "@heroui/react";
import { setMockMode, useMockMode } from "../view-models/use-mock-mode";

export function MockModeSettings() {
  const enabled = useMockMode();

  return (
    <Card className="gap-4 rounded-[9px] border border-border p-4 shadow-none sm:p-5">
      <Card.Content>
        <Switch isSelected={enabled ?? true} isDisabled={enabled === null} onChange={setMockMode}>
          <Switch.Content className="w-full justify-between">
            <Label className="text-sm font-medium">Mock mode</Label>
            <Switch.Control><Switch.Thumb /></Switch.Control>
          </Switch.Content>
          <Description className="text-[13px]">Show sample records and save new accounts for this browser session.</Description>
        </Switch>
      </Card.Content>
    </Card>
  );
}
