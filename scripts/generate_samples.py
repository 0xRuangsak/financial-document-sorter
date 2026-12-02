#!/usr/bin/env python3
"""Generate the fictional year-end pile. No real personal data."""

from pathlib import Path

from PIL import Image, ImageDraw, ImageFont, PngImagePlugin

ROOT = Path(__file__).resolve().parents[1] / "samples"
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


def pdf_bytes(lines: list[str]) -> bytes:
    def esc(value: str) -> str:
        return value.replace("\\", "\\\\").replace("(", "\\(").replace(")", "\\)")

    commands = ["BT", "/F1 11 Tf", "64 740 Td"]
    for index, line in enumerate(lines):
        if index:
            commands.append("0 -16 Td")
        commands.append(f"({esc(line)}) Tj")
    commands.append("ET")
    stream = "\n".join(commands).encode("latin-1", "replace")
    objects = [
        b"<< /Type /Catalog /Pages 2 0 R >>",
        b"<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
        b"<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>",
        f"<< /Length {len(stream)} >>\nstream\n".encode() + stream + b"\nendstream",
        b"<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    ]
    out = bytearray(b"%PDF-1.4\n")
    offsets = [0]
    for number, obj in enumerate(objects, start=1):
        offsets.append(len(out))
        out += f"{number} 0 obj\n".encode()
        out += obj
        out += b"\nendobj\n"
    xref = len(out)
    out += f"xref\n0 {len(objects) + 1}\n".encode()
    out += b"0000000000 65535 f \n"
    for offset in offsets[1:]:
        out += f"{offset:010d} 00000 n \n".encode()
    out += (
        f"trailer << /Size {len(objects) + 1} /Root 1 0 R >>\nstartxref\n{xref}\n%%EOF\n".encode()
    )
    return bytes(out)


def write_xlsx(path: Path, rows: list[list], sheet: str = "Floor plan") -> None:
    """A minimal .xlsx: one sheet, shared strings, fixed timestamps so the
    bytes are the same on every run."""
    import zipfile
    from xml.sax.saxutils import escape

    strings: list[str] = []

    def index(text: str) -> int:
        if text not in strings:
            strings.append(text)
        return strings.index(text)

    body = []
    for r, row in enumerate(rows, 1):
        cells = []
        for c, value in enumerate(row):
            ref = f"{'ABCDEFGHIJ'[c]}{r}"
            if isinstance(value, str):
                cells.append(f'<c r="{ref}" t="s"><v>{index(value)}</v></c>')
            else:
                cells.append(f'<c r="{ref}"><v>{value}</v></c>')
        body.append(f'<row r="{r}">{"".join(cells)}</row>')
    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    pkg = "http://schemas.openxmlformats.org/package/2006"
    parts = {
        "[Content_Types].xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="{pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sharedStrings+xml"/></Types>',
        "_rels/.rels": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{pkg}/relationships"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="{main}" xmlns:r="{rel}"><sheets><sheet name="{escape(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="{pkg}/relationships"><Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{rel}/sharedStrings" Target="sharedStrings.xml"/></Relationships>',
        "xl/worksheets/sheet1.xml": f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="{main}"><sheetData>{"".join(body)}</sheetData></worksheet>',
    }
    shared = "".join(f"<si><t>{escape(t)}</t></si>" for t in strings)
    parts["xl/sharedStrings.xml"] = f'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><sst xmlns="{main}" count="{len(strings)}" uniqueCount="{len(strings)}">{shared}</sst>'
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in parts.items():
            info = zipfile.ZipInfo(name, date_time=(2025, 12, 1, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, data)


def write_pdf(path: Path, lines: list[str]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(pdf_bytes(lines))


def write_receipt_png(path: Path, lines: list[str], text: str) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    image = Image.new("RGB", (900, 1200), "#ffffff")
    draw = ImageDraw.Draw(image)
    draw.rectangle((0, 0, 900, 96), fill="#444fbf")
    bold = ImageFont.truetype(FONT_BOLD, 36)
    regular = ImageFont.truetype(FONT, 28)
    small = ImageFont.truetype(FONT, 22)
    draw.text((48, 28), lines[0], fill="#ffffff", font=bold)
    y = 150
    for line in lines[1:]:
        face = bold if line.startswith("Total") or line.startswith("Vendor") else regular
        if line.startswith("Paid"):
            face = small
        draw.text((64, y), line, fill="#141414", font=face)
        y += 56
    draw.rectangle((64, 1040, 836, 1120), outline="#f0f0f0", width=2)
    draw.text((80, 1068), "Card purchase  ·  demo sample", fill="#595959", font=small)
    info = PngImagePlugin.PngInfo()
    info.add_text("vault-text", text)
    image.save(path, pnginfo=info)


DOCS = {
    "library/harbor/harbor-sales-summary.pdf": [
        "Harbor Bakehouse",
        "Sales summary",
        "Payment received from the weekend markets",
        "Revenue summary for November 2025",
        "Total: $6,420.00",
        "Date: 2025-11-30",
        "Prepared for Northline Ledger",
    ],
    "library/harbor/harbor-sysco-invoice.pdf": [
        "INVOICE",
        "Vendor: Sysco",
        "Bill to: Harbor Bakehouse",
        "Produce and dry goods",
        "Amount due: $940.15",
        "Date: 2025-11-12",
        "Please pay within 21 days.",
    ],
    "library/harbor/harbor-pay-stub.pdf": [
        "Harbor Bakehouse",
        "Pay stub",
        "Employee: Mira Chen",
        "Pay period: October 2025",
        "Gross pay: $3,200.00",
        "Net pay: $2,540.00",
        "Date: 2025-10-31",
    ],
    "library/harbor/harbor-bank-nov.pdf": [
        "Harbor Bakehouse",
        "Northline Credit Union",
        "Bank statement",
        "Checking account 2204",
        "Statement period: November 2025",
        "Beginning balance: $12,004.11",
        "Ending balance: $9,880.40",
        "Date: 2025-11-30",
    ],
    "library/lumen/lumen-1099-nec.pdf": [
        "Form 1099-NEC",
        "Payer: Lumen Clinic",
        "Nonemployee compensation: $8,400.00",
        "Tax year 2025",
        "Date: 2026-01-20",
        "Copy for the preparer",
    ],
    "library/lumen/lumen-supplies-receipt.pdf": [
        "Lumen Clinic",
        "Store receipt",
        "Vendor: MedSupply Co",
        "Gloves and wipes",
        "Subtotal: $118.00",
        "Total: $126.80",
        "Date: 2025-09-04",
    ],
    "library/lumen/lumen-expense-report.pdf": [
        "Lumen Clinic",
        "Expense report",
        "Reimbursement for a clinical conference",
        "Total: $640.00",
        "Date: 2025-08-19",
        "Submitted to Northline Ledger",
    ],
    "library/lumen/lumen-card-statement.pdf": [
        "Lumen Clinic",
        "Card statement",
        "Business card ending 1884",
        "Transaction listing",
        "November 2025",
        "Total: $2,110.33",
        "Date: 2025-11-30",
    ],
    "inbox/studio-retainer-deposit.pdf": [
        "Paypers Studio",
        "Payment received",
        "Payer: Northwind Gallery",
        "Retainer received for brand work",
        "Amount: $2,400.00",
        "Date: 2025-12-01",
        "Deposited to the operating account.",
        "Prepared for Ploy.",
    ],
    "inbox/staples-store-slip.pdf": [
        "STAPLES",
        "Store receipt",
        "Vendor: Staples",
        "Copy paper and toner",
        "Subtotal: $80.00",
        "Tax: $6.40",
        "Total: $86.40",
        "Date: November 2, 2025",
        "Paid by Visa ending 4242",
    ],
    "inbox/first-national-checking-dec.pdf": [
        "Paypers Studio",
        "First National Bank",
        "Bank statement",
        "Checking account 7781",
        "Statement period: December 2025",
        "Beginning balance: $8,120.14",
        "Ending balance: $6,440.22",
        "Date: 2025-12-31",
    ],
    "inbox/payroll-register-nov.pdf": [
        "Paypers Studio",
        "Payroll register",
        "Pay period: November 1-30, 2025",
        "Employee: Ploy",
        "Gross pay: $4,800.00",
        "Net pay: $3,910.00",
        "Date: 2025-11-30",
    ],
    "inbox/issued-invoice-1044.pdf": [
        "INVOICE",
        "Paypers Studio",
        "Invoice 1044",
        "Bill to: Harbor Bakehouse",
        "Brand illustrations",
        "Amount due: $1,800.00",
        "Date: 2025-10-14",
        "Please pay within 15 days.",
    ],
    "inbox/form-w2-2025.pdf": [
        "Form W-2 Wage and Tax Statement",
        "Tax year 2025",
        "Employer: Paypers Studio",
        "Employee: Ploy",
        "Wages: $57,600.00",
        "Federal income tax withheld: $6,200.00",
        "Date: 2026-01-15",
    ],
}

COFFEE = [
    "BLUEBOTTLE COFFEE",
    "Store receipt",
    "Vendor: Bluebottle Coffee",
    "Espresso and pastry",
    "Total: $14.25",
    "Date: December 18, 2025",
    "Paid",
]


def main() -> None:
    for relative, lines in DOCS.items():
        write_pdf(ROOT / relative, lines)
    write_receipt_png(
        ROOT / "inbox" / "scan-photo-12.png",
        COFFEE,
        "\n".join(COFFEE) + "\n",
    )
    note = ROOT / "inbox" / "landlord-note.txt"
    note.write_text(
        "Note to the file\n"
        "Please call the landlord about the studio leak before January.\n"
        "This is not a bill.\n",
        encoding="utf-8",
    )
    # A real workbook with no financial words: Vault reads its cells but no
    # folder fits, so it lands in Other and asks to be checked.
    write_xlsx(
        ROOT / "inbox" / "studio-floorplan.xlsx",
        [["Floor plan, Paypers Studio office"], ["Room", "Area (sq m)"], ["Studio A", 42], ["Studio B", 36], ["Storage", 12]],
    )
    # The Thai café's pile: its PDFs come from generate_thai_samples.cjs.
    cafe = ROOT / "piles" / "baansuan"
    write_xlsx(
        cafe / "เงินเดือน พย.xlsx",
        [
            ["ทะเบียนเงินเดือน ร้านกาแฟบ้านสวน เดือนพฤศจิกายน 2568"],
            ["พนักงาน", "เงินเดือน", "ประกันสังคม", "รับสุทธิ"],
            ["มายด์", 15000, 750, 14250],
            ["ต้น", 13000, 650, 12350],
            ["รวม", 28000, 1400, 26600],
        ],
        sheet="เงินเดือน",
    )
    (cafe / "ฝากบอกพี่.txt").write_text(
        "พี่คะ เดือนหน้าร้านจะปิดซ่อมหลังคา 3 วันนะคะ\n"
        "ถ้าต้องใช้เอกสารอะไรเพิ่ม ทักมาในไลน์ได้เลยค่ะ\n",
        encoding="utf-8",
    )
    print(f"wrote samples under {ROOT}")


if __name__ == "__main__":
    main()
