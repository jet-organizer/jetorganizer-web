"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Aircraft } from "../models/aircraft";

type PreviewAircraft = Aircraft & { details: Record<string, string> };

const storageKey = "jetorganizer.preview-aircraft";
const changeEvent = "jetorganizer:preview-aircraft-change";

function readSnapshot() {
  try {
    return window.sessionStorage.getItem(storageKey) ?? "[]";
  } catch {
    return "[]";
  }
}

function readAircraft(snapshot: string): PreviewAircraft[] {
  try {
    const records: PreviewAircraft[] = JSON.parse(snapshot);
    return Array.isArray(records) ? records : [];
  } catch {
    return [];
  }
}

function subscribe(notify: () => void) {
  window.addEventListener(changeEvent, notify);
  return () => window.removeEventListener(changeEvent, notify);
}

export function usePreviewAircraft() {
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, () => "[]");
  return useMemo(() => readAircraft(snapshot), [snapshot]);
}

export function savePreviewAircraft(details: Record<string, string>) {
  const records = readAircraft(readSnapshot());
  const { owner, registration, type, nextMaintenanceDate } = details;

  if (records.some((aircraft) => aircraft.registration === registration)) {
    return "An aircraft with this registration already exists in this session.";
  }

  const aircraft: PreviewAircraft = {
    id: window.crypto.randomUUID(),
    owner,
    registration,
    type,
    status: "Active",
    hasScheduledMaintenance: Boolean(nextMaintenanceDate),
    details,
  };

  try {
    window.sessionStorage.setItem(storageKey, JSON.stringify([...records, aircraft]));
  } catch {
    return "Aircraft could not be saved in this browser session.";
  }

  window.dispatchEvent(new Event(changeEvent));
  return null;
}
