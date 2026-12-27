"use client";

import { Chip, Modal } from "@heroui/react";
import { Building2, CalendarDays, Paperclip, UserRound } from "lucide-react";
import { expirationState, kinds, localDate, titleOf, type CrewRecord, type Member } from "../models/record";
import { sampleDocuments } from "../models/sample";
import { AttachmentRow } from "./attachment-row";
import { documentIcons, DocumentStatus } from "./document-status";

const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "short", day: "numeric", year: "numeric", timeZone: "UTC",
});

function DateValue({ date }: { date: string }) {
  return <time dateTime={date}>{dateFormat.format(new Date(date))}</time>;
}

function detailRows({ kind, details }: CrewRecord) {
  switch (kind) {
    case "training":
      return [
        ["School or company", details.company],
        ["Aircraft type", details.aircraft],
        ["Grounding", details.grounding],
      ] as const;
    case "license":
      return [["License or document number", details.number], ["Issuing authority", details.authority]] as const;
    case "medical":
      return [["Medical class", details.medicalClass], ["Issuing authority", details.authority]] as const;
    case "passport":
      return [
        ["Passport number", details.number],
        ["Nationality", details.nationality],
        ["Birth date", <DateValue key="birth" date={details.birth} />],
      ] as const;
  }
}

function Validity({ record }: { record: CrewRecord }) {
  const dates = [
    { label: record.kind === "training" ? "Signoff date" : "Issue date", date: record.issued },
    { label: "30-day notice", date: record.notice },
    { label: "Expiration date", date: record.expires },
  ];
  return (
    <section className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
          <CalendarDays aria-hidden size={16} className="text-muted" />Validity
        </h3>
        <DocumentStatus status={expirationState(record, localDate())} />
      </div>
      <dl className="grid gap-3 rounded-[10px] bg-surface-secondary/60 p-3.5 @md:grid-flow-col @md:auto-cols-fr">
        {dates.map(({ label, date }) => date && (
          <div key={label} className="flex flex-wrap items-baseline justify-between gap-1 @md:flex-col">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="text-[13.5px] font-medium text-foreground tabular-nums"><DateValue date={date} /></dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

type Props = { record: CrewRecord; member: Member; close: () => void };

export function DocumentDetails({ record, member, close }: Props) {
  const Icon = documentIcons[record.kind];
  return (
    <Modal.Backdrop isOpen onOpenChange={open => { if (!open) close(); }}>
      <Modal.Container scroll="outside">
        <Modal.Dialog className="rounded-[13px] border border-border p-4 sm:max-w-[544px] sm:p-6">
          <Modal.CloseTrigger aria-label="Close document" />
          <Modal.Header className="gap-2 border-b border-separator pb-4">
            <div className="flex flex-wrap items-center gap-2 pr-9 text-[13px] font-medium text-muted">
              <Icon aria-hidden size={17} />{kinds[record.kind]}
              {sampleDocuments.includes(record) && <Chip size="sm" variant="soft">Sample</Chip>}
            </div>
            <Modal.Heading className="pr-5 text-xl leading-7 font-medium tracking-[-0.01em] wrap-anywhere">
              {titleOf(record)}
            </Modal.Heading>
            <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-[13px]">
              <span className="flex min-w-0 items-center gap-1.5 wrap-anywhere text-foreground">
                <UserRound aria-hidden size={15} className="shrink-0 text-muted" />
                <span className="sr-only">Crew member </span>{member.name}
              </span>
              <span className="flex min-w-0 items-center gap-1.5 wrap-anywhere text-muted">
                <Building2 aria-hidden size={15} className="shrink-0" />
                <span className="sr-only">Organization </span>{member.organization}
              </span>
            </div>
          </Modal.Header>
          <Modal.Body className="@container space-y-5 pt-2.5">
            <dl className="grid gap-3">
              {detailRows(record).map(([label, value]) => (
                <div key={label} className="grid gap-1 @sm:grid-cols-[38%_1fr] @sm:gap-4">
                  <dt className="text-[13px] leading-5 text-muted">{label}</dt>
                  <dd className="text-sm font-medium wrap-anywhere text-foreground">{value}</dd>
                </div>
              ))}
            </dl>
            <Validity record={record} />
            <section className="space-y-3 border-t border-separator pt-4">
              <h3 className="flex items-center gap-2 text-sm font-medium text-foreground">
                <Paperclip aria-hidden size={16} className="text-muted" />Attachments
                {!!record.files.length && <span className="text-xs text-muted">({record.files.length})</span>}
              </h3>
              {record.files.length ? record.files.map((file, index) => (
                <AttachmentRow key={file.id} files={record.files} index={index} />
              ))
                : <p className="text-[13px] text-muted">No files attached.</p>}
            </section>
          </Modal.Body>
        </Modal.Dialog>
      </Modal.Container>
    </Modal.Backdrop>
  );
}
