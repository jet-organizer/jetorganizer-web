"use client";

import { Button, Chip, Dropdown, Label, ListBox, Pagination, SearchField, Select, Spinner, Table, type SortDescriptor } from "@heroui/react";
import { ArrowDown, ArrowUp, ArrowUpDown, Ellipsis, ListFilter, Pencil, Trash2, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import "./record-table.css";

const statuses = ["All statuses", "Active", "Inactive"] as const;
const pageSizes = [5, 10, 25];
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
  defaultSort: NoInfer<Id>;
  rows: readonly Row[];
  isLoading: boolean;
  minWidth?: string;
  emptyDescription?: string;
  renderAddButton: (size: "sm" | "md") => ReactNode;
  renderRowActions: (row: Row) => ReactNode;
};

type TableRecord = { id: string; status: "Active" | "Inactive" };

export function RecordTable<Id extends string, Row extends Record<Id, string> & TableRecord>(
  props: RecordTableProps<Id, Row>,
) {
  const {
    headingId, title, icon: Icon, itemPlural = props.itemName, rows, isLoading,
    emptyDescription, renderAddButton,
  } = props;

  return (
    <section aria-labelledby={headingId} className="record-table-view bg-surface text-foreground">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
        <h1 id={headingId} className="flex items-center gap-2 text-sm font-semibold">
          <Icon aria-hidden="true" size={16} className="text-foreground" />
          {title}
        </h1>
        {rows.length > 0 && renderAddButton("sm")}
      </div>
      {isLoading ? (
        <div className="grid place-items-center py-12">
          <Spinner aria-label={`Loading ${itemPlural}`} />
        </div>
      ) : rows.length > 0 ? (
        <RecordTableContent {...props} />
      ) : (
        <RecordTableEmptyState icon={Icon} title={`No ${itemPlural} yet`} description={emptyDescription}>
          {renderAddButton("md")}
        </RecordTableEmptyState>
      )}
    </section>
  );
}

