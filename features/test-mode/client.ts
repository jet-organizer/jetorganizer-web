import "server-only";

import { request } from "node:http";
import { homedir } from "node:os";
import { join } from "node:path";
import { createClient } from "@supabase/supabase-js";
import type { TestProfile } from "./profiles";

// These identities exist only in the local test fixtures.
const actors: Record<TestProfile, string> = {
  admin: "00000000-0000-4000-8000-000000000001",
  pilot: "00000000-0000-4000-8000-000000000002",
  owner: "00000000-0000-4000-8000-000000000003",
  jetorg: "00000000-0000-4000-8000-000000000004",
  technician: "00000000-0000-4000-8000-000000000005",
  inspector: "00000000-0000-4000-8000-000000000006",
  backup: "00000000-0000-4000-8000-000000000007",
};

const socketPath = join(homedir(), ".local/share/jetorganizer-web/rest.sock");

// Only forward PostgREST requests. Never send hosted keys or cookies to the test cluster.
function localFetch(actor?: string): typeof fetch {
  return async (input, init) => {
    const source = new Request(input, init);
    const url = new URL(source.url);
    if (url.origin !== "http://localhost" || !url.pathname.startsWith("/rest/v1/")) {
      return Response.json({ message: "Unavailable in local test mode." }, { status: 501 });
    }
    const headers: Record<string, string> = actor ? { "x-local-actor": actor } : {};
    for (const name of ["accept", "accept-profile", "content-profile", "content-type", "prefer", "range", "range-unit"]) {
      const value = source.headers.get(name);
      if (value) headers[name] = value;
    }
    const body = Buffer.from(await source.arrayBuffer());
    const path = url.pathname.slice("/rest/v1".length) + url.search;
    return new Promise<Response>((resolve, reject) => {
      const req = request({ socketPath, path, method: source.method, headers, agent: false, signal: source.signal }, res => {
        const chunks: Buffer[] = [];
        res.on("data", chunk => chunks.push(chunk));
        res.on("error", reject);
        res.on("end", () => {
          const status = res.statusCode ?? 500;
          const empty = source.method === "HEAD" || [204, 205, 304].includes(status);
          resolve(new Response(empty ? null : Buffer.concat(chunks), { status, headers: res.headers as HeadersInit }));
        });
      });
      req.on("error", reject);
      req.end(body);
    });
  };
}

export function localClient(userId?: string) {
  return createClient("http://localhost", "local-test", {
    auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
    global: { fetch: localFetch(userId) },
  });
}

export function createTestSession(profile: TestProfile) {
  const userId = actors[profile];
  return { client: localClient(userId), userId, profile };
}
