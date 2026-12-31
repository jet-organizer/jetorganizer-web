"use client";

import { Button, Chip, Dropdown, Table, type SortDescriptor } from "@heroui/react";
import { CircleCheck, CircleMinus, Download, Ellipsis, Eye, Files, ListFilter, Pencil, PlaneLanding, Plus, Search, Trash2, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { EmptyState } from "./empty-state";
import { ModuleLoading } from "./module-loading";
import { RecordFilter, RecordPagination, RecordToolbar } from "./record-table-controls";
import "./record-table.css";

const statuses = [
  { label: "All statuses", icon: ListFilter },
  { label: "Active", icon: CircleCheck },
  { label: "Inactive", icon: CircleMinus },
] as const;
const dateFormat = new Intl.DateTimeFormat("en-US", {
  month: "2-digit",
  day: "2-digit",
  year: "numeric",
  timeZone: "UTC",
});

export function formatRecordDate(value: string) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? "—" : dateFormat.format(date);
}

type RecordColumn<Id extends string> = {
  id: Id;
  label: string;
  icon: LucideIcon;
  isRowHeader?: boolean;
  className?: string;
  format?: (value: string) => string;
};

type RecordTableProps<Id extends string, Row extends Record<Id, string> & TableRecord> = {
  headingId: string;
  title: string;
  icon: LucideIcon;
  itemName: string;
  itemPlural?: string;
  columns: readonly [RecordColumn<Id>, ...RecordColumn<Id>[]];
  comparators?: Partial<Record<NoInfer<Id>, (first: Row, second: Row) => number>>;
  defaultSort: NoInfer<Id>;
  rows: readonly Row[];
  isLoading: boolean;
  emptyDescription: string;
  onAdd?: () => void;
  addLabel?: string | null;
  statusOptions?: readonly { label: string; icon: LucideIcon }[];
  summary?: ReactNode;
  secondaryFilter?: {
    label: string;
    options: readonly { label: string; icon: LucideIcon }[];
    getValue: (row: Row) => string;
  };
  matchesStatus?: (row: Row, status: string) => boolean;
  renderStatus?: (row: Row, badge: ReactNode) => ReactNode;
  positiveStatus?: string;
  newestFirst?: boolean;
  renderRowActions: (row: Row) => ReactNode;
};

type TableRecord = { id: string; status: string; searchText?: string };

export function RecordTable<Id extends string, Row extends Record<Id, string> & TableRecord>(
  props: RecordTableProps<Id, Row>,
) {
  const {
    headingId, title, icon: Icon, itemName, itemPlural = itemName, rows, isLoading,
    emptyDescription, onAdd,
  } = props;

  if (isLoading) return <ModuleLoading label={`Loading ${itemPlural}`} />;

  const isEmpty = rows.length === 0;
  const addButton = props.addLabel === null || (props.addLabel && !onAdd) ? null : (
    <Button
      size={isEmpty ? "md" : "sm"}
      variant="primary"
      className={isEmpty ? "rounded-full" : "rounded-lg"}
      isDisabled={!onAdd}
      onPress={onAdd}
    >
      {!isEmpty && <Plus aria-hidden="true" size={16} />}
      {props.addLabel ?? `Add ${itemName}`}
    </Button>
  );

  return (
    <section aria-labelledby={headingId} className="record-table-view text-foreground" data-wide={props.columns.length > 4} data-dense={props.columns.length >= 8}>
      {isEmpty ? (
        <EmptyState headingId={headingId} icon={Icon} title={title} description={emptyDescription}>
          {addButton}
        </EmptyState>
      ) : (
        <>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 id={headingId} className="flex items-center gap-2.5 text-xl leading-7 font-medium tracking-[-0.01em]">
              <Icon aria-hidden="true" size={19} strokeWidth={1.75} className="text-(--home-secondary)" />
              {title}
            </h1>
            {addButton}
          </div>
          {props.summary}
          <RecordTableContent {...props} />
        </>
      )}
    </section>
  );
}

