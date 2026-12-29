import type { Metadata } from "next";
import { RepairReport } from "@/features/logbooks/repair-report";

export const metadata: Metadata = {
  title: "Repair request | JetOrganizer", robots: { index: false, follow: false }, referrer: "no-referrer",
};

export default function RepairPage() {
  return <main className="flex min-h-dvh items-center justify-center bg-surface-secondary p-4">
    <RepairReport />
  </main>;
}
