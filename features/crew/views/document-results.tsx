"use client";

import { Button, Card, Table, type SortDescriptor } from "@heroui/react";
import {
  CalendarDays, Eye, Files, FileText, Paperclip, Radio, UserRound,
} from "lucide-react";
import Image from "next/image";
import { useState } from "react";
import { formatRecordDate, RecordTableActions } from "@/shared/ui/record-table";
import { type DocumentItem } from "../models/record";
import { attachmentUrl, sampleTraining } from "../models/sample";
import { AttachmentPreview } from "./attachment-preview";
import type { Dialog } from "./crew-dialog";
import { documentIcons, DocumentStatus } from "./document-status";

export const documentColumns = [
  { id: "name", label: "Name", icon: FileText },
  { id: "type", label: "Type", icon: Files },
  { id: "crew", label: "Crew member", icon: UserRound },
  { id: "files", label: "Files", icon: Paperclip },
  { id: "expires", label: "Expiration", icon: CalendarDays },
  { id: "status", label: "Status", icon: Radio },
] as const;
type ItemProps = { item: DocumentItem; open: (dialog: Dialog) => void };

function Actions({ item, open }: ItemProps) {
  const { member, record } = item;
  const file = record.files.length === 1 ? record.files[0] : null;
  return (
    <RecordTableActions name={item.name + " · " + item.crew} readOnly={!member.canManage}
      onView={() => open({ mode: "view", record })}
      download={file ? { href: attachmentUrl(file), name: file.name } : undefined}
      onEdit={() => open({ mode: "edit", record })}
      onDelete={() => open({ mode: "delete", record })} />
  );
}

function FileCover({ item }: Pick<ItemProps, "item">) {
  const Icon = documentIcons[item.record.kind];
  return (
    <div aria-hidden className="document-cover" data-kind={item.record.kind}>
      {item.record === sampleTraining ? (
        <Image src="/samples/c172-recurrent-training.png" alt="" width={417} height={540} unoptimized
          className="mt-4 w-[72%] max-w-52 self-start rounded-t-sm border border-border" />
      ) : (
        <div className="document-paper">
          <Icon size={33} strokeWidth={1.45} />
          <span className="mt-3 h-1 w-16 rounded-full bg-current opacity-25" />
          <span className="mt-1.5 h-1 w-10 rounded-full bg-current opacity-15" />
        </div>
      )}
      {!!item.files && <span className="absolute right-2 bottom-2 flex items-center gap-1 rounded-md border border-border bg-surface px-1.5 py-0.5 text-[11px] text-foreground">
        <Paperclip size={12} />{item.files}
      </span>}
    </div>
  );
}

function DocumentCard({ item, open }: ItemProps) {
  const Icon = documentIcons[item.record.kind];
  const file = item.record.files[0];
  const [previewing, setPreviewing] = useState(false);
  return (
    <Card className="document-card relative min-w-0 gap-0 rounded-xl border border-border bg-surface p-2 shadow-none">
      <div className="flex items-center justify-between gap-1 pb-1.5 pl-1.5">
        <span className="flex items-center gap-2 text-[13px] text-(--home-secondary)">
          <Icon aria-hidden size={16} />{item.type}
        </span>
        <div className="relative z-10"><Actions item={item} open={open} /></div>
      </div>
      <div className="relative">
        <FileCover item={item} />
        {file && (
          <Button type="button" variant="ghost" aria-label={`Preview ${file.name} for ${item.crew}`}
            aria-haspopup="dialog" onPress={() => setPreviewing(true)}
            className="group absolute inset-0 z-10 h-full w-full rounded-lg bg-transparent hover:bg-foreground/5">
            <span className="flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-medium text-foreground opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <Eye aria-hidden size={15} />Preview
            </span>
          </Button>
        )}
      </div>
      <div className="flex flex-1 flex-col px-1.5 pt-3 pb-1.5">
        <h2 className="truncate text-sm font-medium" title={item.name}>{item.name}</h2>
        <p className="mt-1 truncate text-xs text-(--home-secondary)" title={item.crew + " · " + item.member.organization}>
          {item.crew} · {item.member.organization}
        </p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-1.5 text-xs text-(--home-secondary)">
          <span>{item.expires ? "Expires " + formatRecordDate(item.expires) : "Issued " + formatRecordDate(item.record.issued)}</span>
          <DocumentStatus status={item.status} />
        </div>
      </div>
      <Button variant="ghost" aria-label={`Open ${item.name} for ${item.crew}`}
        className="absolute inset-0 z-[1] h-full w-full rounded-xl bg-transparent hover:bg-transparent"
        onPress={() => open({ mode: "view", record: item.record })} />
      {previewing && file && <AttachmentPreview files={item.record.files} close={() => setPreviewing(false)} />}
    </Card>
  );
}