function RecordTableContent<Id extends string, Row extends Record<Id, string> & TableRecord>({
  headingId, itemName, itemPlural = itemName, rows, columns, comparators, defaultSort, newestFirst, renderRowActions,
  statusOptions = statuses, positiveStatus = "Active", secondaryFilter, matchesStatus, renderStatus,
}: RecordTableProps<Id, Row>) {
  const itemTitle = itemPlural.charAt(0).toUpperCase() + itemPlural.slice(1);
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState("All statuses");
  const [filter, setFilter] = useState("");
  const [sort, setSort] = useState<SortDescriptor>({
    column: defaultSort,
    direction: newestFirst ? "descending" : "ascending",
  });
  const [pageSize, setPageSize] = useState(5);
  const [page, setPage] = useState(1);

  const sortColumn = columns.find(({ id }) => id === sort.column) ?? columns[0];
  const compare = comparators?.[sortColumn.id];
  const query = search.trim().toLocaleLowerCase("en-US");
  const filteredRows = rows
    .filter((row) => status === "All statuses" || (matchesStatus ? matchesStatus(row, status) : row.status === status))
    .filter((row) => !filter || !secondaryFilter || secondaryFilter.getValue(row) === filter)
    .filter((row) => row.searchText?.toLocaleLowerCase("en-US").includes(query) || columns.some(({ id, format }) => {
      const value = row[id];
      return value.toLocaleLowerCase("en-US").includes(query)
        || format?.(value).toLocaleLowerCase("en-US").includes(query);
    }))
    .sort((first, second) => {
      const order = compare?.(first, second) ?? first[sortColumn.id].localeCompare(second[sortColumn.id], "en-US");
      return sort.direction === "ascending" ? order : -order;
    });
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const visibleRows = filteredRows.slice(pageStart, pageStart + pageSize);
  const primary = columns.find(({ isRowHeader }) => isRowHeader) ?? columns[0];

  function renderActions(row: Row) {
    return (
      <div className="flex min-w-max shrink-0 items-center gap-1 whitespace-nowrap empty:hidden">
        {renderRowActions(row)}
      </div>
    );
  }

  function renderValue(row: Row, column: RecordColumn<Id>) {
    if (column.id === "status") {
      const badge = (
        <Chip color={row.status === positiveStatus ? "success" : "default"} size="sm" variant="soft" className="gap-1.5 px-2">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
          {row.status}
        </Chip>
      );
      return renderStatus ? renderStatus(row, badge) : badge;
    }
    return column.format?.(row[column.id]) ?? row[column.id];
  }

  function changeSort(descriptor: SortDescriptor) {
    setSort(descriptor);
    setPage(1);
  }

  function clearSearchAndFilters() {
    setSearch("");
    setStatus("All statuses");
    setFilter("");
    setPage(1);
    searchInput.current?.focus();
  }

  return (
    <>
      <RecordToolbar itemPlural={itemPlural} search={search} inputRef={searchInput}
        onSearch={value => { setSearch(value); setPage(1); }}
        columns={columns} sort={sort} onSort={changeSort}>
        {secondaryFilter && <RecordFilter label={secondaryFilter.label} menuLabel={secondaryFilter.label}
          placeholder={secondaryFilter.options[0].label} options={secondaryFilter.options}
          value={filter || secondaryFilter.options[0].label}
          onChange={value => { setFilter(value === secondaryFilter.options[0].label ? "" : value); setPage(1); }} />}
        <RecordFilter label="status" menuLabel={`${itemTitle} status`} placeholder={secondaryFilter ? "Status" : "Filter"} options={statusOptions}
          value={status} onChange={value => { setStatus(value); setPage(1); }} />
      </RecordToolbar>

      {filteredRows.length === 0 ? (
        <EmptyState icon={Search} title={`No matching ${itemPlural}`} description="Try a different search or clear your filters.">
          <Button variant="primary" className="rounded-full" onPress={clearSearchAndFilters}>
            Clear search and filters
          </Button>
        </EmptyState>
      ) : (
        <Table variant="secondary">
          <ul className="record-list" aria-labelledby={headingId}>
            {visibleRows.map((row) => (
              <li key={row.id} className="min-w-0 rounded-[9px] border border-border px-3 py-2.5">
                <div className="flex items-center justify-between gap-2">
                  <h2 className="text-sm font-medium wrap-anywhere">{renderValue(row, primary)}</h2>
                  {renderActions(row)}
                </div>
                <dl className="mt-1 grid gap-1.5 text-[13px]">
                  {columns.filter(({ id }) => id !== primary.id).map((column) => (
                    <div key={column.id} className="flex items-baseline justify-between gap-2">
                      <dt className="shrink-0 text-(--home-secondary)">{column.label}</dt>
                      <dd className="text-right wrap-anywhere">{renderValue(row, column)}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ul>
          <Table.ScrollContainer className="record-table-scroll">
            <Table.Content aria-labelledby={headingId} className="record-table-grid" sortDescriptor={sort} onSortChange={changeSort}>
              <Table.Header>
                {columns.map(({ id, label, icon: Icon, isRowHeader }) => (
                  <Table.Column key={id} id={id} isRowHeader={isRowHeader} allowsSorting textValue={label} className={id === "email" ? "w-[24%]" : undefined}>
                    {({ sortDirection }) => (
                      <Table.SortableColumnHeader sortDirection={sortDirection} className="justify-start gap-1.5">
                        <Icon aria-hidden="true" className="shrink-0 text-muted" size={15} />
                        {label}
                      </Table.SortableColumnHeader>
                    )}
                  </Table.Column>
                ))}
                <Table.Column className="w-px"><span className="sr-only">Actions</span></Table.Column>
              </Table.Header>
              <Table.Body items={visibleRows}>
                {(row) => (
                  <Table.Row>
                    {columns.map((column) => (
                      <Table.Cell key={column.id} className={column.isRowHeader ? "font-medium text-foreground" : column.className}>
                        {renderValue(row, column)}
                      </Table.Cell>
                    ))}
                    <Table.Cell>{renderActions(row)}</Table.Cell>
                  </Table.Row>
                )}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
          <RecordPagination count={filteredRows.length} itemName={itemName} itemPlural={itemPlural}
            pageSize={pageSize} setPageSize={setPageSize} currentPage={currentPage} setPage={setPage} />
        </Table>
      )}
    </>
  );
}

export function RecordActionMenu({ name, children }: { name: string; children: ReactNode }) {
  return (
    <Dropdown>
      <Button
        aria-label={`Actions for ${name}`}
        isIconOnly
        size="sm"
        variant="ghost"
      >
        <Ellipsis aria-hidden="true" size={16} />
      </Button>
      <Dropdown.Popover placement="bottom end" className="record-actions-popover">
        <Dropdown.Menu aria-label={`Actions for ${name}`}>
          {children}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

export function RecordTableActions({ name, onEdit, onDelete, onDocuments, onActivity, onView, download, readOnly }: {
  name: string;
  onActivity?: () => void;
  onDocuments?: () => void;
  onView?: () => void;
  download?: { href: string; name: string };
  readOnly?: boolean;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
  return (
    <RecordActionMenu name={name}>
      {onView && <Dropdown.Item id="view" textValue="View details" onAction={onView}>
        <Eye aria-hidden="true" size={14} />
        View details
      </Dropdown.Item>}
      {download && <Dropdown.Item id="download" textValue="Download" href={download.href} download={download.name}>
        <Download aria-hidden="true" size={14} />
        Download
      </Dropdown.Item>}
      {onDocuments && <Dropdown.Item id="documents" textValue="Crew documents" onAction={onDocuments}>
        <Files aria-hidden="true" size={14} />
        Crew documents
      </Dropdown.Item>}
      {onActivity && !readOnly && <Dropdown.Item id="activity" textValue="Pilot activity" onAction={onActivity}>
        <PlaneLanding aria-hidden="true" size={14} />
        Pilot activity
      </Dropdown.Item>}
      {!readOnly && <Dropdown.Item id="edit" textValue="Edit" isDisabled={!onEdit} onAction={onEdit}>
        <Pencil aria-hidden="true" size={14} />
        Edit
      </Dropdown.Item>}
      {!readOnly && <Dropdown.Item id="delete" textValue="Delete" isDisabled={!onDelete} onAction={onDelete} variant="danger">
        <Trash2 aria-hidden="true" size={14} />
        Delete
      </Dropdown.Item>}
    </RecordActionMenu>
  );
}
