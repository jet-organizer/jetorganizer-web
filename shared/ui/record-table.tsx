"use client";

import { Button, Chip, Dropdown, Label, ListBox, Pagination, SearchField, Select, Spinner, Table, type SortDescriptor } from "@heroui/react";
import { ArrowDown, ArrowUp, ArrowUpDown, CircleCheck, CircleMinus, Ellipsis, ListFilter, Pencil, Plus, Rows3, Search, Trash2, type LucideIcon } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { EmptyState } from "./empty-state";
import { SelectionOption } from "./selection-option";
import "./record-table.css";

const statuses = [
  { label: "All statuses", icon: ListFilter },
  { label: "Active", icon: CircleCheck },
  { label: "Inactive", icon: CircleMinus },
] as const;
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
  emptyDescription: string;
  onAdd?: () => void;
  renderRowActions: (row: Row) => ReactNode;
};

type TableRecord = { id: string; status: "Active" | "Inactive" };

export function RecordTable<Id extends string, Row extends Record<Id, string> & TableRecord>(
  props: RecordTableProps<Id, Row>,
) {
  const {
    headingId, title, icon: Icon, itemName, itemPlural = itemName, rows, isLoading,
    emptyDescription, onAdd,
  } = props;

  const isEmpty = !isLoading && rows.length === 0;
  const addButton = (
    <Button
      size={isEmpty ? "md" : "sm"}
      variant="primary"
      className={isEmpty ? "rounded-full" : "rounded-lg"}
      isDisabled={!onAdd}
      onPress={onAdd}
    >
      {!isEmpty && <Plus aria-hidden="true" size={16} />}
      Add {itemName}
    </Button>
  );

  return (
    <section aria-labelledby={headingId} className="record-table-view text-foreground" data-wide={props.columns.length > 4}>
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
            {!isLoading && addButton}
          </div>
          {isLoading ? (
            <div className="grid flex-1 place-items-center py-12">
              <Spinner aria-label={`Loading ${itemPlural}`} />
            </div>
          ) : (
            <RecordTableContent {...props} />
          )}
        </>
      )}
    </section>
  );
}

function RecordTableContent<Id extends string, Row extends Record<Id, string> & TableRecord>({
  headingId, itemName, itemPlural = itemName, rows, columns, defaultSort, renderRowActions,
}: RecordTableProps<Id, Row>) {
  const itemTitle = itemPlural.charAt(0).toUpperCase() + itemPlural.slice(1);
  const searchInput = useRef<HTMLInputElement>(null);
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]["label"]>("All statuses");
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
  const primary = columns.find(({ isRowHeader }) => isRowHeader) ?? columns[0];

  function renderValue(row: Row, column: RecordColumn<Id>) {
    if (column.id === "status") {
      return (
        <Chip color={row.status === "Active" ? "success" : "default"} size="sm" variant="soft" className="gap-1.5 px-2">
          <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
          {row.status}
        </Chip>
      );
    }
    return column.format?.(row[column.id]) ?? row[column.id];
  }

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
      <div className="record-table-toolbar">
        <SearchField
          aria-label={`Search ${itemPlural}`}
          className="min-w-0 flex-1"
          variant="secondary"
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        >
          <Label className="sr-only">{`Search ${itemPlural}`}</Label>
          <SearchField.Group className="record-table-control">
            <SearchField.SearchIcon />
            <SearchField.Input className="min-w-0 flex-1" ref={searchInput} placeholder={`Search ${itemPlural}…`} />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
        <div className="flex flex-wrap gap-2">
          <Dropdown>
            <Button aria-label={`Sort by ${sortColumn.label}, ${sort.direction}`} size="sm" variant="outline" className="record-table-control">
              <ArrowUpDown aria-hidden="true" size={15} />
              {sortColumn.label}
              <SortDirectionIcon aria-hidden="true" size={14} />
            </Button>
            <Dropdown.Popover placement="bottom start" className="record-actions-popover">
              <Dropdown.Menu aria-label={`Sort ${itemPlural} by`}>
                {columns.map(({ id, label, icon: Icon }) => (
                  <Dropdown.Item key={id} id={id} textValue={label} onAction={() => sortBy(id)}>
                    <Icon aria-hidden="true" size={14} />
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
            <Dropdown.Popover placement="bottom start" className="record-actions-popover">
              <Dropdown.Menu aria-label={`${itemTitle} status`} selectionMode="single" selectedKeys={[status]} disallowEmptySelection>
                {statuses.map(({ label, icon: Icon }) => (
                  <Dropdown.Item
                    key={label}
                    id={label}
                    textValue={label}
                    onAction={() => {
                      setStatus(label);
                      setPage(1);
                    }}
                  >
                    <Icon aria-hidden="true" size={14} />
                    {label}
                    <Dropdown.ItemIndicator className="static ml-auto translate-y-0" />
                  </Dropdown.Item>
                ))}
              </Dropdown.Menu>
            </Dropdown.Popover>
          </Dropdown>
        </div>
      </div>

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
                  {renderRowActions(row)}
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
                <Table.Column className="w-20"><span className="sr-only">Actions</span></Table.Column>
              </Table.Header>
              <Table.Body items={visibleRows}>
                {(row) => (
                  <Table.Row>
                    {columns.map((column) => (
                      <Table.Cell key={column.id} className={column.isRowHeader ? "font-medium text-foreground" : column.className}>
                        {renderValue(row, column)}
                      </Table.Cell>
                    ))}
                    <Table.Cell>{renderRowActions(row)}</Table.Cell>
                  </Table.Row>
                )}
              </Table.Body>
            </Table.Content>
          </Table.ScrollContainer>
          <Table.Footer className="flex flex-wrap items-center justify-between gap-2 py-3">
            <p aria-live="polite" className="text-xs text-muted">
              {filteredRows.length} {filteredRows.length === 1 ? itemName : itemPlural}
            </p>
            <div className="flex flex-wrap items-center gap-2">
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
                  <Select.Value>{pageSize}</Select.Value>
                  <Select.Indicator />
                </Select.Trigger>
                <Select.Popover placement="bottom start" className="record-actions-popover">
                  <ListBox>
                    {pageSizes.map((size) => (
                      <ListBox.Item key={size} id={String(size)} textValue={`${size} rows`}>
                        <SelectionOption icon={Rows3}>{size} rows</SelectionOption>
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

export function RecordTableActions({ name, onEdit, onDelete }: {
  name: string;
  onEdit?: () => void;
  onDelete?: () => void;
}) {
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
          <Dropdown.Item id="edit" textValue="Edit" isDisabled={!onEdit} onAction={onEdit}>
            <Pencil aria-hidden="true" size={14} />
            Edit
          </Dropdown.Item>
          <Dropdown.Item id="delete" textValue="Delete" isDisabled={!onDelete} onAction={onDelete} variant="danger">
            <Trash2 aria-hidden="true" size={14} />
            Delete
          </Dropdown.Item>
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}
