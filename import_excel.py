"""แปลงไฟล์ Excel (.xlsx) หรือ CSV (.csv) ในโฟลเดอร์ data/ เป็น data/roads-data.js

รองรับการเก็บลิงก์คำสั่ง PDF เดิมจาก data/roads-data.js และอัปเดตข้อมูลคำสั่งใหม่ได้ง่ายๆ
ด้วย --order-url / --order-title / --order-date หรือโหมดถามในหน้าต่างคอนโซล (--interactive)
"""

from __future__ import annotations

import argparse
import csv
import datetime as dt
import json
import re
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_JS = DATA_DIR / "roads-data.js"

HEADER_MAP = {
    "code": ["code", "รหัสสายทาง", "รหัส", "สายทางเลขที่", "หมายเลขสายทาง"],
    "name": ["name", "ชื่อสายทาง", "ชื่อถนน", "สายทาง", "โครงการ"],
    "district": ["district", "อำเภอ", "อ."],
    "subdistrict": ["subdistrict", "ตำบล", "ต.", "พื้นที่"],
    "length_km": ["length_km", "ระยะทาง_กม", "ระยะทาง", "ระยะทาง (กม.)", "ความยาว"],
    "owner": [
        "owner",
        "ผู้รับผิดชอบ",
        "ช่างผู้รับผิดชอบสายทาง",
        "ชื่อผู้รับผิดชอบ",
        "ผู้ดูแล",
        "นายช่างผู้รับผิดชอบ",
    ],
    "position": ["position", "ตำแหน่ง", "ฝ่าย", "สังกัด"],
    "phone": ["phone", "เบอร์โทร", "เบอร์โทรศัพท์", "เบอร์ติดต่อ", "โทรศัพท์", "มือถือ", "เบอร์"],
    "phone_alt": ["phone_alt", "เบอร์สำรอง", "โทรศัพท์สำนักงาน", "เบอร์สำนักงาน", "โทรสำรอง"],
    "note": ["note", "หมายเหตุ", "รายละเอียด"],
}


def map_header(raw_header: str) -> str | None:
    cleaned = str(raw_header or "").strip().lower()
    if not cleaned:
        return None
    for field, aliases in HEADER_MAP.items():
        if cleaned in (a.lower() for a in aliases):
            return field
    return None


def load_existing_meta() -> dict[str, object]:
    if not OUTPUT_JS.exists():
        return {}
    text = OUTPUT_JS.read_text(encoding="utf-8")
    match = re.search(r"window\.ROADS_META\s*=\s*(\{.*?\});", text, re.S)
    if not match:
        return {}
    try:
        data = json.loads(match.group(1))
        return data if isinstance(data, dict) else {}
    except json.JSONDecodeError:
        return {}


def detect_order_meta_from_rows(rows: list[list[str]], header_idx: int) -> tuple[str, str]:
    """ตรวจจับชื่อคำสั่งและวันที่จากบรรทัดหัวกระดาษด้านบนของ CSV/Excel (ถ้ามี)"""
    for row in rows[:header_idx]:
        joined = " ".join(str(c).strip() for c in row if str(c).strip())
        if "คำสั่ง" in joined:
            m = re.search(r"(คำสั่ง.+?)(?:\s+ลงวันที่\s+(.+))?$", joined)
            if m:
                title = m.group(1).strip()
                date = (m.group(2) or "").strip()
                return title, date
    return "", ""


def find_source_file(explicit_path: str | None = None) -> Path:
    if explicit_path:
        custom_path = Path(explicit_path).expanduser().resolve()
        if not custom_path.exists():
            raise FileNotFoundError(f"ไม่พบไฟล์: {custom_path}")
        return custom_path

    candidates = []
    for pattern in ("*.xlsx", "*.csv"):
        for path in sorted(DATA_DIR.glob(pattern)):
            if path.name.startswith("~$"):
                continue
            candidates.append(path)

    if not candidates:
        raise FileNotFoundError(f"ไม่พบไฟล์ .xlsx หรือ .csv ใน {DATA_DIR}")

    non_templates = [p for p in candidates if "template" not in p.stem.lower()]
    pool = non_templates if non_templates else candidates
    return max(pool, key=lambda p: p.stat().st_mtime)


def read_raw_rows(path: Path) -> list[list[str]]:
    if path.suffix.lower() == ".csv":
        with path.open("r", encoding="utf-8-sig", newline="") as f:
            return list(csv.reader(f))
    if path.suffix.lower() == ".xlsx":
        try:
            import openpyxl
        except ImportError as exc:
            raise RuntimeError(
                "ยังไม่ได้ติดตั้ง openpyxl กรุณารัน: pip install openpyxl หรือบันทึกไฟล์ Excel เป็น CSV (UTF-8)"
            ) from exc

        wb = openpyxl.load_workbook(path, data_only=True, read_only=True)
        try:
            ws = wb.active
            return [
                ["" if cell is None else str(cell).strip() for cell in row]
                for row in ws.iter_rows(values_only=True)
            ]
        finally:
            wb.close()
    raise ValueError(f"ไม่รองรับนามสกุลไฟล์: {path.suffix}")


