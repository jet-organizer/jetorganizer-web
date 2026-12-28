"use client";

import { Button, Checkbox, Form, Input, Label } from "@heroui/react";
import { useActionState, useState } from "react";
import { saveAccountBranding } from "@/features/settings/models/branding-actions";
import { HexColorPicker } from "@/shared/ui/hex-color-picker";
import { AccountBrand } from "./account-brand";

function BrandColorField({ color }: { color: string | null }) {
  const [useDefaultColor, setUseDefaultColor] = useState(!color);

  return (
    <div className="flex flex-col gap-2">
      <Checkbox variant="secondary" isSelected={useDefaultColor} onChange={setUseDefaultColor}>
        <Checkbox.Content className="gap-2">
          <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
          Use the JetOrganizer color
        </Checkbox.Content>
      </Checkbox>
      <HexColorPicker
        label="Accent color"
        name="brandColor"
        defaultColor={color ?? "#202020"}
        isDisabled={useDefaultColor}
      />
    </div>
  );
}

export function AccountBrandingForm({
  color,
  logoUrl,
  accountName,
}: {
  color: string | null;
  logoUrl?: string;
  accountName: string;
}) {
  const [result, submit, isPending] = useActionState(saveAccountBranding, null);

  return (
    <Form action={submit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label htmlFor="account-logo">App logo</Label>
        <AccountBrand logoUrl={logoUrl} name={accountName} />
        <Input
          id="account-logo"
          name="logo"
          type="file"
          accept="image/png,image/jpeg,image/webp"
          aria-describedby="account-logo-description"
          className="h-auto rounded-field border border-border bg-field px-3 py-2 file:mr-2 file:cursor-pointer file:font-medium"
        />
        <p id="account-logo-description" className="text-xs text-muted">PNG, JPEG, or WebP. Up to 768 KB.</p>
        {logoUrl && (
          <Checkbox variant="secondary" name="removeLogo" value="on">
            <Checkbox.Content className="gap-2">
              <Checkbox.Control><Checkbox.Indicator /></Checkbox.Control>
              Use the JetOrganizer logo
            </Checkbox.Content>
          </Checkbox>
        )}
      </div>
      <BrandColorField key={color ?? ""} color={color} />
      {result && (
        <p role={result.success ? "status" : "alert"} className={result.success ? "text-sm text-foreground" : "text-sm text-danger"}>
          {result.message}
        </p>
      )}
      <Button type="submit" variant="primary" isPending={isPending} className="self-start">
        {isPending ? "Saving…" : "Save branding"}
      </Button>
    </Form>
  );
}
