"use client";

import {
  Button,
  Chip,
  Dropdown,
  Label,
  ListBox,
  Pagination,
  Popover,
  SearchField,
  Select,
  Table,
  type SortDescriptor,
} from "@heroui/react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  Ellipsis,
  Hash,
  Info,
  ListFilter,
  Pencil,
  Plane,
  Plus,
  Radio,
  Trash2,
  UserRound,
} from "lucide-react";
import { useState } from "react";
import "./aircraft-table.css";

const columns = [
  { id: "owner", label: "Aircraft owner", icon: UserRound },
  { id: "registration", label: "Registration", icon: Hash },
  { id: "type", label: "Aircraft type", icon: Plane },
  { id: "status", label: "Status", icon: Radio },
] as const;

type AircraftColumn = (typeof columns)[number]["id"];
type AircraftStatus = "Active" | "Inactive";
type Aircraft = {
  id: string;
  owner: string;
  registration: string;
  type: string;
  status: AircraftStatus;
};

const sampleAircraft: Aircraft[] = [
  { id: "1", owner: "Fernando Ramos", registration: "A320-1", type: "A320", status: "Active" },
  { id: "2", owner: "Fernando Ramos", registration: "AM1000", type: "F900", status: "Active" },
  { id: "3", owner: "Fernando Ramos", registration: "AM900", type: "AT45", status: "Active" },
];

const statuses = ["All statuses", "Active", "Inactive"] as const;
const pageSizes = [5, 10, 25];

function AircraftActions({ aircraft }: { aircraft: Aircraft }) {
  return (
    <div className="flex items-center justify-end gap-1">
      <Popover>
        <Button
          aria-label={`Details for ${aircraft.registration}`}
          className="text-neutral-500"
          isIconOnly
          size="sm"
          variant="ghost"
        >
          <Info aria-hidden="true" size={16} />
        </Button>
        <Popover.Content placement="bottom end">
          <Popover.Dialog>
            <Popover.Heading>{aircraft.registration}</Popover.Heading>
            <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              <dt className="text-muted">Aircraft owner</dt>
              <dd>{aircraft.owner}</dd>
              <dt className="text-muted">Aircraft type</dt>
              <dd>{aircraft.type}</dd>
              <dt className="text-muted">Status</dt>
              <dd>{aircraft.status}</dd>
            </dl>
          </Popover.Dialog>
        </Popover.Content>
      </Popover>
      <Dropdown>
        <Button
          aria-label={`Actions for ${aircraft.registration}`}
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
    </div>
  );
}

