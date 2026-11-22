export type Airport = {
  id: number;
  ident: string;
  iata_code: string | null;
  icao_code: string | null;
  local_code: string | null;
  gps_code: string | null;
  name: string;
  municipality: string | null;
  iso_region: string | null;
  iso_country: string | null;
  type: string;
};

export const minimumAirportQueryLength = 3;
export const maximumAirportQueryLength = 80;
export const airportSearchLimit = 15;

export function airportLabel(airport: Airport) {
  const codes = [airport.iata_code, airport.icao_code ?? airport.local_code ?? airport.ident].filter(Boolean);
  return [[...new Set(codes)].join(" · "), airport.municipality, airport.name].filter(Boolean).join(" / ");
}
