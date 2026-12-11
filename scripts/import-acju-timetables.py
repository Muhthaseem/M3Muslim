"""Import published ACJU prayer times. Requires Python and pdftotext."""

import argparse
import calendar
import json
import re
import subprocess
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path


INDEX_URL = "https://www.acju.lk/prayer-times/"
ROOT = Path(__file__).resolve().parents[1]
MONTHS = {name.lower(): month for month, name in enumerate(calendar.month_abbr) if name}


def download(url):
    return subprocess.check_output(["curl", "-fsSL", "--retry", "2", "--max-time", "45", url])


def parse_pdf(url):
    name = url.rsplit("/", 1)[1]
    cache = ROOT / ".expo" / "acju-downloads"
    cache.mkdir(parents=True, exist_ok=True)
    pdf = cache / name
    if not pdf.exists():
        pdf.write_bytes(download(url))
    text = subprocess.check_output(["pdftotext", "-layout", str(pdf), "-"]).decode("utf-8")
    ramadan = re.fullmatch(r"February-Ramadaan-\d+_\d+_(\d+)\.pdf", name, re.I)
    if ramadan:
        zone = int(ramadan[1])
        year = int(re.search(r"(?:FEBRUARY\s*-\s*MARCH)\s+(20\d{2})", text, re.I)[1])
    else:
        zone = int(name.split(".", 1)[0])
        year = None
    rows = {}
    for line in text.splitlines():
        row = re.match(r"\s*(\d{1,2}|[A-Za-z]{3})\s*[-–]\s*(\d{1,2}|[A-Za-z]{3})\b(.*)", line)
        if not row:
            continue
        day_label, month_label = (row[1], row[2]) if row[1].isdigit() else (row[2], row[1])
        if not day_label.isdigit() or month_label.lower() not in MONTHS:
            continue
        day, month = int(day_label), MONTHS[month_label.lower()]
        local_minutes = [
            (int(hour) % 12 + (12 if period.upper() == "PM" else 0)) * 60 + int(minute)
            for hour, minute, period in re.findall(r"(\d{1,2}):(\d{2})\s*([AP]M)", row[3], re.I)
        ]
        if len(local_minutes) != (8 if year else 7):
            raise ValueError(f"Unexpected columns in {name}: {line}")
        times = local_minutes[1:] if year else local_minutes
        if times != sorted(times):
            raise ValueError(f"Unexpected time order in {name}: {line}")
        key = f"{month:02}-{day:02}" if not year else f"{year}-{month:02}-{day:02}"
        if key in rows:
            raise ValueError(f"Duplicate day {key} in {name}")
        rows[key] = times
    if not rows:
        raise ValueError(f"No timetable rows in {name}")
    return zone, bool(year), rows


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--index", type=Path, help="Use a saved copy of the ACJU timetable index")
    args = parser.parse_args()
    html = args.index.read_text(encoding="utf-8") if args.index else download(INDEX_URL).decode("utf-8")
    urls = sorted(set(re.findall(r'https://www\.acju\.lk/wp-content/uploads/[^" <>]+?\.pdf', html)))
    annual, ramadan = {}, {}
    errors = []
    with ThreadPoolExecutor(max_workers=8) as pool:
        jobs = {pool.submit(parse_pdf, url): url for url in urls}
        for future, url in jobs.items():
            try:
                zone, is_ramadan, rows = future.result()
            except (ValueError, subprocess.CalledProcessError, TypeError) as error:
                errors.append(f"{url}: {error}")
                continue
            table = (ramadan if is_ramadan else annual).setdefault(str(zone), {})
            if table.keys() & rows.keys():
                errors.append(f"{url}: overlapping published dates for ACJU zone {zone}")
                continue
            table.update(rows)
    if errors:
        raise ValueError("\n".join(errors))
    if set(annual) != {str(zone) for zone in range(1, 14)}:
        raise ValueError("Expected all 13 annual ACJU zones")
    expected = {
        f"{month:02}-{day:02}"
        for month in range(1, 13)
        for day in range(1, calendar.monthrange(2025, month)[1] + 1)
    }
    for zone, rows in annual.items():
        if not expected <= rows.keys():
            raise ValueError(f"Zone {zone} is missing dates: {sorted(expected - rows.keys())}")
    dest = ROOT / "src" / "acju" / "timetables.json"
    dest.write_text(json.dumps({"annual": annual, "ramadan": ramadan}, separators=(",", ":"), sort_keys=True) + "\n", encoding="utf-8")
    print(f"Imported {sum(map(len, annual.values()))} annual and {sum(map(len, ramadan.values()))} Ramadan rows.")


if __name__ == "__main__":
    main()