def find_header_row_index(rows: list[list[str]]) -> int:
    for idx, row in enumerate(rows[:10]):
        mapped = [map_header(cell) for cell in row]
        if "name" in mapped and ("code" in mapped or "phone" in mapped):
            return idx
    return 0


def rows_to_records(rows: list[list[str]]) -> list[dict[str, str]]:
    if len(rows) < 2:
        return []

    header_idx = find_header_row_index(rows)
    headers = [map_header(cell) for cell in rows[header_idx]]
    records: list[dict[str, str]] = []
    for row in rows[header_idx + 1:]:
        if not any(str(c).strip() for c in row):
            continue
        item = {field: "" for field in HEADER_MAP}
        for idx, field in enumerate(headers):
            if field and idx < len(row):
                item[field] = str(row[idx]).strip()
        if item["name"] or item["code"]:
            records.append(item)
    return records


def build_source_text(order_title: str, order_date: str, fallback: str) -> str:
    if order_title and order_date:
        return f"แนบท้าย{order_title} ลงวันที่ {order_date}"
    if order_title:
        return f"แนบท้าย{order_title}"
    return fallback


def main() -> int:
    parser = argparse.ArgumentParser(description="อัปเดต data/roads-data.js จากไฟล์ Excel หรือ CSV")
    parser.add_argument("source", nargs="?", help="พาธไฟล์ .xlsx หรือ .csv (เว้นว่างจะใช้ไฟล์ล่าสุดใน data/)")
    parser.add_argument("--order-title", help="ชื่อ/เลขที่คำสั่งใหม่")
    parser.add_argument("--order-date", help="วันที่คำสั่งใหม่")
    parser.add_argument("--order-url", help="ลิงก์ PDF คำสั่งใหม่ (Google Drive / https://...)")
    parser.add_argument("--interactive", action="store_true", help="ถามยืนยันข้อมูลคำสั่งและลิงก์ PDF ทีละบรรทัด")
    args = parser.parse_args()

    source = find_source_file(args.source)
    print(f"กำลังอ่านข้อมูลจาก: {source}")

    raw_rows = read_raw_rows(source)
    header_idx = find_header_row_index(raw_rows) if len(raw_rows) >= 2 else 0
    records = rows_to_records(raw_rows)

    if not records:
        print("ไม่พบรายการสายทางที่นำเข้าได้ กรุณาตรวจสอบหัวตารางในแถวแรก")
        return 1

    existing_meta = load_existing_meta()
    detected_title, detected_date = detect_order_meta_from_rows(raw_rows, header_idx)

    order_title = (
        args.order_title
        if args.order_title is not None
        else (detected_title or str(existing_meta.get("orderTitle", "")))
    )
    order_date = (
        args.order_date
        if args.order_date is not None
        else (detected_date or str(existing_meta.get("orderDate", "")))
    )
    order_url = (
        args.order_url
        if args.order_url is not None
        else str(existing_meta.get("orderUrl", ""))
    )

    if args.interactive:
        print("\n--- ข้อมูลคำสั่ง (กด Enter เพื่อใช้ค่าเดิม) ---")
        in_title = input(f"ชื่อคำสั่ง [{order_title}]: ").strip()
        if in_title:
            order_title = in_title
        in_date = input(f"ลงวันที่ [{order_date}]: ").strip()
        if in_date:
            order_date = in_date
        in_url = input(f"ลิงก์ PDF คำสั่ง [{order_url}]: ").strip()
        if in_url:
            order_url = in_url

    if order_url and not re.match(r"^https?://", order_url, re.I):
        print("คำเตือน: ลิงก์คำสั่งควรขึ้นต้นด้วย https:// หรือ http://")

    meta = {
        "isSample": False,
        "updatedAt": dt.date.today().isoformat(),
        "orderTitle": order_title,
        "orderDate": order_date,
        "orderUrl": order_url,
        "source": build_source_text(order_title, order_date, source.name),
    }
    js_content = (
        "// ไฟล์นี้สร้างอัตโนมัติโดย import_excel.py\n"
        f"window.ROADS_META = {json.dumps(meta, ensure_ascii=False, indent=2)};\n\n"
        f"window.ROADS_DATA = {json.dumps(records, ensure_ascii=False, indent=2)};\n"
    )
    OUTPUT_JS.write_text(js_content, encoding="utf-8")
    print(f"\nสำเร็จ! อัปเดตข้อมูลทั้งหมด {len(records)} สายทาง -> {OUTPUT_JS}")
    if order_title:
        print(f"คำสั่งอ้างอิง: {order_title} ลงวันที่ {order_date}")
    if order_url:
        print(f"ลิงก์ PDF: {order_url}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
