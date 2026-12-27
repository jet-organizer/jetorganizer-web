"use client";

import { Button, Chip, Link, Table, ToggleButton, ToggleButtonGroup, type SortDescriptor } from "@heroui/react";
import { CircleAlert, CircleCheck, Clock3, Files, Infinity as InfinityIcon, LayoutGrid, List, ListFilter, Plus, Search } from "lucide-react";
import { useRef, useState } from "react";
import { usersPath } from "@/features/dashboard/navigation";
import { useMockMode } from "@/features/settings/view-models/use-mock-mode";
import { EmptyState } from "@/shared/ui/empty-state";
import { ModuleLoading } from "@/shared/ui/module-loading";
import { RecordFilter, RecordPagination, RecordToolbar } from "@/shared/ui/record-table-controls";
import { browseDocuments, kinds, localDate, type CrewRecord, type Kind, type Member } from "../models/record";
import { sampleDocuments, sampleDocumentsPath, samplePilot } from "../models/sample";
import { CrewDialog, type Dialog } from "./crew-dialog";
import { documentColumns, DocumentResults } from "./document-results";
import { documentIcons } from "./document-status";
import "./documents.css";

type Props = { members: Member[]; records: CrewRecord[]; memberId?: string; unavailable?: boolean };
const types = [
  { label: "All types", icon: Files },
  ...Object.entries(kinds).map(([key, label]) => ({ label, icon: documentIcons[key as Kind] })),
];
const statuses = [
  { label: "All statuses", icon: ListFilter },
  { label: "Due soon", icon: Clock3 },
  { label: "Expired", icon: CircleAlert },
  { label: "Current", icon: CircleCheck },
  { label: "No expiration", icon: InfinityIcon },
];
const viewKey = "jetorganizer.documents.view";

function initialView() {
  try {
    return localStorage.getItem(viewKey) === "list" ? "list" : "grid";
  } catch {
    return "grid";
  }
}

export function CrewDocuments({ example, ...props }: Props & { example?: boolean }) {
  const mock = useMockMode();
  if (mock === null) return <ModuleLoading label="Loading crew documents" />;
  if (mock || example) {
    return <DocumentList key="sample" members={[samplePilot]} records={sampleDocuments} sample />;
  }
  return <DocumentList {...props} />;
}

function DocumentList({ members, records, memberId, unavailable, sample }: Props & { sample?: boolean }) {
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [message, setMessage] = useState("");
  const [view, setView] = useState(initialView);
  const [search, setSearch] = useState("");
  const [type, setType] = useState(types[0].label);
  const [status, setStatus] = useState(statuses[0].label);
  const [sort, setSort] = useState<SortDescriptor>({ column: "expires", direction: "ascending" });
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(12);
  const [today] = useState(localDate);
  const inputRef = useRef<HTMLInputElement>(null);
  const selected = members.find(member => member.id === memberId);
  const canAdd = members.some(member => member.canManage);
  const visible = browseDocuments(records, members, today, { search, type, status, sort });
  const currentPage = Math.min(page, Math.max(1, Math.ceil(visible.length / pageSize)));
  const start = (currentPage - 1) * pageSize;

  function open(next: Dialog) {
    setMessage("");
    setDialog(next);
  }

  function resetFilters() {
    setSearch("");
    setType(types[0].label);
    setStatus(statuses[0].label);
    setPage(1);
  }

  function changeSort(value: SortDescriptor) {
    setSort(value);
    setPage(1);
  }

  const sampleLink = !memberId && <Link href={sampleDocumentsPath} className="text-sm">View sample documents</Link>;
  if (unavailable || !members.length) {
    return <section className="flex min-h-full flex-col p-6">
      <EmptyState icon={Files} title="Crew documents" description={unavailable
        ? "Crew documents could not be loaded. Reload the page to try again."
        : "No users with crew roles are available in your organization."}>
        {!unavailable && <div className="flex flex-wrap items-center gap-4">
          <Link href={usersPath}>View users</Link>
          {sampleLink}
        </div>}
      </EmptyState>
    </section>;
  }
  const add = canAdd && <Button size="sm" className="rounded-lg" onPress={() => open({ mode: "new" })}>
    <Plus size={16} />Add document
  </Button>;
  return (
    <section className="record-table-view documents-view text-foreground" aria-labelledby="documents-heading">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          {selected && <Link href="/app/documents" className="mb-2 text-xs text-muted">All crew documents</Link>}
          <h1 id="documents-heading" className="flex items-center gap-2.5 text-xl leading-7 font-medium tracking-[-0.01em]">
            <Files aria-hidden size={19} strokeWidth={1.75} className="text-(--home-secondary)" />Crew documents
          </h1>
          {selected && <p className="mt-1 text-sm wrap-anywhere text-muted">{selected.name} · {selected.organization}</p>}
        </div>
        {sample && <Chip variant="soft" size="sm">Sample · Read only</Chip>}
        {!!records.length && add}
      </header>
      {message && <p role="status" className="mt-3 text-sm text-success">{message}</p>}
      {!records.length ? <EmptyState icon={Files} title="No documents yet"
        description={canAdd ? "Add a license, certificate, passport or training record for an eligible crew member." : "Saved crew records will appear here."}>
        <div className="flex flex-wrap items-center gap-4">{add}{sampleLink}</div>
      </EmptyState> : <>
        <RecordToolbar itemPlural="documents" inputRef={inputRef} search={search} onSearch={value => { setSearch(value); setPage(1); }}
          columns={documentColumns} sort={sort} onSort={changeSort}>
          <RecordFilter label="type" menuLabel="Document type" placeholder="Type" options={types} value={type}
            onChange={value => { setType(value); setPage(1); }} />
          <RecordFilter label="status" menuLabel="Document status" placeholder="Status" options={statuses} value={status}
            onChange={value => { setStatus(value); setPage(1); }} />
          <ToggleButtonGroup aria-label="Document view" selectionMode="single" size="sm" disallowEmptySelection
            className="document-switch" selectedKeys={[view]} onSelectionChange={keys => {
              const next = keys.has("list") ? "list" : "grid";
              setView(next);
              try { localStorage.setItem(viewKey, next); } catch { /* Keep the selection in memory. */ }
            }}>
            <ToggleButton isIconOnly id="grid" aria-label="Grid view"><LayoutGrid /></ToggleButton>
            <ToggleButton isIconOnly id="list" aria-label="List view"><List /></ToggleButton>
          </ToggleButtonGroup>
        </RecordToolbar>
        {!visible.length ? <EmptyState icon={Search} title="No matching documents" description="Try another search or clear your filters.">
          <Button className="rounded-full" onPress={() => { resetFilters(); inputRef.current?.focus(); }}>Clear search and filters</Button>
        </EmptyState> : (
          <Table variant="secondary">
            <DocumentResults grid={view === "grid"} items={visible.slice(start, start + pageSize)} sort={sort} onSort={changeSort} open={open} />
            <RecordPagination count={visible.length} itemName="document" itemPlural="documents" pageSize={pageSize}
              setPageSize={setPageSize} currentPage={currentPage} setPage={setPage} sizes={[12, 24, 48]} />
          </Table>
        )}
      </>}
      {dialog && <CrewDialog members={members} dialog={dialog} close={success => {
        setDialog(null);
        if (success) {
          setMessage(success);
          resetFilters();
        }
      }} />}
    </section>
  );
}
