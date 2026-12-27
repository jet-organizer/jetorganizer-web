import { shift, type Access, type Entry } from "./calendar";

export function sampleSchedule(today: string): { access: Access; entries: Entry[] } {
  const access: Access = {
    account: "sample",
    isAccount: true,
    crew: [
      { id: "sample-pilot", name: "Jordan Lee", roles: ["Pilot"], owner: null },
      { id: "sample-copilot", name: "Sam Rivera", roles: ["Co-pilot"], owner: null },
    ],
    planes: [
      { id: "one", registration: "N100EX", type: "C172", color: "#2864B1", owner: "a", ownerName: "Example Air" },
      { id: "two", registration: "N200EX", type: "F900", color: "#168461", owner: "b", ownerName: "Sample Aviation" },
    ],
  };
  const tomorrow = shift(today, 1);
  const next = shift(today, 2);
  return {
    access,
    entries: [
      {
        id: "trip", revision: "sample", plane: "two", kind: "Flight", title: null, start: today, end: next,
        legs: [
          { from: "JFK", to: "MIA", date: today, time: "15:30", reference: "Departure" },
          { from: "MIA", to: "JFK", date: next, time: "17:00", reference: "Arrival" },
        ],
      },
      {
        id: "local", revision: "sample", plane: "one", kind: "Flight", title: null, start: tomorrow, end: tomorrow,
        legs: [
          { from: "TEB", to: "HPN", date: tomorrow, time: "10:15", reference: "Departure" },
        ],
      },
      {
        id: "inspection", revision: "sample", plane: "one", kind: "Maintenance", title: "Annual inspection",
        start: shift(today, -1), end: today, legs: [],
      },
    ],
  };
}
