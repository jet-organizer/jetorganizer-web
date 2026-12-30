// A one-aircraft rehearsal on the isolated JET-88 database. No hosted connection options.
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { prepareHistory } from "./history.mjs";

const [source, mapping] = process.argv.slice(2);
if (!source || !mapping) throw new Error("Provide the reviewed flights and the local aircraft mapping.");
const read = path => JSON.parse(readFileSync(path, "utf8"));
const batch = prepareHistory(read(source), read(mapping));
const psql = join(process.env.JET_PG_BIN ?? "/Library/PostgreSQL/18/bin", "psql");
execFileSync(psql, ["-Xq", "-v", "ON_ERROR_STOP=1", "-1", "-h", join(homedir(), ".local/share/jetorganizer-web"),
  "-p", "55392", "-d", "jet88_aircraft", "-f", fileURLToPath(new URL("./import.sql", import.meta.url))], {
  env: { PATH: process.env.PATH, HOME: homedir(), JET_FLIGHTS: JSON.stringify(batch) },
  stdio: ["ignore", "inherit", "inherit"],
});
