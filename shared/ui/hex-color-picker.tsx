"use client";

import { ColorArea, ColorField, ColorPicker, ColorSlider, ColorSwatch, Label, parseColor } from "@heroui/react";
import { ChevronDown } from "lucide-react";
import { useState } from "react";

const labelClass = "text-sm font-medium text-foreground";

export function HexColorPicker({
  label,
  name,
  defaultColor,
  isDisabled,
}: {
  label: string;
  name: string;
  defaultColor: string;
  isDisabled?: boolean;
}) {
  const [color, setColor] = useState(() => parseColor(defaultColor));
  const hex = color.toString("hex").toUpperCase();

  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <span aria-hidden="true" className={labelClass}>{label}</span>
      <input type="hidden" name={name} value={isDisabled ? "" : hex} />
      <ColorPicker value={color} onChange={setColor}>
        <ColorPicker.Trigger isDisabled={isDisabled} className="h-9 w-full gap-2 rounded-field border border-border bg-field px-3 text-field-foreground">
          <Label className="sr-only">{label}</Label>
          <ColorSwatch size="sm" />
          <span className="font-mono text-xs">{hex}</span>
          <ChevronDown aria-hidden="true" size={15} className="ml-auto text-muted" />
        </ColorPicker.Trigger>
        <ColorPicker.Popover className="w-64 gap-3 rounded-xl border border-border bg-surface p-3">
          <ColorArea
            aria-label="Saturation and brightness"
            className="max-w-full"
            colorSpace="hsb"
            xChannel="saturation"
            yChannel="brightness"
          >
            <ColorArea.Thumb />
          </ColorArea>
          <ColorSlider channel="hue" className="gap-1" colorSpace="hsb">
            <Label>Hue</Label>
            <ColorSlider.Output className="text-muted" />
            <ColorSlider.Track>
              <ColorSlider.Thumb />
            </ColorSlider.Track>
          </ColorSlider>
          <ColorField>
            <Label>Hex color</Label>
            <ColorField.Group variant="secondary" className="rounded-field border border-border bg-field">
              <ColorField.Input className="font-mono" />
            </ColorField.Group>
          </ColorField>
        </ColorPicker.Popover>
      </ColorPicker>
    </div>
  );
}
