"use client";

import { Card, Description, Label, Switch } from "@heroui/react";
import { setMockMode, useMockMode } from "../view-models/use-mock-mode";

export function MockModeSettings() {
  const enabled = useMockMode();

  return (
    <Card className="mt-6 max-w-md border border-border p-5 shadow-none">
      <Card.Content>
        <Switch isSelected={enabled ?? true} isDisabled={enabled === null} onChange={setMockMode}>
          <Switch.Control>
            <Switch.Thumb />
          </Switch.Control>
          <Switch.Content>
            <Label>Mock mode</Label>
            <Description>Show sample records and save new accounts for this browser session.</Description>
          </Switch.Content>
        </Switch>
      </Card.Content>
    </Card>
  );
}
