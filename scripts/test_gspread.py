import sys
from pathlib import Path

import gspread

SPREADSHEET_ID = "1OQGwfjLFK-gfoCTGci4dCaS-XudaunNR04judFtFjNE"
TARGET_SHEET = "Input_Harian"


def find_last_filled_rows(ws, limit=5):
    """Cari baris data aktif terakhir di Input_Harian berdasar kolom B, C, D, dan M."""
    header_rows, col_bd, col_m = ws.batch_get(["A2:M2", "B3:D", "M3:M"])
    headers = header_rows[0] if header_rows else []

    max_len = max(len(col_bd), len(col_m))
    filled_row_numbers = []

    for idx in range(max_len):
        bd = col_bd[idx] if idx < len(col_bd) else []
        m_row = col_m[idx] if idx < len(col_m) else []

        b_val = str(bd[0]).strip() if len(bd) > 0 else ""
        c_val = str(bd[1]).strip() if len(bd) > 1 else ""
        d_val = str(bd[2]).strip() if len(bd) > 2 else ""
        m_val = str(m_row[0]).strip() if len(m_row) > 0 else ""

        if b_val or c_val or d_val or m_val:
            filled_row_numbers.append(3 + idx)

    if not filled_row_numbers:
        return headers, []

    target_rows = filled_row_numbers[-limit:]
    start_row = target_rows[0]
    end_row = target_rows[-1]
    raw_block = ws.get(f"A{start_row}:M{end_row}")

    selected = []
    target_set = set(target_rows)
    for offset, row in enumerate(raw_block):
        row_num = start_row + offset
        if row_num in target_set:
            selected.append((row_num, row))

    return headers, selected


def main():
    # Pastikan output UTF-8 aman di terminal Windows (emoji status ✅ / ⚠️)
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8")

    root_dir = Path(__file__).resolve().parent.parent
    cred_path = root_dir / "credentials.json"
    if not cred_path.exists():
        print(f"ERROR: File {cred_path.name} tidak ditemukan di root proyek.", file=sys.stderr)
        sys.exit(1)

    gc = gspread.service_account(filename=str(cred_path))
    sh = gc.open_by_key(SPREADSHEET_ID)

    print(f"Koneksi BERHASIL! Spreadsheet: {sh.title}")
    print("\nDaftar sheet yang tersedia:")
    worksheets = sh.worksheets()
    for idx, ws in enumerate(worksheets, start=1):
        print(f"  {idx}. {ws.title} (rows={ws.row_count}, cols={ws.col_count})")

    ws_input = sh.worksheet(TARGET_SHEET)
    headers, last_rows = find_last_filled_rows(ws_input, limit=5)

    print(f"\n5 baris aktif terakhir dari sheet '{TARGET_SHEET}' (A:M):")
    if headers:
        print(f"Header (Baris 2): {headers}")
    if not last_rows:
        print("  (Belum ada baris data aktif)")
        return

    for row_num, values in last_rows:
        padded = values + [""] * max(0, len(headers) - len(values))
        summary = " | ".join(
            f"{headers[i] if i < len(headers) else f'Col{i+1}'}: {padded[i]}"
            for i in range(len(padded))
        )
        print(f"  Baris {row_num}: {summary}")


if __name__ == "__main__":
    main()