function RecordTableContent<Id extends string, Row extends Record<Id, string> & TableRecord>({
  headingId, icon, itemName, itemPlural = itemName, rows, columns, defaultSort, minWidth, renderRowActions,
}: RecordTableProps<Id, Row>) {
  const itemTitle = itemPlural.charAt(0).toUpperCase() + itemPlural.slice(1);
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]>("All statuses");
  const [sort, setSort] = useState<SortDescriptor>({
    column: defaultSort,
    direction: "ascending",
  });
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  const [page, setPage] = useState(1);

  const sortColumn = columns.find(({ id }) => id === sort.column) ?? columns[0];
  const SortDirectionIcon = sort.direction === "ascending" ? ArrowUp : ArrowDown;
  const query = search.trim().toLocaleLowerCase("en-US");
  const filteredRows = rows
    .filter((row) => status === "All statuses" || row.status === status)
    .filter((row) => columns.some(({ id, format }) => {
      const value = row[id];
      return value.toLocaleLowerCase("en-US").includes(query)
        || format?.(value).toLocaleLowerCase("en-US").includes(query);
    }))
    .sort((first, second) => {
      const order = first[sortColumn.id].localeCompare(second[sortColumn.id], "en-US");
      return sort.direction === "ascending" ? order : -order;
    });
  const pageCount = Math.max(1, Math.ceil(filteredRows.length / pageSize));
  const currentPage = Math.min(page, pageCount);
  const pageStart = (currentPage - 1) * pageSize;
  const visibleRows = filteredRows.slice(pageStart, pageStart + pageSize);

  function changeSort(descriptor: SortDescriptor) {
    setSort(descriptor);
    setPage(1);
  }

  function sortBy(column: Id) {
    changeSort({
      column,
      direction: column === sort.column && sort.direction === "ascending" ? "descending" : "ascending",
    });
  }

  function clearSearchAndFilters() {
    setSearch("");
    setStatus("All statuses");
    setPage(1);
    searchInput.current?.focus();
  }

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex flex-wrap gap-2">
          <Dropdown>
            <Button aria-label={`Sort by ${sortColumn.label}, ${sort.direction}`} size="sm" variant="outline" className="record-table-control">
              <ArrowUpDown aria-hidden="true" size={15} />
              {sortColumn.label}
              <SortDirectionIcon aria-hidden="true" size={14} />
            </Button>
            <Dropdown.Popover placement="bottom start">
              <Dropdown.Menu aria-label={`Sort ${itemPlural} by`}>
                {columns.map(({ id, label }) => (
                  <Dropdown.Item key={id} id={id} textValue={label} onAction={() => sortBy(id)}>
                    {label}
                    {id === sortColumn.id && <SortDirectionIcon aria-hidden="true" size={14} className="ml-auto" />}
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
          <Dropdown>
            <Button aria-label={`Filter by status, ${status}`} size="sm" variant="outline" className="record-table-control">
              <ListFilter aria-hidden="true" size={15} />
              {status === "All statuses" ? "Filter" : status}
            </Button>
            <Dropdown.Popover placement="bottom start">
              <Dropdown.Menu aria-label={`${itemTitle} status`} selectionMode="single" selectedKeys={[status]} disallowEmptySelection>
                {statuses.map((option) => (
                  <Dropdown.Item
                    key={option}
                    id={option}
                    textValue={option}
                    onAction={() => {
                      setStatus(option);
                      setPage(1);
                    }}
                  >
                    {option}
                    <Dropdown.ItemIndicator />
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
        <SearchField
          className="w-full sm:w-64"
          variant="secondary"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        >
          <Label className="sr-only">{`Search ${itemPlural}`}</Label>
          <SearchField.Group className="record-table-control [--field-background:var(--search-background)]">
            <SearchField.SearchIcon />
            <SearchField.Input ref={searchInput} placeholder="Search all fields..." />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>

      {filteredRows.length === 0 ? (
        <RecordTableEmptyState icon={icon} title={`No matching ${itemPlural}`} description="Try a different search or clear your filters.">
          <Button size="sm" variant="outline" onPress={clearSearchAndFilters}>
            Clear search and filters
          </Button>
        </RecordTableEmptyState>
      ) : (
        <Table variant="secondary">
          <Table.ScrollContainer>
            <Table.Content aria-labelledby={headingId} className="record-table-grid" style={{ minWidth }} sortDescriptor={sort} onSortChange={changeSort}>
              <Table.Header>
                {columns.map(({ id, label, icon: Icon, isRowHeader }) => (
                  <Table.Column key={id} id={id} isRowHeader={isRowHeader} allowsSorting textValue={label}>
                    {({ sortDirection }) => (
                      <Table.SortableColumnHeader sortDirection={sortDirection} className="justify-start gap-2">
                        <Icon aria-hidden="true" className="shrink-0 text-muted" size={15} />
                        {label}
                      </Table.SortableColumnHeader>
                    )}
                  </Table.Column>
                ))}
                <Table.Column className="w-24"><span className="sr-only">Actions</span></Table.Column>
              </Table.Header>
              <Table.Body items={visibleRows}>
                {(row) => (
                  <Table.Row>
                    {columns.map(({ id, isRowHeader, className, format }) => (
                      <Table.Cell key={id} className={isRowHeader ? `font-medium ${className ?? ""}` : className}>
                        {id === "status" ? (
                          <Chip color={row.status === "Active" ? "success" : "default"} size="sm" variant="soft">
                            <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                            {row.status}
                          </Chip>
                        ) : format?.(row[id]) ?? row[id]}
                      </Table.Cell>
                    ))}
                    <Table.Cell>{renderRowActions(row)}</Table.Cell>
                  </Table.Row>
                )}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
          <Table.Footer className="flex flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2.5">
            <p aria-live="polite" className="text-xs text-muted">
              {filteredRows.length} {filteredRows.length === 1 ? itemName : itemPlural}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <Select
                aria-label="Rows per page"
                className="flex-row items-center gap-2"
                value={String(pageSize)}
                onChange={(value) => {
                  setPageSize(Number(value));
                  setPage(1);
                }}
              >
                <span aria-hidden="true" className="whitespace-nowrap text-xs text-muted">Rows per page</span>
                <Select.Trigger className="record-table-control w-16">
                  <Select.Value />
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover>
                  <ListBox>
                    {pageSizes.map((size) => (
                      <ListBox.Item key={size} id={String(size)} textValue={String(size)}>
                        {size}
                        <ListBox.ItemIndicator />
                      </ListBox.Item>
                    ))}
                  </ListBox>
                </Select.Popover>
              </Select>
              <Pagination aria-label={`${itemTitle} pages`} className="w-auto" size="sm">
                <Pagination.Content>
                  <Pagination.Item>
                    <Pagination.Previous aria-label="Previous page" isDisabled={currentPage === 1} onPress={() => setPage(currentPage - 1)}>
                      <Pagination.PreviousIcon />
                    </Pagination.Previous>
                  </Pagination.Item>
                  <Pagination.Item>
                    <Pagination.Link aria-label={`Page ${currentPage} of ${pageCount}`} isActive>{currentPage}</Pagination.Link>
                  </Pagination.Item>
                  <Pagination.Item>
                    <Pagination.Next aria-label="Next page" isDisabled={currentPage === pageCount} onPress={() => setPage(currentPage + 1)}>
                      <Pagination.NextIcon />
                    </Pagination.Next>
                  </Pagination.Item>
                </Pagination.Content>
              </Pagination>
            </div>
          </Table.Footer>
        </Table>
      )}
    </>
  );
}

function RecordTableEmptyState({
  icon: Icon,
  title,
  description,
  children,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-col items-center px-4 py-12 text-center sm:py-20">
      <div aria-hidden="true" className="mb-6 grid size-16 place-items-center rounded-full bg-surface-secondary text-muted">
        <Icon size={28} strokeWidth={1.5} />
      </div>
      <div role="status" className="max-w-sm">
        <h2 className="text-xl font-semibold tracking-tight">{title}</h2>
        {description && <p className="mt-2 text-sm leading-6 text-muted">{description}</p>}
      </div>
      <div className="mt-5">{children}</div>
    </div>
  );
}

export function RecordTableActions({ name }: { name: string }) {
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
      <Dropdown.Popover placement="bottom end">
        <Dropdown.Menu disabledKeys={["edit", "delete"]}>
          <Dropdown.Item id="edit" textValue="Edit">
            <Pencil aria-hidden="true" size={14} />
            Edit
          </Dropdown.Item>
          <Dropdown.Item id="delete" textValue="Delete" variant="danger">
            <Trash2 aria-hidden="true" size={14} />
            Delete
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