export function AircraftTable() {
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState<(typeof statuses)[number]>("All statuses");
  const [sort, setSort] = useState<SortDescriptor>({
    column: "registration",
    direction: "ascending",
  });
  const [pageSize, setPageSize] = useState(pageSizes[0]);
  const [page, setPage] = useState(1);

  const sortColumn = columns.find(({ id }) => id === sort.column) ?? columns[1];
  const SortDirectionIcon = sort.direction === "ascending" ? ArrowUp : ArrowDown;
  const query = search.trim().toLocaleLowerCase("en-US");
  const filteredAircraft = sampleAircraft
    .filter((aircraft) => status === "All statuses" || aircraft.status === status)
    .filter((aircraft) => columns.some(({ id }) => aircraft[id].toLocaleLowerCase("en-US").includes(query)))
    .sort((first, second) => {
      const order = first[sortColumn.id].localeCompare(second[sortColumn.id], "en-US");
      return sort.direction === "ascending" ? order : -order;
    });
  const pageCount = Math.max(1, Math.ceil(filteredAircraft.length / pageSize));
  const pageStart = (page - 1) * pageSize;
  const visibleAircraft = filteredAircraft.slice(pageStart, pageStart + pageSize);

  function changeSort(descriptor: SortDescriptor) {
    setSort(descriptor);
    setPage(1);
  }

  function sortBy(column: AircraftColumn) {
    changeSort({
      column,
      direction: column === sort.column && sort.direction === "ascending" ? "descending" : "ascending",
    });
  }

  return (
    <section aria-labelledby="aircraft-heading" className="aircraft-table-view bg-white text-neutral-900">
      <div className="flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-2.5">
        <h1 id="aircraft-heading" className="flex items-center gap-2 text-sm font-semibold">
          <Plane aria-hidden="true" size={16} className="text-neutral-700" />
          All aircrafts
        </h1>
        <Button isDisabled size="sm" variant="primary" className="rounded-lg bg-neutral-950 text-white">
          <Plus aria-hidden="true" size={16} />
          Add aircraft
        </Button>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-neutral-200 px-4 py-2.5">
        <div className="flex flex-wrap gap-2">
          <Dropdown>
            <Button aria-label={`Sort by ${sortColumn.label}, ${sort.direction}`} size="sm" variant="outline" className="aircraft-table-control">
              <ArrowUpDown aria-hidden="true" size={15} />
              {sortColumn.label}
              <SortDirectionIcon aria-hidden="true" size={14} />
            </Button>
            <Dropdown.Popover placement="bottom start">
              <Dropdown.Menu aria-label="Sort aircraft by">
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
            <Button aria-label={`Filter by status, ${status}`} size="sm" variant="outline" className="aircraft-table-control">
              <ListFilter aria-hidden="true" size={15} />
              {status === "All statuses" ? "Filter" : status}
            </Button>
            <Dropdown.Popover placement="bottom start">
              <Dropdown.Menu aria-label="Aircraft status" selectionMode="single" selectedKeys={[status]} disallowEmptySelection>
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
          value={search}
          onChange={(value) => {
            setSearch(value);
            setPage(1);
          }}
        >
          <Label className="sr-only">Search aircraft</Label>
          <SearchField.Group className="aircraft-table-control">
            <SearchField.SearchIcon />
            <SearchField.Input placeholder="Search all fields..." />
            <SearchField.ClearButton />
          </SearchField.Group>
        </SearchField>
      </div>

      <Table variant="secondary">
        <Table.ScrollContainer>
          <Table.Content aria-labelledby="aircraft-heading" className="aircraft-table-grid" sortDescriptor={sort} onSortChange={changeSort}>
            <Table.Header>
              {columns.map(({ id, label, icon: Icon }) => (
                <Table.Column key={id} id={id} isRowHeader={id === "registration"} allowsSorting textValue={label}>
                  {({ sortDirection }) => (
                    <Table.SortableColumnHeader sortDirection={sortDirection} className="justify-start gap-2">
                      <Icon aria-hidden="true" className="shrink-0 text-neutral-500" size={15} />
                      {label}
                    </Table.SortableColumnHeader>
                  )}
                </Table.Column>
              ))}
              <Table.Column className="w-24"><span className="sr-only">Actions</span></Table.Column>
            </Table.Header>
            <Table.Body
              items={visibleAircraft}
              renderEmptyState={() => (
                <div className="px-4 py-8 text-center text-sm text-neutral-600">No aircraft match your search or filters.</div>
              )}
            >
              {(aircraft) => (
                <Table.Row>
                  <Table.Cell>{aircraft.owner}</Table.Cell>
                  <Table.Cell className="font-medium">{aircraft.registration}</Table.Cell>
                  <Table.Cell>{aircraft.type}</Table.Cell>
                  <Table.Cell>
                    <Chip color={aircraft.status === "Active" ? "success" : "default"} size="sm" variant="soft">
                      <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-current" />
                      {aircraft.status}
                    </Chip>
                  </Table.Cell>
                  <Table.Cell><AircraftActions aircraft={aircraft} /></Table.Cell>
                </Table.Row>
              )}
            </Table.Body>
          </Table.Content>
        </Table.ScrollContainer>
        <Table.Footer className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-200 px-4 py-2.5">
          <p aria-live="polite" className="text-xs text-neutral-600">
            {filteredAircraft.length} aircraft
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
              <span aria-hidden="true" className="whitespace-nowrap text-xs text-neutral-600">Rows per page</span>
              <Select.Trigger className="aircraft-table-control w-16">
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
            <Pagination aria-label="Aircraft pages" className="w-auto" size="sm">
              <Pagination.Content>
                <Pagination.Item>
                  <Pagination.Previous aria-label="Previous page" isDisabled={page === 1} onPress={() => setPage(page - 1)}>
                    <Pagination.PreviousIcon />
                  </Pagination.Previous>
                </Pagination.Item>
                <Pagination.Item>
                  <Pagination.Link aria-label={`Page ${page} of ${pageCount}`} isActive>{page}</Pagination.Link>
                </Pagination.Item>
                <Pagination.Item>
                  <Pagination.Next aria-label="Next page" isDisabled={page === pageCount} onPress={() => setPage(page + 1)}>
                    <Pagination.NextIcon />
                  </Pagination.Next>
                </Pagination.Item>
              </Pagination.Content>
            </Pagination>
          </div>
        </Table.Footer>
      </Table>
    </section>
  );
}
