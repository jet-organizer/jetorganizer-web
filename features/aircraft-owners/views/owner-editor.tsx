import { notFound, redirect } from "next/navigation";
import { aircraftOwnersPath } from "@/features/dashboard/navigation";
import { getOwnerSession, loadOwner, loadOwnerAccounts } from "../models/owner-access";
import { OwnerForm } from "./owner-form";

export async function OwnerEditor({ params }: { params?: Promise<{ id: string }> }) {
  const session = await getOwnerSession();
  if (!session?.access.canManage) notFound();
  const id = (await params)?.id;
  const [accounts, initial] = await Promise.all([
    loadOwnerAccounts(session), id ? loadOwner(session, id) : undefined,
  ]);
  if (!accounts) throw new Error("The accounts list could not be loaded.");
  if (id && !initial) notFound();
  if (!accounts.length) redirect(aircraftOwnersPath);
  const fixedAccountId = initial?.accountId ?? session.access.accountId;
  if (fixedAccountId && !accounts.some(({ id }) => id === fixedAccountId)) notFound();
  return <OwnerForm key={initial?.revision ?? "new"} accounts={accounts} initial={initial ?? undefined} fixedAccountId={fixedAccountId} />;
}
