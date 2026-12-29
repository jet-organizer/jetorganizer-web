import { execFileSync, spawn, spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { homedir, userInfo } from "node:os";
import { join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

if (existsSync(".env.local")) process.loadEnvFile(".env.local");
const stop = process.argv.includes("--stop");
if ((!stop && !process.env.JET_TEST_USER_ID) || process.env.NODE_ENV === "production") process.exit(0);

const root = join(homedir(), ".local/share/jetorganizer-web");
const db = join(root, "db");
const port = "55392";
const socket = join(root, "rest.sock");
const pidFile = join(root, "postgrest.pid");
const restBin = join(root, "postgrest");
const config = join(root, "postgrest.conf");
const bin = process.env.JET_PG_BIN ?? "/Library/PostgreSQL/18/bin";
const env = { PATH: process.env.PATH, HOME: homedir() };
const postgres = (program, args, input) => execFileSync(join(bin, program), args, {
  input, env, encoding: "utf8", stdio: ["pipe", "pipe", "inherit"],
});
function startService(executable, args, filename) {
  const log = openSync(join(root, filename), "a");
  const service = spawn(executable, args, { detached: true, env, stdio: ["ignore", log, log] });
  service.unref();
  return service;
}
const sql = (input) => postgres("psql", [
  "-XqAt", "-h", root, "-p", port, "-U", userInfo().username, "-d", "postgres",
  "-v", "ON_ERROR_STOP=1", "-1", "-f", "-",
], input).trim();

const running = () => spawnSync(join(bin, "pg_ctl"), ["-D", db, "status"]).status === 0;
// If PostgreSQL went away, also restart its API so it cannot keep serving 503s.
const needsPostgres = !running();
if (stop || needsPostgres) {
  if (existsSync(pidFile)) {
    const pid = Number(readFileSync(pidFile, "utf8"));
    const command = spawnSync("ps", ["-p", String(pid), "-o", "command="], { encoding: "utf8" });
    if (pid > 1 && command.stdout?.trim() === `${restBin} ${config}`) process.kill(pid, "SIGTERM");
  }
}
if (stop) {
  if (!needsPostgres) postgres("pg_ctl", ["-D", db, "stop"]);
  process.exit(0);
}

if (!existsSync(restBin)) throw new Error("Install local PostgREST first. See docs/local-test-mode.md.");
mkdirSync(root, { recursive: true, mode: 0o700 });
chmodSync(root, 0o700);
if (!existsSync(join(db, "PG_VERSION"))) {
  postgres("initdb", ["-D", db, "--locale=C", "-E", "UTF8", "--auth-local=trust", "--auth-host=reject"]);
  writeFileSync(join(db, "postgresql.auto.conf"),
    `listen_addresses = ''\nunix_socket_directories = '${root.replaceAll("'", "''")}'\nport = ${port}\n`);
}
if (needsPostgres) {
  const database = startService(join(bin, "postgres"), ["-D", db], "pg.log");
  const accepting = () => spawnSync(join(bin, "pg_isready"), [
    "-h", root, "-p", port, "-d", "postgres", "-t", "1",
  ], { env }).status === 0;
  for (let i = 0; i < 80 && database.exitCode === null && !accepting(); i++) await delay(250);
  if (!accepting()) throw new Error(`Local PostgreSQL failed. Check ${root}/pg.log`);
}
const fresh = !sql("select to_regclass('auth.local_migrations');");
const applied = new Set(fresh ? [] : sql("select name from auth.local_migrations;").split("\n"));
const migrations = readdirSync("supabase/migrations").filter(name => /^\d+_\w+\.sql$/.test(name) && !applied.has(name)).sort();
const read = path => readFileSync(path, "utf8");
const commands = fresh ? [read("scripts/local-test/bootstrap.sql")] : [];
for (const name of migrations) {
  commands.push(read(join("supabase/migrations", name)), `insert into auth.local_migrations values ('${name}');`);
}
if (fresh) {
  const airports = JSON.parse(read("docs/airports.json"));
  const columns = ["id", "ident", "iata_code", "icao_code", "local_code", "gps_code", "name", "municipality", "iso_region", "iso_country", "type"];
  const escape = value => value == null ? "\\N" : String(value).replaceAll("\\", "\\\\").replaceAll("\t", "\\t").replaceAll("\n", "\\n").replaceAll("\r", "\\r");
  commands.push(`copy public.airports (${columns.join(",")}) from stdin;`,
    airports.map(row => columns.map(key => escape(row[key])).join("\t")).join("\n"), "\\.",
    read("scripts/local-test/seed.sql"));
}
// Upgrade existing local clusters once, preserving later role, license and assignment edits.
if (!applied.has("local_technician")) {
  commands.push(read("scripts/local-test/technician.sql"), "insert into auth.local_migrations values ('local_technician');");
}
if (!applied.has("local_inspectors_v2")) {
  commands.push(read("scripts/local-test/inspector.sql"), "insert into auth.local_migrations values ('local_inspectors_v2');");
}
if (!applied.has("local_pilot_license")) {
  commands.push(read("scripts/local-test/pilot-license.sql"), "insert into auth.local_migrations values ('local_pilot_license');");
}
if (!applied.has("local_release_authority")) {
  commands.push(read("scripts/local-test/release.sql"), "insert into auth.local_migrations values ('local_release_authority');");
}
if (!applied.has("local_repair_vendor")) {
  commands.push(`insert into private.repair_vendors(account_id,company)
    select account_id,'Test Airframe Services' from public.users where id='00000000-0000-4000-8000-000000000001';
    insert into auth.local_migrations values ('local_repair_vendor');`);
}
if (commands.length) sql([...commands, "notify pgrst, 'reload schema';"].join("\n"));

function ready() {
  try {
    execFileSync("curl", ["-q", "--noproxy", "*", "--unix-socket", socket, "-fs", "--max-time", "2",
      "-H", "Content-Type: application/json", "-d", "{}", "http://localhost/rpc/directory_access"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
}

if (!ready()) {
  writeFileSync(config, `db-uri = "postgresql://test_api@/postgres?host=${encodeURIComponent(root)}&port=${port}"
db-schemas = "public"
db-anon-role = "authenticated"
server-unix-socket = "${socket}"
server-unix-socket-mode = "600"
openapi-mode = "disabled"
`);
  const rest = startService(restBin, [config], "postgrest.log");
  if (rest.pid) writeFileSync(pidFile, String(rest.pid));
  for (let i = 0; i < 40 && !ready(); i++) await delay(250);
  if (!ready()) throw new Error(`Local PostgREST failed. Check ${root}/postgrest.log`);
}
console.log("JetOrganizer test database ready on private Unix sockets.");
