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
import subprocess
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
OUTPUT_JS = DATA_DIR / "roads-data.js"
INDEX_HTML = BASE_DIR / "index.html"
LIVE_URL = "https://manit-ch.github.io/SBPAO-road-search/"

THAI_MONTH_SHORT = {
    "มกราคม": "ม.ค.",
    "กุมภาพันธ์": "ก.พ.",
    "มีนาคม": "มี.ค.",
    "เมษายน": "เม.ย.",
    "พฤษภาคม": "พ.ค.",
    "มิถุนายน": "มิ.ย.",
    "กรกฎาคม": "ก.ค.",
    "สิงหาคม": "ส.ค.",
    "กันยายน": "ก.ย.",
    "ตุลาคม": "ต.ค.",
    "พฤศจิกายน": "พ.ย.",
    "ธันวาคม": "ธ.ค.",
}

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


def shorten_order_title(title: str) -> str:
    """ย่อชื่อคำสั่งให้พอดี 1 บรรทัดบนมือถือ เช่น คำสั่งองค์การบริหารส่วนจังหวัดสระบุรี ที่ 3666/2569 -> คำสั่งที่ 3666/2569"""
    m = re.search(r"ที่\s*([\d/]+)", title)
    if m and "คำสั่ง" in title:
        return f"คำสั่งที่ {m.group(1)}"
    return title.strip()


def shorten_thai_date(date_text: str) -> str:
    result = date_text.strip()
    for full, abbr in THAI_MONTH_SHORT.items():
        result = result.replace(full, abbr)
    return result


def detect_order_meta_from_rows(rows: list[list[str]], header_idx: int) -> tuple[str, str]:
    """ตรวจจับชื่อคำสั่งและวันที่จากบรรทัดหัวกระดาษด้านบนของ CSV/Excel (ถ้ามี)"""
    for row in rows[:header_idx]:
        joined = " ".join(str(c).strip() for c in row if str(c).strip())
        if "คำสั่ง" in joined:
            m = re.search(r"(คำสั่ง.+?)(?:\s+ลงวันที่\s+(.+))?$", joined)
            if m:
                title = shorten_order_title(m.group(1).strip())
                date = shorten_thai_date((m.group(2) or "").strip())
                return title, date
    return "", ""


def compute_next_cache_version(html_text: str, today_str: str | None = None) -> str:
    today = today_str or dt.date.today().strftime("%Y%m%d")
    matches = re.findall(r"\?v=(\d{8})-(\d+)", html_text)
    same_day = [int(seq) for date_part, seq in matches if date_part == today]
    next_seq = (max(same_day) + 1) if same_day else 1
    return f"{today}-{next_seq}"


def bump_cache_buster(index_html: Path = INDEX_HTML, today_str: str | None = None) -> str | None:
    """อัปเดตเลข ?v= ท้ายไฟล์ styles.css / roads-data.js / app.js เพื่อกันมือถือดึงไฟล์เก่าจาก cache"""
    if not index_html.exists():
        return None
    text = index_html.read_text(encoding="utf-8")
    new_version = compute_next_cache_version(text, today_str=today_str)
    pattern = re.compile(
        r'((?:href|src)="\./(?:styles\.css|data/roads-data\.js|app\.js))(?:\?v=[^"]*)?(")'
    )
    updated, count = pattern.subn(rf"\1?v={new_version}\2", text)
    if count == 0:
        return None
    index_html.write_text(updated, encoding="utf-8")
    return new_version


