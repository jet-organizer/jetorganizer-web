import { auth } from "@clerk/nextjs/server";
import type { NextRequest } from "next/server";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import {
  airportSearchLimit,
  maximumAirportQueryLength,
  minimumAirportQueryLength,
  type Airport,
} from "@/features/aircraft/models/airport";
import { hasClerkCredentials } from "@/features/auth/models/clerk-config";
import { createSupabaseClient } from "@/shared/supabase/server";

let previewCatalog: Promise<Airport[]> | undefined;

async function searchPreviewAirports(query: string) {
  previewCatalog ??= readFile(join(process.cwd(), "docs/airports.json"), "utf8")
    .then((data) => JSON.parse(data) as Airport[]);
  const term = query.toLowerCase();

  return (await previewCatalog).flatMap((airport) => {
    const codes = [airport.ident, airport.iata_code, airport.icao_code, airport.local_code, airport.gps_code]
      .map((code) => code?.toLowerCase() ?? "");
    const matches = [...codes, airport.name.toLowerCase(), airport.municipality?.toLowerCase() ?? ""]
      .some((value) => value.includes(term));

    if (!matches) return [];
    const rank = codes.includes(term) ? 0 : codes.some((code) => code.startsWith(term)) ? 1 : 2;
    return [{ airport, rank }];
  }).sort((a, b) => a.rank - b.rank ||
    Number(b.airport.iso_country === "US") - Number(a.airport.iso_country === "US") ||
    a.airport.name.localeCompare(b.airport.name, "en-US") ||
    a.airport.id - b.airport.id
  ).slice(0, airportSearchLimit).map(({ airport }) => airport);
}

export async function GET(request: NextRequest) {
  const query = request.nextUrl.searchParams.get("q")?.trim() ?? "";
  const preview = process.env.NODE_ENV === "development" && !hasClerkCredentials();
  try {
    const session = hasClerkCredentials() ? await auth() : null;
    if (!preview && !session?.isAuthenticated) {
      return Response.json({ error: "Sign in to search airports." }, { status: 401 });
    }
    if (query.length < minimumAirportQueryLength || query.length > maximumAirportQueryLength) {
      return Response.json([]);
    }
    if (preview) return Response.json(await searchPreviewAirports(query));

    const client = await createSupabaseClient();
    const { data, error } = await client.rpc("search_airports", { search_query: query });
    if (error) throw error;
    return Response.json(data, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Airport search failed", error);
    return Response.json({ error: "Airport search is unavailable." }, { status: 503 });
  }
}
