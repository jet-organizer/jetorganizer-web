"""Load the OurAirports catalog into a migrated Supabase database."""

import argparse
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory


ROOT = Path(__file__).resolve().parents[1]
COLUMNS = (
    "id", "ident", "iata_code", "icao_code", "local_code", "gps_code",
    "name", "municipality", "iso_region", "iso_country", "type",
)
BATCH_SIZE = 4000


def sql_value(value):
    if value is None:
        return "null"
    if isinstance(value, int):
        return str(value)
    return "'" + value.replace("'", "''") + "'"


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--remote", action="store_true", help="Import into the linked project.")
    args = parser.parse_args()
    rows = json.loads((ROOT / "docs/airports.json").read_text(encoding="utf-8"))
    if not rows or len({row["id"] for row in rows}) != len(rows):
        raise ValueError("Expected a nonempty catalog with unique airport IDs.")

    target = ["--remote", "--yes"] if args.remote else []
    assignments = ", ".join(f"{column} = excluded.{column}" for column in COLUMNS[1:])
    with TemporaryDirectory(prefix="jetorganizer-airports-") as directory:
        batch_file = Path(directory) / "airports.sql"
        for start in range(0, len(rows), BATCH_SIZE):
            batch = rows[start:start + BATCH_SIZE]
            values = ",\n".join(
                "(" + ", ".join(sql_value(row[column]) for column in COLUMNS) + ")"
                for row in batch
            )
            batch_file.write_text(
                f"insert into public.airports ({', '.join(COLUMNS)}) values\n{values}\n"
                f"on conflict (id) do update set {assignments};\n",
                encoding="utf-8",
            )
            result = subprocess.run(
                ["supabase", "db", "query", *target, "--file", str(batch_file)],
                cwd=ROOT,
                capture_output=True,
                text=True,
            )
            if result.returncode:
                raise SystemExit(result.stderr or result.stdout)
            print(f"Imported {start + len(batch):,} of {len(rows):,} airports.", flush=True)


if __name__ == "__main__":
    main()