def push_to_github(base_dir: Path, order_title: str, new_version: str | None) -> int:
    """commit และ push ไฟล์ข้อมูลที่อัปเดตขึ้น GitHub Pages"""
    files_to_stage = ["data/roads-data.js"]
    if (base_dir / "index.html").exists():
        files_to_stage.append("index.html")

    add_res = subprocess.run(
        ["git", "add", "--", *files_to_stage],
        cwd=base_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if add_res.returncode != 0:
        print(f"ไม่สามารถเตรียมไฟล์ (git add) ได้: {add_res.stderr.strip()}")
        return 1

    diff_res = subprocess.run(
        ["git", "diff", "--cached", "--quiet"],
        cwd=base_dir,
    )
    if diff_res.returncode == 0:
        print("ไม่พบการเปลี่ยนแปลงใหม่สำหรับส่งขึ้น GitHub")
        return 0

    label = order_title or "roads"
    ver = f" ({new_version})" if new_version else ""
    commit_msg = f"Update roads data: {label}{ver}"

    commit_res = subprocess.run(
        ["git", "commit", "-m", commit_msg],
        cwd=base_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if commit_res.returncode != 0:
        print(f"commit ไม่สำเร็จ: {commit_res.stderr.strip() or commit_res.stdout.strip()}")
        return 1

    print("กำลังส่งข้อมูลขึ้น GitHub...")
    push_res = subprocess.run(
        ["git", "push"],
        cwd=base_dir,
        capture_output=True,
        text=True,
        encoding="utf-8",
        errors="replace",
    )
    if push_res.returncode != 0:
        print(f"ส่งขึ้น GitHub (git push) ไม่สำเร็จ: {push_res.stderr.strip() or push_res.stdout.strip()}")
        print("หมายเหตุ: ข้อมูลในเครื่องอัปเดตแล้ว กรุณาตรวจสอบอินเทอร์เน็ตแล้วลอง push ใหม่อีกครั้ง")
        return 1

    print("\nส่งขึ้น GitHub สำเร็จแล้ว!")
    print(f"รอ GitHub Pages รีบิลด์ประมาณ 30-60 วินาที แล้วเปิดที่: {LIVE_URL}")
    return 0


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
        return f"{order_title} ({order_date})"
    if order_title:
        return order_title
    return fallback


def main() -> int:
    parser = argparse.ArgumentParser(description="อัปเดต data/roads-data.js จากไฟล์ Excel หรือ CSV")
    parser.add_argument("source", nargs="?", help="พาธไฟล์ .xlsx หรือ .csv (เว้นว่างจะใช้ไฟล์ล่าสุดใน data/)")
    parser.add_argument("--order-title", help="ชื่อ/เลขที่คำสั่งใหม่ (แบบย่อ เช่น คำสั่งที่ 3666/2569)")
    parser.add_argument("--order-date", help="วันที่คำสั่งใหม่ (แบบย่อ เช่น 29 ก.ย. 2569)")
    parser.add_argument("--order-url", help="ลิงก์ PDF คำสั่งใหม่ (Google Drive / https://...)")
    parser.add_argument("--interactive", action="store_true", help="ถามยืนยันข้อมูลคำสั่ง ลิงก์ PDF และการ push ขึ้น GitHub")
    parser.add_argument("--push", action="store_true", help="ส่งไฟล์ขึ้น GitHub Pages อัตโนมัติหลังอัปเดต")
    parser.add_argument("--no-bump", action="store_true", help="ไม่ต้องอัปเดตเลข ?v= ใน index.html")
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
    new_version = None if args.no_bump else bump_cache_buster(INDEX_HTML)

    print(f"\nสำเร็จ! อัปเดตข้อมูลทั้งหมด {len(records)} สายทาง -> {OUTPUT_JS}")
    if order_title:
        print(f"คำสั่งอ้างอิง: {order_title} ({order_date})" if order_date else f"คำสั่งอ้างอิง: {order_title}")
    if order_url:
        print(f"ลิงก์ PDF: {order_url}")
    if new_version:
        print(f"อัปเดตเลขรุ่นกัน cache ใน index.html -> ?v={new_version}")

    should_push = args.push
    if args.interactive and not should_push:
        ans = input("\nต้องการอัปเดตขึ้นเว็บ GitHub เลยไหม? (Y/N) [N]: ").strip().lower()
        should_push = ans in ("y", "yes", "ใช่", "ตกลง")

    if should_push:
        return push_to_github(BASE_DIR, order_title, new_version)
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