function DocumentName({ item, open }: ItemProps) {
  const Icon = documentIcons[item.record.kind];
  return (
    <Button variant="ghost" onPress={() => open({ mode: "view", record: item.record })}
      className="h-auto min-h-0 max-w-full min-w-0 justify-start gap-2 rounded-sm p-0 text-left text-[13.5px] font-medium wrap-anywhere whitespace-normal">
      <Icon aria-hidden size={16} className="shrink-0 text-muted" />{item.name}
    </Button>
  );
}

type ResultsProps = {
  items: DocumentItem[];
  open: ItemProps["open"];
  grid: boolean;
  sort: SortDescriptor;
  onSort: (value: SortDescriptor) => void;
};

export function DocumentResults({ items, grid, sort, onSort, open }: ResultsProps) {
  if (grid) return (
    <ul className="document-grid" aria-label="Documents">
      {items.map(item => <li className="min-w-0" key={item.id}><DocumentCard item={item} open={open} /></li>)}
    </ul>
  );

  return (
    <>
      <ul className="document-compact divide-y divide-separator" aria-label="Documents">
        {items.map(item => (
          <li key={item.id} className="flex items-start gap-2 py-3">
            <div className="min-w-0 flex-1 space-y-1.5">
              <DocumentName item={item} open={open} />
              <p className="text-xs wrap-anywhere text-(--home-secondary)">{item.crew} · {item.type} · {item.files} {item.files === 1 ? "file" : "files"}</p>
              <div className="flex flex-wrap items-center gap-2 text-xs text-(--home-secondary)">
                <DocumentStatus status={item.status} />{item.expires && "Expires " + formatRecordDate(item.expires)}
              </div>
            </div>
            <Actions item={item} open={open} />
          </li>
        ))}
      </ul>
      <Table.ScrollContainer className="document-scroll">
        <Table.Content aria-label="Documents" className="record-table-grid document-table" sortDescriptor={sort} onSortChange={onSort}>
          <Table.Header>
            {documentColumns.map(({ id, label, icon: Icon }) => (
              <Table.Column key={id} id={id} isRowHeader={id === "name"} allowsSorting textValue={label}>
                {({ sortDirection }) => (
                  <Table.SortableColumnHeader sortDirection={sortDirection} className="justify-start gap-1.5">
                    <Icon aria-hidden size={15} className="shrink-0 text-muted" />{label}
                  </Table.SortableColumnHeader>
                )}
              </Table.Column>
            ))}
            <Table.Column className="w-14"><span className="sr-only">Actions</span></Table.Column>
          </Table.Header>
          <Table.Body items={items}>
            {item => (
              <Table.Row textValue={item.name}>
                <Table.Cell><DocumentName item={item} open={open} /></Table.Cell>
                <Table.Cell>{item.type}</Table.Cell>
                <Table.Cell>{item.crew}<div className="text-xs text-muted">{item.member.organization}</div></Table.Cell>
                <Table.Cell>{item.files || "—"}</Table.Cell>
                <Table.Cell>{item.expires ? formatRecordDate(item.expires) : "—"}</Table.Cell>
                <Table.Cell><DocumentStatus status={item.status} /></Table.Cell>
                <Table.Cell><Actions item={item} open={open} /></Table.Cell>
              </Table.Row>
            )}
          </Table.Body>
        </Table.Content>
      </Table.ScrollContainer>
    </>
  );
}
