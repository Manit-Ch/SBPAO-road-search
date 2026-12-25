"""แปลงไฟล์ KMZ/KML สายทาง อบจ.สระบุรี เป็นไฟล์ data/roads-geo.js สำหรับตรวจสอบพิกัดออนไลน์"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import zipfile
import xml.etree.ElementTree as ET
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_GEO_JS = DATA_DIR / "roads-geo.js"
DEFAULT_KMZ = Path(r"G:\My Drive\Shared\ถนน สบถ1 (อบจ สระบุรี)\25681114_ถนน อบจ สบ.kmz")


def read_kml_bytes(source: Path) -> bytes:
    if source.suffix.lower() == ".kmz":
        with zipfile.ZipFile(source, "r") as zf:
            kml_name = next((n for n in zf.namelist() if n.lower().endswith(".kml")), None)
            if not kml_name:
                raise ValueError(f"ไม่พบไฟล์ .kml ภายใน {source}")
            return zf.read(kml_name)
    if source.suffix.lower() == ".kml":
        return source.read_bytes()
    raise ValueError(f"รองรับเฉพาะไฟล์ .kmz หรือ .kml (ได้รับ {source.suffix})")


def extract_road_code(name: str) -> str | None:
    m_full = re.search(r"(\d)\s*[-–]\s*(\d{4})", name)
    if m_full:
        return f"สบ.ถ{m_full.group(1)}-{m_full.group(2)}"
    m_num = re.search(r"(\d{4})", name)
    if m_num:
        return f"สบ.ถ1-{m_num.group(1)}"
    return None


def parse_coordinates_text(coord_text: str) -> list[list[float]]:
    points: list[list[float]] = []
    for token in (coord_text or "").strip().split():
        parts = token.split(",")
        if len(parts) < 2:
            continue
        try:
            lon = round(float(parts[0]), 6)
            lat = round(float(parts[1]), 6)
        except ValueError:
            continue
        # ข้ามจุดซ้ำติดกัน
        if points and points[-1][0] == lat and points[-1][1] == lon:
            continue
        points.append([lat, lon])
    return points


def convert_kmz_to_geo(source: Path) -> tuple[dict[str, dict], int, int]:
    kml_bytes = read_kml_bytes(source)
    root = ET.fromstring(kml_bytes)
    tag_ns = root.tag.split("}")[0].strip("{") if "}" in root.tag else ""
    ns = {"kml": tag_ns} if tag_ns else {}

    geo_by_code: dict[str, dict] = {}
    total_segments = 0
    total_points = 0

    for pm in root.findall(".//kml:Placemark", ns):
        line_els = pm.findall(".//kml:LineString/kml:coordinates", ns)
        if not line_els:
            continue
        name = (pm.findtext("kml:name", "", ns) or "").strip()
        code = extract_road_code(name)
        if not code:
            continue

        entry = geo_by_code.setdefault(code, {"bbox": None, "segments": []})
        for line_el in line_els:
            pts = parse_coordinates_text(line_el.text or "")
            if len(pts) < 2:
                continue
            entry["segments"].append(pts)
            total_segments += 1
            total_points += len(pts)

    # คำนวณ bounding box [minLat, minLon, maxLat, maxLon] สำหรับแต่ละสายทาง
    for code, entry in geo_by_code.items():
        lats = [p[0] for seg in entry["segments"] for p in seg]
        lons = [p[1] for seg in entry["segments"] for p in seg]
        entry["bbox"] = [min(lats), min(lons), max(lats), max(lons)]

    sorted_geo = dict(sorted(geo_by_code.items()))
    return sorted_geo, total_segments, total_points


def main() -> int:
    parser = argparse.ArgumentParser(description="แปลงไฟล์ KMZ/KML เป็น data/roads-geo.js")
    parser.add_argument("source", nargs="?", default=str(DEFAULT_KMZ), help="พาธไฟล์ .kmz หรือ .kml")
    args = parser.parse_args()

    source = Path(args.source).expanduser().resolve()
    if not source.exists():
        raise FileNotFoundError(f"ไม่พบไฟล์: {source}")

    geo_data, seg_count, pt_count = convert_kmz_to_geo(source)
    meta = {
        "source": source.name,
        "updatedAt": dt.date.today().isoformat(),
        "roadCount": len(geo_data),
        "segmentCount": seg_count,
        "pointCount": pt_count,
    }
    js_content = (
        "// พิกัดแนวสายทาง อบจ.สระบุรี สร้างอัตโนมัติโดย import_kmz.py\n"
        f"window.ROADS_GEO_META = {json.dumps(meta, ensure_ascii=False)};\n"
        f"window.ROADS_GEO = {json.dumps(geo_data, ensure_ascii=False, separators=(',', ':'))};\n"
    )
    OUTPUT_GEO_JS.write_text(js_content, encoding="utf-8")
    size_kb = OUTPUT_GEO_JS.stat().st_size / 1024
    print(f"สำเร็จ! แปลง {len(geo_data)} สายทาง ({seg_count} เส้น, {pt_count} จุด) -> {OUTPUT_GEO_JS} ({size_kb:.1f} KB)")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
