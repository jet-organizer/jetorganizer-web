import type { Metadata } from "next";
import { LoginView } from "@/features/auth/views/login-view";
import { InvitationForm } from "@/features/auth/views/invitation-form";

export const metadata: Metadata = {
  title: "Accept invitation | JetOrganizer",
  referrer: "no-referrer",
  robots: { index: false },
};

export default function InvitationPage() {
  return <LoginView invitation><InvitationForm /></LoginView>;
}
