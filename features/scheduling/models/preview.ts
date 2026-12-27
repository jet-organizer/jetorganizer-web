import { shift, type Access, type Entry } from "./calendar";

export function sampleSchedule(today: string): { access: Access; entries: Entry[] } {
  const access: Access = {
    account: "sample",
    isAccount: true,
    crew: [],
    planes: [
      { id: "one", registration: "N100EX", type: "C172", color: "#2864B1", owner: "a", ownerName: "Example Air" },
      { id: "two", registration: "N200EX", type: "F900", color: "#168461", owner: "b", ownerName: "Sample Aviation" },
    ],
  };
  const next = shift(today, 2);
  return {
    access,
    entries: [
      {
        id: "trip", revision: "sample", plane: "two", kind: "Flight", title: null, start: today, end: next,
        legs: [
          { from: "JFK", to: "MIA", date: today, time: "15:30", reference: "Departure" },
          { from: "MIA", to: "JFK", date: next, time: "17:00", reference: "Departure" },
        ],
      },
      {
        id: "inspection", revision: "sample", plane: "one", kind: "Maintenance", title: "Annual inspection",
        start: shift(today, -1), end: today, legs: [],
      },
    ],
  };
}
