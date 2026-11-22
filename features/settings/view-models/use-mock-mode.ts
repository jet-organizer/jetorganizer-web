"use client";

import { useSyncExternalStore } from "react";

const storageKey = "jetorganizer.mock-mode";
const changeEvent = "jetorganizer:mock-mode-change";
let unsavedMode: boolean | null = null;

function getMockMode() {
  if (unsavedMode !== null) return unsavedMode;

  try {
    return window.localStorage.getItem(storageKey) !== "off";
  } catch {
    return true;
  }
}

function subscribe(onChange: () => void) {
  function handleStorage(event: StorageEvent) {
    if (event.key === storageKey || event.key === null) onChange();
  }

  window.addEventListener(changeEvent, onChange);
  window.addEventListener("storage", handleStorage);
  return () => {
    window.removeEventListener(changeEvent, onChange);
    window.removeEventListener("storage", handleStorage);
  };
}

export function setMockMode(enabled: boolean) {
  try {
    window.localStorage.setItem(storageKey, enabled ? "on" : "off");
    unsavedMode = null;
  } catch {
    unsavedMode = enabled;
  }

  window.dispatchEvent(new Event(changeEvent));
}

export function useMockMode() {
  return useSyncExternalStore(subscribe, getMockMode, () => null);
}
