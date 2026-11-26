import type { Metadata } from "next";
import { UsersTable } from "@/features/users/views/users-table";

export const metadata: Metadata = { title: "Users | JetOrganizer" };

export default function UsersPage() {
  return <UsersTable />;
}
