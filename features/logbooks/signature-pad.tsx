"use client";

import { Button } from "@heroui/react";
import { useRef, useState, type PointerEvent } from "react";
import type { Point } from "./corrections";

export function SignaturePad({ points, change, disabled }: {
  points: Point[]; change: (points: Point[]) => void; disabled: boolean;
}) {
  const pointer = useRef<number | null>(null);
  const [cursor, setCursor] = useState({ x: 300, y: 80, down: false });
  const append = (point: Point) => {
    if (disabled || points.length >= 2000) return;
    const last = points.at(-1);
    if (point.start || point.x !== last?.x || point.y !== last.y) change([...points, point]);
  };
  function draw(event: PointerEvent<SVGSVGElement>, start = false) {
    if (disabled || !event.isPrimary) return;
    const svg = event.currentTarget;
    if (start) {
      if (event.button !== 0) return;
      svg.setPointerCapture(event.pointerId);
      pointer.current = event.pointerId;
    }
    if (pointer.current !== event.pointerId) return;
    const rect = svg.getBoundingClientRect();
    const coordinate = (value: number, max: number) => Math.min(max, Math.max(0, Math.round(value * max)));
    append({ x: coordinate((event.clientX - rect.left) / rect.width, 600),
      y: coordinate((event.clientY - rect.top) / rect.height, 160), ...(start && { start: true }) });
  }
  return <section className="grid gap-1.5">
    <div className="flex items-center justify-between">
      <h3 className="font-medium">New signature</h3>
      <Button size="sm" variant="ghost" type="button" isDisabled={disabled || !points.length}
        onPress={() => { change([]); setCursor({ ...cursor, down: false }); }}>Clear</Button>
    </div>
    <svg role="application" aria-label="Signature pad" aria-describedby="signature-help" tabIndex={disabled ? -1 : 0}
      className="group aspect-[600/160] w-full touch-none select-none rounded-field border border-border bg-field text-foreground focus-visible:outline-2 focus-visible:outline-focus"
      viewBox="0 0 600 160" preserveAspectRatio="none"
      onPointerDown={e => draw(e, true)} onPointerMove={e => draw(e)}
      onLostPointerCapture={() => { pointer.current = null; }}
      onKeyDown={event => {
        if (disabled || ![" ", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"].includes(event.key)) return;
        event.preventDefault();
        const down = event.key === " " ? !cursor.down : cursor.down;
        const x = Math.min(600, Math.max(0, cursor.x + (event.key === "ArrowLeft" ? -5 : event.key === "ArrowRight" ? 5 : 0)));
        const y = Math.min(160, Math.max(0, cursor.y + (event.key === "ArrowUp" ? -5 : event.key === "ArrowDown" ? 5 : 0)));
        setCursor({ x, y, down });
        if (down) append({ x, y, ...(!cursor.down && { start: true }) });
      }}>
      <path d={points.map(p => (p.start ? "M" : "L") + p.x + " " + p.y).join(" ")}
        stroke="currentColor" strokeWidth={2.5} fill="none" strokeLinejoin="round" strokeLinecap="round" />
      <circle className="hidden group-focus-visible:block" cx={cursor.x} cy={cursor.y} r={5}
        fill={cursor.down ? "currentColor" : "none"} stroke="currentColor" />
    </svg>
    <p id="signature-help" className="text-xs text-muted">Draw with a pointer, or use Space to lift or lower the pen and arrow keys to move.</p>
    {points.length >= 2000 && <p role="alert" className="text-danger">Signature limit reached. Clear and sign again.</p>}
  </section>;
}
