"use client";

import { Button, Dropdown, Label, ListBox, Pagination, SearchField, Select, Table, type SortDescriptor } from "@heroui/react";
import { ArrowDown, ArrowUp, ArrowUpDown, Rows3, type LucideIcon } from "lucide-react";
import type { ReactNode, Ref } from "react";
import { SelectionOption } from "./selection-option";
import "./record-table.css";

type Option = { label: string; icon: LucideIcon };
type ToolbarProps = {
  itemPlural: string;
  search: string;
  inputRef: Ref<HTMLInputElement>;
  onSearch: (value: string) => void;
  columns: readonly (Option & { id: string })[];
  sort: SortDescriptor;
  onSort: (sort: SortDescriptor) => void;
  children: ReactNode;
};

export function RecordToolbar({ itemPlural, search, inputRef, onSearch, columns, sort, onSort, children }: ToolbarProps) {
  const sortColumn = columns.find(({ id }) => id === sort.column) ?? columns[0];
  const SortDirectionIcon = sort.direction === "ascending" ? ArrowUp : ArrowDown;

  return (
    <div className="record-table-toolbar">
      <SearchField aria-label={`Search ${itemPlural}`} className="min-w-0 flex-1" variant="secondary" value={search} onChange={onSearch}>
        <Label className="sr-only">{`Search ${itemPlural}`}</Label>
        <SearchField.Group className="record-table-control">
          <SearchField.SearchIcon />
          <SearchField.Input className="min-w-0 flex-1" ref={inputRef} placeholder={`Search ${itemPlural}…`} />
          <SearchField.ClearButton />
        </SearchField.Group>
      </SearchField>
      <div className="flex flex-wrap items-center gap-2">
        <Dropdown>
          <Button aria-label={`Sort by ${sortColumn.label}, ${sort.direction}`} size="sm" variant="outline" className="record-table-control">
            <ArrowUpDown aria-hidden="true" size={15} />
            {sortColumn.label}
            <SortDirectionIcon aria-hidden="true" size={14} />
          </Button>
          <Dropdown.Popover placement="bottom start" className="record-actions-popover">
            <Dropdown.Menu aria-label={`Sort ${itemPlural} by`}>
              {columns.map(({ id, label, icon: Icon }) => (
                <Dropdown.Item key={id} id={id} textValue={label} onAction={() => onSort({
                  column: id,
                  direction: id === sort.column && sort.direction === "ascending" ? "descending" : "ascending",
                })}>
                  <Icon aria-hidden="true" size={14} />
                  {label}
                  {id === sortColumn.id && <SortDirectionIcon aria-hidden="true" size={14} className="ml-auto" />}
                </Dropdown.Item>
              ))}
            </Dropdown.Menu>
          </Dropdown.Popover>
        </Dropdown>
        {children}
      </div>
    </div>
  );
}

type FilterProps = {
  label: string;
  menuLabel: string;
  placeholder: string;
  options: readonly Option[];
  value: string;
  onChange: (value: string) => void;
};

export function RecordFilter({ label, menuLabel, placeholder, options, value, onChange }: FilterProps) {
  const Icon = options[0].icon;
  return (
    <Dropdown>
      <Button aria-label={`Filter by ${label}, ${value}`} size="sm" variant="outline" className="record-table-control">
        <Icon aria-hidden="true" size={15} />
        {value === options[0].label ? placeholder : value}
      </Button>
      <Dropdown.Popover placement="bottom start" className="record-actions-popover">
        <Dropdown.Menu aria-label={menuLabel} selectionMode="single" selectedKeys={[value]} disallowEmptySelection>
          {options.map(({ label: text, icon: ItemIcon }) => (
            <Dropdown.Item key={text} id={text} textValue={text} onAction={() => onChange(text)}>
              <ItemIcon aria-hidden="true" size={14} />
              {text}
              <Dropdown.ItemIndicator className="static ml-auto translate-y-0" />
            </Dropdown.Item>
          ))}
        </Dropdown.Menu>
      </Dropdown.Popover>
    </Dropdown>
  );
}

type PaginationProps = {
  count: number;
  itemName: string;
  itemPlural: string;
  pageSize: number;
  setPageSize: (size: number) => void;
  currentPage: number;
  setPage: (page: number) => void;
  sizes?: number[];
};

export function RecordPagination({
  count, itemName, itemPlural, pageSize, setPageSize, currentPage, setPage, sizes = [5, 10, 25],
}: PaginationProps) {
  const pageCount = Math.max(1, Math.ceil(count / pageSize));
  return (
    <Table.Footer className="flex flex-wrap items-center justify-between gap-2 py-3">
      <p aria-live="polite" className="text-xs text-muted">
        {count} {count === 1 ? itemName : itemPlural}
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
              {sizes.map((size) => (
                <ListBox.Item key={size} id={String(size)} textValue={`${size} rows`}>
                  <SelectionOption icon={Rows3}>{size} rows</SelectionOption>
                </ListBox.Item>
              ))}
            </ListBox>
          </Select.Popover>
        </Select>
        <Pagination aria-label={`${itemPlural.charAt(0).toUpperCase() + itemPlural.slice(1)} pages`} className="w-auto" size="sm">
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
  );
}
