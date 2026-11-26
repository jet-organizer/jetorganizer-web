"use client";

import { useMemo, useSyncExternalStore } from "react";
import type { Account } from "../models/account";
import type { NewAccount } from "../models/new-account";

type PreviewAccount = Account & Pick<NewAccount, "account" | "settings"> & { logo: string | null };
const storageKey = "jetorganizer.preview-accounts";
const changeEvent = "jetorganizer:preview-accounts-change";
const emptySnapshot = "[]";

function readSnapshot() {
  try {
    return window.sessionStorage.getItem(storageKey) ?? emptySnapshot;
  } catch {
    return emptySnapshot;
  }
}

function readAccounts(snapshot: string): PreviewAccount[] {
  try {
    const accounts: PreviewAccount[] = JSON.parse(snapshot);
    return Array.isArray(accounts) ? accounts : [];
  } catch {
    return [];
  }
}

function subscribe(notify: () => void) {
  window.addEventListener(changeEvent, notify);
  return () => window.removeEventListener(changeEvent, notify);
}

export function usePreviewAccounts() {
  const snapshot = useSyncExternalStore(subscribe, readSnapshot, () => emptySnapshot);
  return useMemo(() => readAccounts(snapshot), [snapshot]);
}

export async function savePreviewAccount(id: string, { account, settings, file }: NewAccount) {
  try {
    const logo = file ? await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(reader.error);
      reader.readAsDataURL(file);
    }) : null;
    const accounts = readAccounts(readSnapshot());
    if (accounts.some((existing) => existing.id === id)) return null;
    const record: PreviewAccount = {
      id,
      company: account.account_name,
      contactName: `${account.contact_first_name} ${account.contact_last_name}`,
      email: account.contact_email,
      accountType: account.is_company ? "Company" : "Person",
      createdAt: new Date().toISOString(),
      status: "Active",
      account,
      settings,
      logo,
    };
    window.sessionStorage.setItem(storageKey, JSON.stringify([...accounts, record]));
    window.dispatchEvent(new Event(changeEvent));
    return null;
  } catch {
    return "The account could not be saved in this browser session.";
  }
}
