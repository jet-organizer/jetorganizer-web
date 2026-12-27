import type { Airport } from "@/features/aircraft/models/airport";
import { shift, type Access, type Contact, type Entry, type Payload, type Target } from "./calendar";

export function sampleSchedule(today: string): { access: Access; entries: Entry[] } {
  const access: Access = {
    account: "sample",
    isAccount: true,
    crew: [
      { id: "sample-pilot", name: "Jordan Lee", roles: ["Pilot"], owner: null, aircraft: ["one", "two"] },
      { id: "sample-copilot", name: "Sam Rivera", roles: ["Co-pilot"], owner: null, aircraft: ["two"] },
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

export const sampleContacts: Contact[] = [
  { first: "Alex", middle: "", last: "Taylor", email: "alex@example.com" },
  { first: "Casey", middle: "", last: "Davis", email: "casey@example.com" },
];

const airports = ["JFK", "MIA", "TEB", "HPN"];

function sampleAirport(code: string): Airport {
  return {
    id: airports.indexOf(code) + 1, ident: "K" + code, iata_code: code, icao_code: "K" + code,
    local_code: code, gps_code: null, name: code, municipality: null, iso_region: null,
    iso_country: "US", type: "airport",
  };
}

export function sampleEvent(entry: Entry): Target & Payload {
  const { id, plane, revision, start } = entry;
  if (entry.kind === "Maintenance") {
    return {
      id, plane, revision, kind: "Maintenance",
      details: {
        title: entry.title ?? "Maintenance", start, days: "1", before: "3", after: "2",
        mro: "Example Aviation Services", location: sampleAirport("TEB"), files: [],
        detail: "Annual airframe inspection, oil change and review of the aircraft maintenance logs.",
      },
    };
  }
  return {
    id, plane, revision, kind: "Flight",
    details: {
      trip: entry.legs.length === 1 ? "One way" : "Round trip",
      pic: "sample-pilot",
      sic: id === "trip" ? "sample-copilot" : null,
      crew: id === "trip" ? ["sample-pilot", "sample-copilot"] : ["sample-pilot"],
      legs: entry.legs.map((leg, index) => ({
        ...leg, from: sampleAirport(leg.from), to: sampleAirport(leg.to),
        passengers: sampleContacts.slice(index).map((contact) => ({
          ...contact, birth: "", phone: "", documents: [{
            type: "Passport", number: "SAMPLE-0000", nationality: "US",
            issued: "", expires: shift(start, 365), files: [],
          }],
        })),
        requirements: index === 0
          ? [{ type: "Catering", description: "Two vegetarian meals and bottled water.", vendor: "Sample Catering" }]
          : [{ type: "Transport", description: "Arrange a car at the terminal.", vendor: "" }],
      })),
    },
  };
}
