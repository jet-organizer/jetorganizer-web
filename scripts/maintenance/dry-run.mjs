import { reconcile } from "./reconcile.mjs";

const [directory, ...extra] = process.argv.slice(2);
if (!directory || directory.startsWith("-") || extra.length) {
  console.error("Usage: npm run --silent maintenance:dry-run -- <export-directory>");
  process.exitCode = 2;
} else {
  try {
    const report = reconcile(directory);
    console.log(JSON.stringify(report, null, 2));
    process.exitCode = report.findings.length ? 1 : 0;
  } catch (error) {
    console.error(error.message);
    process.exitCode = 2;
  }
}
