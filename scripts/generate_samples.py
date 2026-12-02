#!/usr/bin/env python3
"""Generate Clerkbox's fictional sample documents.

Everything here is made up: Fernhill Tax & Bookkeeping's four demo clients,
their employers, banks, suppliers and customers. Staples and Adobe appear only
as everyday vendors. Every form is stamped "SAMPLE - fictional data".

    samples/inbox/                 Ortiz Design Studio's unsorted pile (13 files)
    samples/library/<client>/      pre-sorted files for Bramble, North Pine, Saltwater

Needs reportlab (PDFs with a real text layer) and Pillow (the phone photo):
    pip install reportlab pillow
The output is deterministic: fixed seeds, fixed PDF metadata dates, fixed zip
timestamps, so running it twice gives the same bytes.
"""

from __future__ import annotations

import io
import math
import random
import shutil
import zipfile
from pathlib import Path
from xml.sax.saxutils import escape

from PIL import Image, ImageDraw, ImageFilter, ImageFont
from reportlab.lib.colors import Color, HexColor, black, white
from reportlab.lib.pagesizes import A4, landscape, letter
from reportlab.pdfgen import canvas

ROOT = Path(__file__).resolve().parents[1] / "samples"
INBOX = ROOT / "inbox"
LIBRARY = ROOT / "library"

SAMPLE_MARK = "SAMPLE - fictional data"
INK = HexColor("#111111")
GREY = HexColor("#6B7280")
LIGHT = HexColor("#E5E7EB")
SHADE = HexColor("#F3F4F6")

FONT_DIR = Path("/usr/share/fonts/truetype")


def money(value: float, symbol: str = "$") -> str:
    return f"{symbol}{value:,.2f}"


def num(value: float) -> str:
    return f"{value:,.2f}"


# ---------------------------------------------------------------- PDF helpers


class Page:
    """A reportlab canvas with top-down coordinates and a few form helpers.

    Text is drawn in reading order, because the backend's PDF reader keeps the
    order of the content stream: a box label, then its value, then the next
    box. That keeps a value on the line below its label, as on a real form.
    """

    def __init__(self, path: Path, size=letter, title: str = "", author: str = "Clerkbox samples"):
        path.parent.mkdir(parents=True, exist_ok=True)
        self.path = path
        self.w, self.h = size
        self.c = canvas.Canvas(str(path), pagesize=size, invariant=1, pageCompression=1)
        self.c.setTitle(title or path.stem)
        self.c.setAuthor(author)
        self.c.setCreator("Clerkbox sample generator")
        self.c.setSubject(SAMPLE_MARK)

    def y(self, top: float) -> float:
        return self.h - top

    def text(self, x, top, s, size=9, bold=False, color=INK, font=None):
        self.c.setFillColor(color)
        self.c.setFont(font or ("Helvetica-Bold" if bold else "Helvetica"), size)
        self.c.drawString(x, self.y(top), s)

    def right(self, x, top, s, size=9, bold=False, color=INK, font=None):
        self.c.setFillColor(color)
        self.c.setFont(font or ("Helvetica-Bold" if bold else "Helvetica"), size)
        self.c.drawRightString(x, self.y(top), s)

    def center(self, x, top, s, size=9, bold=False, color=INK, font=None):
        self.c.setFillColor(color)
        self.c.setFont(font or ("Helvetica-Bold" if bold else "Helvetica"), size)
        self.c.drawCentredString(x, self.y(top), s)

    def rect(self, x, top, w, h, stroke=INK, fill=None, width=0.6):
        self.c.setLineWidth(width)
        self.c.setStrokeColor(stroke)
        if fill is not None:
            self.c.setFillColor(fill)
        self.c.rect(x, self.y(top + h), w, h, stroke=1 if stroke is not None else 0, fill=1 if fill is not None else 0)

    def fill(self, x, top, w, h, color):
        self.c.setFillColor(color)
        self.c.rect(x, self.y(top + h), w, h, stroke=0, fill=1)

    def line(self, x1, top1, x2, top2, color=INK, width=0.6, dash=None):
        self.c.setLineWidth(width)
        self.c.setStrokeColor(color)
        if dash:
            self.c.setDash(*dash)
        self.c.line(x1, self.y(top1), x2, self.y(top2))
        if dash:
            self.c.setDash()

    def box(self, x, top, w, h, label, value="", value_size=10, lines=None, fill=None, align="left", label_size=6.3):
        """A form box: small label at the top left, value below it."""
        if fill is not None:
            self.fill(x, top, w, h, fill)
        self.rect(x, top, w, h)
        label_lines = label.split("\n")
        for i, part in enumerate(label_lines):
            self.text(x + 3, top + 8 + i * (label_size + 1.5), part, size=label_size)
        base = top + 8 + (len(label_lines) - 1) * (label_size + 1.5)
        values = lines if lines is not None else ([value] if value else [])
        for i, v in enumerate(values):
            t = base + value_size + 3 + i * (value_size + 2)
            if align == "right":
                self.right(x + w - 5, t, v, size=value_size, font="Courier-Bold" if value_size >= 10 else "Courier")
            else:
                self.text(x + 6, t, v, size=value_size, font="Courier-Bold" if value_size >= 10 else "Courier")

    def sample_mark(self):
        self.c.saveState()
        self.right(self.w - 18, 14, SAMPLE_MARK, size=6.5, color=HexColor("#9CA3AF"))
        self.c.restoreState()

    def table(self, x, top, cols, rows, row_h=15, header_fill=SHADE, size=8.2, bold_last=False, zebra=True):
        """cols: [(title, width, align)]; rows: list of lists of strings."""
        width = sum(c[1] for c in cols)
        self.fill(x, top, width, row_h, header_fill)
        cx = x
        for title, w, align in cols:
            if align == "right":
                self.right(cx + w - 5, top + row_h - 4.5, title, size=size - 0.4, bold=True)
            else:
                self.text(cx + 5, top + row_h - 4.5, title, size=size - 0.4, bold=True)
            cx += w
        t = top + row_h
        for i, row in enumerate(rows):
            last = bold_last and i == len(rows) - 1
            if zebra and i % 2 == 1 and not last:
                self.fill(x, t, width, row_h, HexColor("#FAFAFA"))
            if last:
                self.line(x, t, x + width, t, width=0.8)
            cx = x
            for (title, w, align), cell in zip(cols, row):
                if align == "right":
                    self.right(cx + w - 5, t + row_h - 4.5, cell, size=size, bold=last)
                else:
                    self.text(cx + 5, t + row_h - 4.5, cell, size=size, bold=last)
                cx += w
            t += row_h
        self.line(x, t, x + width, t, color=LIGHT)
        return t

    def save(self):
        self.sample_mark()
        self.c.showPage()
        self.c.save()


def letterhead(p: Page, name: str, lines: list[str], accent, mark: str | None = None, right_title: str | None = None):
    """A business letterhead: a coloured mark, the name, address lines."""
    x = 48
    if mark:
        p.fill(x, 40, 34, 34, accent)
        p.center(x + 17, 63, mark, size=15, bold=True, color=white)
        x += 46
    p.text(x, 54, name, size=16, bold=True, color=INK)
    for i, line in enumerate(lines):
        p.text(x, 68 + i * 11, line, size=8.2, color=GREY)
    if right_title:
        p.right(p.w - 48, 60, right_title, size=22, bold=True, color=accent)


# ------------------------------------------------------------------- US forms


def w2_copy(p: Page, top: float, copy_line: str, d: dict):
    x0, width = 36, p.w - 72
    left_w = 270
    col = (width - left_w) / 2
    # Header strip.
    p.box(x0, top, 92, 26, "22222", "", fill=None)
    p.box(x0 + 92, top, 178, 26, "a  Employee's social security number", d["ssn"])
    p.box(x0 + left_w, top, width - left_w, 26, "Safe, accurate, FAST! Use", "", label_size=6)
    p.text(x0 + left_w + 6, top + 20, "OMB No. 1545-0029", size=8, bold=True)
    top += 26
    # Left column.
    p.box(x0, top, left_w, 26, "b  Employer identification number (EIN)", d["ein"])
    p.box(x0, top + 26, left_w, 62, "c  Employer's name, address, and ZIP code", lines=d["employer"])
    p.box(x0, top + 88, left_w, 24, "d  Control number", d.get("control", ""))
    p.box(x0, top + 112, left_w, 30, "e  Employee's first name and initial      Last name", d["employee"])
    p.box(x0, top + 142, left_w, 50, "f  Employee's address and ZIP code", lines=d["employee_address"])
    # Right column, two boxes per row.
    rows = [
        ("1  Wages, tips, other compensation", d["box1"], "2  Federal income tax withheld", d["box2"]),
        ("3  Social security wages", d["box3"], "4  Social security tax withheld", d["box4"]),
        ("5  Medicare wages and tips", d["box5"], "6  Medicare tax withheld", d["box6"]),
        ("7  Social security tips", "", "8  Allocated tips", ""),
        ("9", "", "10  Dependent care benefits", ""),
        ("11  Nonqualified plans", "", "12a  See instructions for box 12", ""),
        ("13  Statutory     Retirement     Third-party\n      employee        plan               sick pay", "", "12b", ""),
        ("14  Other", "", "12c", ""),
    ]
    rt = top
    rh = 192 / len(rows)
    for la, va, lb, vb in rows:
        p.box(x0 + left_w, rt, col, rh, la, va, align="right", fill=SHADE if la == "9" else None, label_size=5.9)
        p.box(x0 + left_w + col, rt, col, rh, lb, vb, align="right", label_size=5.9)
        rt += rh
    # Checkboxes in box 13.
    box13 = rt - 2 * rh
    for i in range(3):
        p.rect(x0 + left_w + 20 + i * 44, box13 + 17, 6, 6)
    top += 192
    # State and local line.
    widths = [(34, "15  State"), (98, "Employer's state ID number"), (80, "16  State wages, tips, etc."), (70, "17  State income tax"),
              (80, "18  Local wages, tips, etc."), (70, "19  Local income tax"), (width - 432, "20  Locality name")]
    sx = x0
    for w, label in widths:
        value = d["state"] if label.startswith("15") else ""
        p.box(sx, top, w, 30, label, value, label_size=5.6)
        sx += w
    top += 30
    # Title band.
    p.text(x0, top + 22, "Form", size=8)
    p.text(x0 + 24, top + 24, "W-2", size=24, bold=True)
    p.text(x0 + 82, top + 16, "Wage and Tax", size=12, bold=True)
    p.text(x0 + 82, top + 29, "Statement", size=12, bold=True)
    p.text(x0 + 190, top + 27, "2025", size=26, bold=True, color=HexColor("#9CA3AF"))
    p.right(x0 + width, top + 14, "Department of the Treasury - Internal Revenue Service", size=7.5)
    p.text(x0, top + 44, copy_line, size=7.5, bold=True)


def make_w2(path: Path):
    p = Page(path, letter, title="Form W-2 2025 - Maya Ortiz")
    d = {
        "ssn": "XXX-XX-4417",
        "ein": "74-3318206",
        "employer": ["Lakeview Creative Agency", "1180 Lakeview Dr, Suite 300", "Austin, TX 78704"],
        "control": "LCA-0193",
        "employee": "Maya R      Ortiz",
        "employee_address": ["2210 Cedar Bend Ln", "Austin, TX 78745"],
        "box1": money(18400), "box2": money(1104),
        "box3": money(18400), "box4": money(1140.80),
        "box5": money(18400), "box6": money(266.80),
        "state": "TX",
    }
    w2_copy(p, 40, "Copy B - To Be Filed With Employee's FEDERAL Tax Return. This information is being furnished to the Internal Revenue Service.", d)
    p.line(24, 396, p.w - 24, 396, color=GREY, dash=(4, 3))
    w2_copy(p, 410, "Copy C - For EMPLOYEE'S RECORDS (See Notice to Employee on the back of Copy B.)", d)
    p.save()


def form_1099(path: Path, title: str, kind: str, rev: str, payer: list[str], payer_tin: str, recipient: list[str],
              recipient_tin: str, account: str, boxes: list[tuple[str, str]], omb: str):
    p = Page(path, letter, title=title)
    x0, top = 36, 48
    width = p.w - 72
    left_w, mid_w = 250, 160
    right_w = width - left_w - mid_w
    p.rect(x0, top, width, 330, width=1)
    p.box(x0, top, left_w, 74, "PAYER'S name, street address, city or town, state or province, country,\nZIP or foreign postal code, and telephone no.", lines=payer, label_size=5.6)
    p.box(x0, top + 74, left_w / 2, 30, "PAYER'S TIN", payer_tin)
    p.box(x0 + left_w / 2, top + 74, left_w / 2, 30, "RECIPIENT'S TIN", recipient_tin)
    p.box(x0, top + 104, left_w, 30, "RECIPIENT'S name", recipient[0])
    p.box(x0, top + 134, left_w, 30, "Street address (including apt. no.)", recipient[1])
    p.box(x0, top + 164, left_w, 30, "City or town, state or province, country, and ZIP or foreign postal code", recipient[2], label_size=5.6)
    p.box(x0, top + 194, left_w, 30, "Account number (see instructions)", account)
    p.box(x0, top + 224, left_w, 106, "", "")
    # Middle column: numbered boxes.
    bh = 330 / len(boxes)
    for i, (label, value) in enumerate(boxes):
        p.box(x0 + left_w, top + i * bh, mid_w, bh, label, value, align="right", label_size=5.8)
    # Right column: form name, year, title, copy.
    rx = x0 + left_w + mid_w
    p.box(rx, top, right_w, 74, "", "")
    p.text(rx + 8, top + 16, f"OMB No. {omb}", size=7.5)
    p.text(rx + 8, top + 34, "Form", size=7.5)
    p.text(rx + 30, top + 36, kind, size=15, bold=True)
    p.text(rx + 8, top + 50, rev, size=7)
    p.text(rx + 8, top + 66, "For calendar year 2025", size=8, bold=True)
    for i, word in enumerate(title.split(" - ")[-1].split(" ")):
        p.text(rx + 8, top + 96 + i * 15, word, size=12.5, bold=True)
    p.text(rx + 8, top + 150, "Copy B", size=11, bold=True)
    p.text(rx + 8, top + 163, "For Recipient", size=9, bold=True)
    note = [
        "This is important tax information and is",
        "being furnished to the IRS. If you are",
        "required to file a return, a negligence",
        "penalty or other sanction may be imposed",
        "on you if this income is taxable and the",
        "IRS determines that it has not been",
        "reported.",
    ]
    for i, line in enumerate(note):
        p.text(rx + 6, top + 184 + i * 10, line, size=6.1)
    p.text(x0, top + 346, f"Form {kind} {rev.replace('(', '').replace(')', '')}", size=8, bold=True)
    p.text(x0 + 220, top + 346, "(keep for your records)", size=7.5)
    p.right(x0 + width, top + 346, "Department of the Treasury - Internal Revenue Service", size=7.5)
    p.save()


def make_1099_nec(path: Path):
    form_1099(
        path, "Form 1099-NEC - Nonemployee Compensation", "1099-NEC", "(Rev. April 2025)",
        ["Brightline Media Inc.", "400 Congress Ave, Suite 1200", "Austin, TX 78701", "(512) 555-0188"], "86-2047713",
        ["Ortiz Design Studio LLC", "1906 E Cesar Chavez St", "Austin, TX 78702"], "XX-XXX6620", "BLM-V-0441",
        [
            ("1  Nonemployee compensation", money(12750)),
            ("2  Payer made direct sales totaling $5,000 or more\nof consumer products to recipient for resale", ""),
            ("3  Excess golden parachute payments", ""),
            ("4  Federal income tax withheld", money(0)),
            ("5  State tax withheld", ""),
            ("6  State/Payer's state no.", ""),
            ("7  State income", ""),
        ],
        "1545-0116",
    )


def make_1099_misc(path: Path):
    form_1099(
        path, "Form 1099-MISC - Miscellaneous Information", "1099-MISC", "(Rev. April 2025)",
        ["Hill Country Coworking LLC", "2400 E 6th St", "Austin, TX 78702", "(512) 555-0162"], "92-3381054",
        ["Ortiz Design Studio LLC", "1906 E Cesar Chavez St", "Austin, TX 78702"], "XX-XXX6620", "HCC-2025-17",
        [
            ("1  Rents", money(3600)),
            ("2  Royalties", ""),
            ("3  Other income", ""),
            ("4  Federal income tax withheld", money(0)),
            ("5  Fishing boat proceeds", ""),
            ("6  Medical and health care payments", ""),
            ("8  Substitute payments in lieu of\ndividends or interest", ""),
            ("9  Crop insurance proceeds", ""),
            ("10  Gross proceeds paid to an attorney", ""),
            ("15  Nonqualified deferred compensation", ""),
            ("16  State tax withheld", ""),
            ("17  State/Payer's state no.", ""),
        ],
        "1545-0115",
    )


# --------------------------------------------------------------- statements


def statement(path: Path, size, bank: str, bank_lines: list[str], accent, title: str, holder: list[str],
              meta: list[tuple[str, str]], summary: list[tuple[str, str]], cols, rows, footer: list[str], mark: str):
    p = Page(path, size, title=f"{bank} - {title}")
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, bank, bank_lines, accent, mark=mark)
    p.right(p.w - 48, 54, title, size=12, bold=True)
    for i, (k, v) in enumerate(meta):
        p.right(p.w - 48, 70 + i * 11, f"{k}: {v}", size=8.2)
    top = 130
    for i, line in enumerate(holder):
        p.text(48, top + i * 12, line, size=9.5, bold=i == 0)
    # Summary box.
    sx, sw = p.w - 48 - 230, 230
    p.rect(sx, top - 12, sw, 18 + 15 * len(summary), stroke=LIGHT)
    p.fill(sx, top - 12, sw, 16, SHADE)
    p.text(sx + 8, top, "Account summary", size=8.5, bold=True)
    for i, (k, v) in enumerate(summary):
        last = i == len(summary) - 1
        p.text(sx + 8, top + 17 + i * 15, k, size=8.5, bold=last)
        p.right(sx + sw - 8, top + 17 + i * 15, v, size=8.5, bold=last)
    top = max(top + 12 * len(holder), top + 18 + 15 * len(summary)) + 22
    p.text(48, top, "Transactions", size=10, bold=True)
    end = p.table(48, top + 8, cols, rows, row_h=15, size=7.9)
    for i, line in enumerate(footer):
        p.text(48, end + 24 + i * 10, line, size=7, color=GREY)
    p.save()


def running(opening: float, items: list[tuple]) -> tuple[list[list[str]], float, float, float]:
    """items: (date, description, amount) with + for money in. Returns rows,
    total in, total out, closing."""
    bal = opening
    rows = []
    tin = tout = 0.0
    for date, desc, amount in items:
        bal = round(bal + amount, 2)
        if amount >= 0:
            tin += amount
            rows.append([date, desc, "", num(amount), num(bal)])
        else:
            tout += -amount
            rows.append([date, desc, num(-amount), "", num(bal)])
    return rows, round(tin, 2), round(tout, 2), bal


def make_lone_star_statement(path: Path):
    opening = 9880.12
    items = [
        ("12/01", "PAYNORTH PAYOUT  PN-2025-1201", 1850.00),
        ("12/03", "CARD 4242 ADOBE CREATIVE CLD", -59.99),
        ("12/05", "ACH LEDGERLY PAYROLL  NET WAGES", -1342.66),
        ("12/05", "ACH LEDGERLY PAYROLL  TAX IMPOUND", -306.68),
        ("12/08", "MOBILE DEPOSIT  CHECK 2291", 640.00),
        ("12/10", "CITY OF AUSTIN UTILITIES", -142.31),
        ("12/12", "ONLINE TRANSFER TO SAVINGS 8830", -2500.00),
        ("12/15", "PAYNORTH PAYOUT  PN-2025-1215", 2210.00),
        ("12/15", "IRS USATAXPYMT  ESTIMATED TAX", None),
        ("12/18", "CARD 4242 CEDAR STREET COFFEE", -14.25),
        ("12/19", "ACH LEDGERLY PAYROLL  NET WAGES", -1342.66),
        ("12/19", "ACH LEDGERLY PAYROLL  TAX IMPOUND", -306.68),
        ("12/22", "CARD 4242 FIGMA SUBSCRIPTION", -45.00),
        ("12/29", "PAYNORTH PAYOUT  PN-2025-1229", 1995.00),
        ("12/31", "MONTHLY SERVICE FEE", -15.00),
    ]
    items.insert(-1, ("12/30", "ACH HILL COUNTRY COWORKING  DESK RENT", 300.00))
    # The estimated tax payment lands the month on the ending balance the
    # demo world quotes.
    target = 8214.37
    known = sum(a for _, _, a in items if a is not None)
    items = [(d, s, a if a is not None else round(target - opening - known, 2)) for d, s, a in items]
    rows, tin, tout, closing = running(opening, items)
    assert abs(closing - target) < 0.001, closing
    statement(
        path, letter, "Lone Star Community Bank", ["Member FDIC  |  PO Box 2210, Austin, TX 78768", "lonestarcommunity.example  |  (512) 555-0100"],
        HexColor("#1D4ED8"), "Business Checking Statement",
        ["Ortiz Design Studio LLC", "1906 E Cesar Chavez St", "Austin, TX 78702"],
        [("Statement date", "December 31, 2025"), ("Statement period", "Dec 1 - Dec 31, 2025"), ("Account", "Business Checking ...6612")],
        [("Beginning balance", money(opening)), ("Deposits and credits", "+" + money(tin)), ("Withdrawals and debits", "-" + money(tout)), ("Ending balance", money(closing))],
        [("Date", 48, "left"), ("Description", 262, "left"), ("Withdrawals", 72, "right"), ("Deposits", 72, "right"), ("Balance", 62, "right")],
        rows,
        ["Questions about your account? Call (512) 555-0100 or visit any branch.",
         "Electronic transfers: tell us about an error within 60 days of the statement on which it first appeared."],
        "LS",
    )


def make_avon_statement(path: Path):
    opening = 14206.55
    items = [
        ("03/03/2025", "TILLPOINT SETTLEMENT", 2318.40),
        ("05/03/2025", "FASTER PAYMENT MILL LANE FLOUR CO", -1284.60),
        ("07/03/2025", "CARD PAYMENT HARBOURSIDE PACKAGING", -46.80),
        ("10/03/2025", "TILLPOINT SETTLEMENT", 2490.15),
        ("12/03/2025", "DIRECT DEBIT BRISTOL CITY COUNCIL RATES", -412.00),
        ("14/03/2025", "DIRECT DEBIT SEVERN ENERGY", -388.27),
        ("17/03/2025", "TILLPOINT SETTLEMENT", 2601.90),
        ("19/03/2025", "HMRC PAYE / NIC  120PB48213", -1187.40),
        ("24/03/2025", "TILLPOINT SETTLEMENT", 2455.35),
        ("28/03/2025", "BACS WAGES  MARCH", -7812.55),
        ("31/03/2025", "ACCOUNT FEE", -8.50),
    ]
    rows, tin, tout, closing = running(opening, items)
    statement(
        path, A4, "Avon Mutual Bank", ["Avon Mutual Bank plc, 18 Corn Street, Bristol BS1 1HQ", "avonmutual.example  |  0117 496 0000"],
        HexColor("#7C2D12"), "Business Current Account",
        ["Bramble & Rye Bakery Ltd", "42 North Street, Bedminster", "Bristol BS3 1HW"],
        [("Statement date", "31/03/2025"), ("Sort code", "60-14-22"), ("Account number", "41827730")],
        [("Opening balance", money(opening, "£")), ("Paid in", money(tin, "£")), ("Paid out", money(tout, "£")), ("Closing balance", money(closing, "£"))],
        [("Date", 62, "left"), ("Description", 230, "left"), ("Paid out", 70, "right"), ("Paid in", 70, "right"), ("Balance", 67, "right")],
        rows,
        ["Statement period 1 March 2025 to 31 March 2025. All amounts in GBP.",
         "Avon Mutual Bank plc is a fictional bank used in Clerkbox sample documents."],
        "AM",
    )


def make_prairie_statement(path: Path):
    opening = 18430.22
    items = [
        ("Dec 02", "E-TRANSFER GLENMORE PROPERTY MGMT", 4120.00),
        ("Dec 04", "POS BOW RIVER SUPPLY", -212.40),
        ("Dec 05", "PAYROLL DEPOSITS  NET PAY", -6814.33),
        ("Dec 09", "E-TRANSFER CEDARHILL CONDO BOARD", 1785.00),
        ("Dec 12", "WCB ALBERTA PREMIUM", -318.75),
        ("Dec 15", "CRA SOURCE DEDUCTIONS REMITTANCE", -3982.60),
        ("Dec 16", "POS BOW RIVER SUPPLY", -486.92),
        ("Dec 19", "PAYROLL DEPOSITS  NET PAY", -6814.33),
        ("Dec 22", "E-TRANSFER GLENMORE PROPERTY MGMT", 3412.50),
        ("Dec 23", "FUEL  PETRO STATION 0418", -164.08),
        ("Dec 31", "SERVICE CHARGE", -12.95),
    ]
    rows, tin, tout, closing = running(opening, items)
    statement(
        path, letter, "Prairie Credit Union", ["Prairie Credit Union Ltd, 2500 4 St SW, Calgary AB T2S 1X5", "prairiecu.example  |  403-555-0170"],
        HexColor("#15803D"), "Business Chequing Account Statement",
        ["North Pine Plumbing Inc.", "7720 Ogden Rd SE", "Calgary AB T2C 1B4"],
        [("Statement date", "December 31, 2025"), ("Statement period", "Dec 1 - Dec 31, 2025"), ("Member number", "604418")],
        [("Opening balance", money(opening)), ("Deposits", money(tin)), ("Withdrawals", money(tout)), ("Closing balance", money(closing))],
        [("Date", 48, "left"), ("Description", 262, "left"), ("Withdrawals", 72, "right"), ("Deposits", 72, "right"), ("Balance", 62, "right")],
        rows,
        ["All amounts in Canadian dollars (CAD).",
         "Deposits are guaranteed by the Credit Union Deposit Guarantee Corporation (fictional sample)."],
        "PC",
    )


def make_coral_statement(path: Path):
    opening = 22816.40
    items = [
        ("02/06/2025", "HICAPS SETTLEMENT", 3260.00),
        ("04/06/2025", "EFTPOS REEF MEDICAL SUPPLIES", -189.00),
        ("06/06/2025", "BAYSIDE HEALTH FUND CLAIMS", 1155.00),
        ("10/06/2025", "HICAPS SETTLEMENT", 2985.00),
        ("12/06/2025", "DIRECT DEBIT QLD PHYSIO RENT", -4200.00),
        ("13/06/2025", "PAY/SALARY STAFF", -9184.00),
        ("16/06/2025", "HICAPS SETTLEMENT", 3410.00),
        ("21/06/2025", "BPAY ATO ACTIVITY STATEMENT", -3712.00),
        ("23/06/2025", "HICAPS SETTLEMENT", 3075.00),
        ("27/06/2025", "PAY/SALARY STAFF", -9184.00),
        ("27/06/2025", "CLEARING HOUSE SUPER", -2112.30),
        ("30/06/2025", "ACCOUNT KEEPING FEE", -10.00),
    ]
    rows, tin, tout, closing = running(opening, items)
    statement(
        path, A4, "Coral Coast Bank", ["Coral Coast Bank Ltd ABN 11 204 330 718, 88 Eagle St, Brisbane QLD 4000", "coralcoast.example  |  13 55 00"],
        HexColor("#0E7490"), "Business Transaction Account",
        ["Saltwater Physio Pty Ltd", "14/220 Given Tce, Paddington", "Brisbane QLD 4064"],
        [("Statement date", "30/06/2025"), ("BSB", "064-218"), ("Account number", "1088 4407")],
        [("Opening balance", money(opening)), ("Credits", money(tin)), ("Debits", money(tout)), ("Closing balance", money(closing))],
        [("Date", 62, "left"), ("Transaction details", 230, "left"), ("Debit", 70, "right"), ("Credit", 70, "right"), ("Balance", 67, "right")],
        rows,
        ["Statement period 01/06/2025 to 30/06/2025. All amounts in AUD.",
         "Coral Coast Bank Ltd is a fictional bank used in Clerkbox sample documents."],
        "CC",
    )


# ---------------------------------------------------------------- receipts


def thermal_receipt(path: Path, title: str, lines: list[tuple], width_in=3.15, height=None):
    """A store till receipt on a narrow page, in a monospaced font.
    lines: ("center"|"left"|"pair"|"rule"|"big"|"gap", text[, right])."""
    w = width_in * 72
    h = height or (60 + 12 * len(lines) + 40)
    p = Page(path, (w, h), title=title)
    p.fill(0, 0, w, h, HexColor("#FFFFFF"))
    t = 34
    for item in lines:
        kind = item[0]
        if kind == "gap":
            t += 6
            continue
        if kind == "rule":
            p.line(12, t - 3, w - 12, t - 3, color=GREY, width=0.5, dash=(2, 2))
            t += 8
            continue
        if kind == "big":
            p.center(w / 2, t + 6, item[1], size=17, bold=True, font="Helvetica-Bold")
            t += 22
            continue
        if kind == "center":
            p.center(w / 2, t, item[1], size=7.6, font="Courier")
        elif kind == "left":
            p.text(12, t, item[1], size=7.6, font="Courier")
        elif kind == "pair":
            p.text(12, t, item[1], size=7.6, font="Courier-Bold" if len(item) > 3 else "Courier")
            p.right(w - 12, t, item[2], size=7.6, font="Courier-Bold" if len(item) > 3 else "Courier")
        t += 11
    p.c.setFillColor(HexColor("#9CA3AF"))
    p.c.setFont("Helvetica", 5.5)
    p.c.drawCentredString(w / 2, 10, SAMPLE_MARK)
    p.c.showPage()
    p.c.save()


def make_staples_receipt(path: Path):
    thermal_receipt(path, "Staples receipt", [
        ("big", "STAPLES"),
        ("center", "Store: Staples #0417"),
        ("center", "4301 W William Cannon Dr"),
        ("center", "Austin, TX 78749  (512) 555-0147"),
        ("rule",),
        ("left", "11/02/2025  2:32 PM   REG 03  TRN 5521"),
        ("left", "Customer receipt"),
        ("rule",),
        ("left", "COPY PAPER 8.5X11 10-RM CASE"),
        ("pair", "  1 @ 44.99", "44.99"),
        ("left", "TONER CARTRIDGE BLACK HY"),
        ("pair", "  1 @ 34.83", "34.83"),
        ("rule",),
        ("pair", "SUBTOTAL", "79.82"),
        ("pair", "SALES TAX 8.25%", "6.58"),
        ("pair", "TOTAL", "$86.40", True),
        ("gap",),
        ("pair", "VISA ************4242", "$86.40"),
        ("left", "AUTH 041187   CHIP READ"),
        ("rule",),
        ("center", "Items: 2"),
        ("center", "Thank you for shopping at Staples."),
        ("center", "Keep this receipt for returns"),
        ("center", "within 14 days."),
    ])


def make_harbourside_receipt(path: Path):
    thermal_receipt(path, "Harbourside Packaging receipt", [
        ("big", "HARBOURSIDE"),
        ("center", "PACKAGING LTD"),
        ("center", "Unit 6, Avonside Trade Park"),
        ("center", "Bristol BS2 0QA  0117 496 0321"),
        ("center", "VAT reg no. GB 742 1180 33"),
        ("rule",),
        ("left", "Receipt R-55120"),
        ("left", "Date: 07/03/2025  11:08"),
        ("rule",),
        ("pair", "Cake box 10in x 50", "18.00"),
        ("pair", "Kraft bread bag x 500", "14.50"),
        ("pair", "Greaseproof sheets x 1000", "6.50"),
        ("rule",),
        ("pair", "Net", "39.00"),
        ("pair", "VAT 20%", "7.80"),
        ("pair", "TOTAL", "£46.80", True),
        ("gap",),
        ("pair", "Card (contactless)", "£46.80"),
        ("rule",),
        ("center", "Customer copy - thank you!"),
    ])


def make_bow_river_receipt(path: Path):
    thermal_receipt(path, "Bow River Supply receipt", [
        ("big", "BOW RIVER"),
        ("center", "SUPPLY"),
        ("center", "3320 52 Ave SE, Calgary AB T2B 3R6"),
        ("center", "403-555-0193"),
        ("center", "GST reg. 72214 9031 RT0001"),
        ("rule",),
        ("left", "Receipt 88-20417"),
        ("left", "Date: Oct 9, 2025  07:42"),
        ("left", "Account: NORTH PINE PLUMBING"),
        ("rule",),
        ("pair", "PEX-A PIPE 3/4in x 100ft", "118.99"),
        ("pair", "BRASS ELBOW 3/4in x 12", "41.88"),
        ("pair", "SHUTOFF VALVE 1/2in x 4", "41.42"),
        ("rule",),
        ("pair", "SUBTOTAL", "202.29"),
        ("pair", "GST 5%", "10.11"),
        ("pair", "TOTAL", "C$212.40", True),
        ("gap",),
        ("pair", "DEBIT", "C$212.40"),
        ("rule",),
        ("center", "Thank you for your purchase"),
    ])


def make_reef_receipt(path: Path):
    p = Page(path, A4, title="Reef Medical Supplies receipt")
    accent = HexColor("#0F766E")
    letterhead(p, "Reef Medical Supplies Pty Ltd", ["ABN 63 117 402 885", "Unit 3, 41 Lavarack Ave, Eagle Farm QLD 4009", "orders@reefmedical.example  |  07 3555 0142"], accent, mark="RM", right_title="RECEIPT")
    top = 130
    p.text(48, top, "Sold to", size=8, bold=True, color=GREY)
    for i, line in enumerate(["Saltwater Physio Pty Ltd", "14/220 Given Tce, Paddington QLD 4064"]):
        p.text(48, top + 13 + i * 12, line, size=9.5, bold=i == 0)
    for i, (k, v) in enumerate([("Receipt no.", "RMS-30981"), ("Date", "12/05/2025"), ("Order", "WEB-55710")]):
        p.text(p.w - 220, top + i * 13, k, size=8.5, color=GREY)
        p.right(p.w - 48, top + i * 13, v, size=8.5, bold=True)
    rows = [
        ["Rigid sports tape 38mm (box of 32)", "1", "64.00", "64.00"],
        ["Resistance band roll, medium, 22m", "1", "72.00", "72.00"],
        ["Massage lotion 1L", "2", "26.50", "53.00"],
    ]
    end = p.table(48, 196, [("Item", 290, "left"), ("Qty", 50, "right"), ("Unit price", 80, "right"), ("Amount", 79, "right")], rows, row_h=18)
    for i, (k, v, b) in enumerate([("Total (incl. GST)", "A$189.00", True), ("GST included", "A$17.18", False), ("Amount paid", "A$189.00", False)]):
        p.text(p.w - 260, end + 22 + i * 15, k, size=9, bold=b)
        p.right(p.w - 48, end + 22 + i * 15, v, size=9, bold=b)
    p.text(48, end + 90, "Paid by EFTPOS (Visa ...7731) on 12/05/2025. Thank you for your purchase.", size=8.5)
    p.text(48, end + 104, "Returns accepted within 30 days with this receipt.", size=8, color=GREY)
    p.text(48, end + 118, "Issued by: Reef Medical Supplies Pty Ltd", size=8, color=GREY)
    p.save()


# ---------------------------------------------------------------- invoices


def invoice(path: Path, size, title: str, issuer: str, issuer_lines: list[str], accent, mark: str, heading: str,
            meta: list[tuple[str, str]], bill_to: list[str], cols, rows, totals: list[tuple[str, str, bool]],
            notes: list[str], stamp: str | None = None, from_label: bool = True):
    p = Page(path, size, title=title)
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, issuer, issuer_lines, accent, mark=mark, right_title=heading)
    top = 132
    if from_label:
        p.text(48, top - 2, f"From: {issuer}", size=8.5, color=GREY)
        top += 14
    p.text(48, top, "Bill to:", size=8, bold=True, color=GREY)
    for i, line in enumerate(bill_to):
        p.text(48, top + 13 + i * 12, line, size=9.5, bold=i == 0)
    for i, (k, v) in enumerate(meta):
        p.text(p.w - 230, top + i * 13, k, size=8.5, color=GREY)
        p.right(p.w - 48, top + i * 13, v, size=8.5, bold=True)
    top = top + 30 + 13 * max(len(bill_to), len(meta))
    end = p.table(48, top, cols, rows, row_h=18)
    for i, (k, v, bold) in enumerate(totals):
        if bold:
            p.fill(p.w - 270, end + 10 + i * 16, 222, 17, HexColor("#F3F4F6"))
        p.text(p.w - 262, end + 22 + i * 16, k, size=9.2, bold=bold)
        p.right(p.w - 56, end + 22 + i * 16, v, size=9.2, bold=bold)
    t = end + 40 + 16 * len(totals)
    if stamp:
        p.c.saveState()
        p.c.translate(p.w - 190, p.y(t + 34))
        p.c.rotate(14)
        p.c.setStrokeColor(HexColor("#15803D"))
        p.c.setFillColor(HexColor("#15803D"))
        p.c.setLineWidth(2.2)
        p.c.roundRect(-8, -10, 96, 38, 6, stroke=1, fill=0)
        p.c.setFont("Helvetica-Bold", 24)
        p.c.drawString(4, 0, stamp)
        p.c.restoreState()
    for i, line in enumerate(notes):
        p.text(48, t + i * 12, line, size=8.2, color=INK if i == 0 else GREY, bold=i == 0)
    p.save()


def make_harbor_invoice(path: Path):
    invoice(
        path, letter, "Invoice 1044 - Harbor Dental Group", "Ortiz Design Studio LLC",
        ["1906 E Cesar Chavez St, Austin, TX 78702", "hello@ortizdesign.example  |  EIN XX-XXX6620"],
        HexColor("#C2410C"), "OD", "INVOICE",
        [("Invoice no.", "1044"), ("Invoice date", "November 18, 2025"), ("Due date", "December 18, 2025"), ("Terms", "Net 30")],
        ["Harbor Dental Group", "Attn: Dr. Elena Ruiz", "3200 Bee Caves Rd, Suite 140", "Austin, TX 78746"],
        [("Description", 300, "left"), ("Qty", 50, "right"), ("Rate", 75, "right"), ("Amount", 91, "right")],
        [
            ["Brand refresh - discovery and strategy workshop", "1", "1,200.00", "1,200.00"],
            ["Logo and identity system (3 rounds)", "1", "2,400.00", "2,400.00"],
            ["Brand guidelines, 24 pages", "1", "1,200.00", "1,200.00"],
        ],
        [("Subtotal", money(4800), False), ("Sales tax (design services, not taxable)", money(0), False), ("Amount due", money(4800), True)],
        ["Please pay by December 18, 2025.", "ACH: Lone Star Community Bank, routing 111900000 (sample), account ...6612.",
         "Checks payable to Ortiz Design Studio LLC. Questions: hello@ortizdesign.example"],
        from_label=False,
    )


def make_adobe_invoice(path: Path):
    invoice(
        path, letter, "Adobe invoice - November 2025", "Adobe Inc.",
        ["345 Park Avenue, San Jose, CA 95110", "Customer account: ORTIZ-DS-55120"],
        HexColor("#B91C1C"), "A", "Invoice",
        [("Invoice number", "INV-US-25-118834"), ("Invoice date", "Nov 6, 2025"), ("Order number", "AD-5513702")],
        ["Ortiz Design Studio LLC", "1906 E Cesar Chavez St", "Austin, TX 78702"],
        [("Product", 300, "left"), ("Qty", 50, "right"), ("Price", 75, "right"), ("Amount", 91, "right")],
        [["Creative Cloud All Apps - monthly plan", "1", "55.42", "55.42"],
         ["Service period Nov 6, 2025 - Dec 5, 2025", "", "", ""]],
        [("Subtotal", money(55.42), False), ("Sales tax (8.25%)", money(4.57), False), ("Total", money(59.99), True), ("Amount paid", money(59.99), False)],
        ["Paid by Visa ending 4242 on Nov 6, 2025.", "This invoice was charged to the card on file. No action is needed.",
         "Billed by: Adobe Inc."],
        stamp="PAID", from_label=False,
    )


def make_mill_lane_invoice(path: Path):
    invoice(
        path, A4, "Mill Lane Flour Co. VAT invoice MLF-20871", "Mill Lane Flour Co.",
        ["The Old Mill, Mill Lane, Frampton Cotterell, Bristol BS36 2AA", "accounts@millaneflour.example  |  VAT reg no. GB 318 4471 26"],
        HexColor("#A16207"), "ML", "VAT INVOICE",
        [("Invoice no.", "MLF-20871"), ("Invoice date", "05/03/2025"), ("Due date", "04/04/2025"), ("Account", "BRAM01")],
        ["Bramble & Rye Bakery Ltd", "42 North Street, Bedminster", "Bristol BS3 1HW"],
        [("Description", 230, "left"), ("Qty", 40, "right"), ("Unit", 60, "right"), ("VAT", 40, "right"), ("Net", 129, "right")],
        [
            ["Strong white bread flour, 16kg", "20", "18.40", "0%", "368.00"],
            ["Stoneground wholemeal flour, 16kg", "15", "19.20", "0%", "288.00"],
            ["Dark rye flour, 16kg", "12", "24.75", "0%", "297.00"],
            ["Organic spelt flour, 16kg", "10", "27.16", "0%", "271.60"],
            ["Delivery, Bristol zone 2", "1", "50.00", "20%", "50.00"],
        ],
        [("Net total", money(1274.60, "£"), False), ("VAT at 20%", money(10.00, "£"), False), ("Amount due", "1,284.60 GBP", True)],
        ["Payment terms: 30 days from invoice date.", "Bank transfer to Mill Lane Flour Co., sort code 40-22-18, account 71182930.",
         "Flour is zero-rated for VAT. Delivery is standard-rated."],
    )


def make_glenmore_invoice(path: Path):
    invoice(
        path, letter, "North Pine Plumbing invoice NP-2291", "North Pine Plumbing Inc.",
        ["7720 Ogden Rd SE, Calgary AB T2C 1B4", "billing@northpine.example  |  403-555-0128"],
        HexColor("#166534"), "NP", "INVOICE",
        [("Invoice #", "NP-2291"), ("Date", "November 20, 2025"), ("Due", "December 20, 2025"), ("Job", "4B burst pipe")],
        ["Glenmore Property Management", "1410 Glenmore Trail SW", "Calgary AB T2V 4Y8"],
        [("Description", 300, "left"), ("Qty", 50, "right"), ("Rate", 75, "right"), ("Amount", 91, "right")],
        [
            ["Emergency call-out, after hours (unit 4B)", "1", "285.00", "285.00"],
            ["Labour - licensed plumber, hours", "14", "135.00", "1,890.00"],
            ["Copper and PEX pipe, fittings, valves", "1", "1,075.00", "1,075.00"],
        ],
        [("Subtotal", money(3250), False), ("GST 5%", money(162.50), False), ("Amount due", "CA$3,412.50", True)],
        ["Payment due within 30 days.", "Interac e-Transfer to billing@northpine.example or cheque to North Pine Plumbing Inc.",
         "GST/HST registration no. 81234 5678 RT0001. All amounts in CAD."],
    )


def make_bayside_invoice(path: Path):
    invoice(
        path, A4, "Saltwater Physio invoice SP-0412", "Saltwater Physio Pty Ltd",
        ["ABN 51 824 113 902  |  14/220 Given Tce, Paddington QLD 4064", "accounts@saltwaterphysio.example  |  07 3555 0177"],
        HexColor("#0369A1"), "SP", "INVOICE",
        [("Invoice no.", "SP-0412"), ("Date", "03/06/2025"), ("Due date", "17/06/2025"), ("Provider no.", "4412871B")],
        ["Bayside Health Fund - Claims", "PO Box 1180, Fortitude Valley QLD 4006", "Patient: J. Ng, member no. 30118842"],
        [("Service", 230, "left"), ("Item", 50, "right"), ("Date", 80, "right"), ("Fee", 139, "right")],
        [
            ["Physiotherapy initial consultation", "500", "12/05/2025", "A$110.00"],
            ["Physiotherapy standard consultation", "505", "19/05/2025", "A$92.00"],
            ["Physiotherapy standard consultation", "505", "26/05/2025", "A$92.00"],
            ["Physiotherapy standard consultation", "505", "02/06/2025", "A$91.00"],
        ],
        [("Subtotal", "A$385.00", False), ("GST (health services are GST-free)", "A$0.00", False), ("Amount due", "A$385.00", True)],
        ["Please pay within 14 days.", "EFT to Coral Coast Bank, BSB 064-218, account 1088 4407, reference SP-0412."],
    )


# ---------------------------------------------------------------- payroll


def make_ledgerly_register(path: Path):
    p = Page(path, landscape(letter), title="Payroll register Q4 2025 - Ortiz Design Studio LLC")
    accent = HexColor("#4338CA")
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, "Ledgerly Payroll", ["Payroll register  |  Run by Ledgerly Payroll for Ortiz Design Studio LLC"], accent, mark="L")
    p.right(p.w - 48, 54, "Payroll Register", size=16, bold=True)
    for i, line in enumerate(["Company: Ortiz Design Studio LLC (EIN XX-XXX6620)", "Pay period: 10/01/2025 - 12/31/2025  |  Semi-monthly",
                              "Run date: 12/31/2025"]):
        p.right(p.w - 48, 70 + i * 11, line, size=8.2)
    gross, fed, ss, med = 1560.00, 98.00, 96.72, 22.62
    net = round(gross - fed - ss - med, 2)
    dates = ["10/15/2025", "10/31/2025", "11/14/2025", "11/28/2025", "12/15/2025", "12/31/2025"]
    rows = [[d, "Sam Lee", "60.00", num(gross), num(fed), num(ss), num(med), num(net)] for d in dates]
    n = len(dates)
    rows.append(["Totals", "1 employee", f"{60 * n:.2f}", money(gross * n), money(fed * n), money(round(ss * n, 2)), money(round(med * n, 2)), money(round(net * n, 2))])
    cols = [("Pay date", 80, "left"), ("Employee", 120, "left"), ("Hours", 60, "right"), ("Gross pay", 90, "right"),
            ("Federal W/H", 85, "right"), ("Social Security", 90, "right"), ("Medicare", 80, "right"), ("Net pay", 91, "right")]
    p.text(48, 130, "Employee earnings and withholding", size=10, bold=True)
    end = p.table(48, 138, cols, rows, row_h=18, bold_last=True)
    p.text(48, end + 28, "Employer taxes", size=10, bold=True)
    er = [["Social Security (employer)", money(round(ss * n, 2))], ["Medicare (employer)", money(round(med * n, 2))],
          ["FUTA (0.6%, wage base met in Q1)", money(0)], ["Texas SUTA (2.7%, wage base met in Q2)", money(0)]]
    p.table(48, end + 36, [("Tax", 300, "left"), ("Amount", 120, "right")], er, row_h=16)
    p.text(48, p.h - 40, "Ledgerly Payroll is a fictional payroll service used in Clerkbox sample documents.", size=7, color=GREY)
    p.save()


def make_bramble_payroll(path: Path):
    p = Page(path, A4, title="Bramble & Rye payroll summary March 2025")
    accent = HexColor("#7C2D12")
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, "Bramble & Rye Bakery Ltd", ["42 North Street, Bedminster, Bristol BS3 1HW", "Employer PAYE reference 120/BR48213"], accent, mark="BR")
    p.right(p.w - 48, 54, "Payroll summary", size=14, bold=True)
    for i, line in enumerate(["Tax month 12 (March 2025)", "Pay date: 28/03/2025", "Tax year 2024-25"]):
        p.right(p.w - 48, 70 + i * 11, line, size=8.2)
    staff = [("Eleanor Hughes (director)", 1047.50, 0.00, 0.00, 0.00),
             ("Tom Avery", 2210.00, 180.60, 65.60, 66.30),
             ("Jess Moreno", 1860.00, 110.60, 37.60, 55.80),
             ("Kai Lin (Saturday)", 642.00, 0.00, 0.00, 0.00),
             ("Ruth Okoye", 2480.00, 234.60, 87.20, 74.40)]
    rows = []
    totals = [0.0] * 5
    for name, gross, tax, nic, pension in staff:
        net = round(gross - tax - nic - pension, 2)
        rows.append([name, num(gross), num(tax), num(nic), num(pension), num(net)])
        for i, v in enumerate([gross, tax, nic, pension, net]):
            totals[i] += v
    rows.append(["Total", *[money(round(v, 2), "£") for v in totals]])
    cols = [("Employee", 150, "left"), ("Gross pay", 70, "right"), ("Income tax", 70, "right"), ("Employee NIC", 72, "right"),
            ("Pension", 62, "right"), ("Net pay", 75, "right")]
    p.text(48, 130, "Employees", size=10, bold=True)
    end = p.table(48, 138, cols, rows, row_h=18, bold_last=True)
    employer_nic, employer_pension = 312.40, 147.30
    p.text(48, end + 28, "Employer costs and HMRC", size=10, bold=True)
    hmrc = round(totals[1] + totals[2] + employer_nic, 2)
    er = [["Employer NIC (15%, after Employment Allowance)", money(employer_nic, "£")],
          ["Employer pension contributions", money(employer_pension, "£")],
          ["Payable to HMRC for tax month 12 (by 22/04/2025)", money(hmrc, "£")]]
    p.table(48, end + 36, [("Item", 330, "left"), ("Amount", 169, "right")], er, row_h=16)
    p.save()


# ---------------------------------------------------------------- income


def make_paynorth_summary(path: Path):
    p = Page(path, letter, title="PayNorth payouts summary 2025")
    accent = HexColor("#0F766E")
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, "PayNorth", ["Payments for small businesses  |  paynorth.example"], accent, mark="PN")
    p.right(p.w - 48, 54, "Payouts summary 2025", size=15, bold=True)
    for i, line in enumerate(["Account: Ortiz Design Studio LLC", "Period: January 1, 2025 - December 31, 2025", "Report date: December 31, 2025"]):
        p.right(p.w - 48, 70 + i * 11, line, size=8.2)
    nets = [2810.00, 3120.00, 3460.00, 2980.00, 3740.00, 3310.00, 3020.00, 3590.00, 4210.00, 3880.00, 4170.00]
    nets.append(round(41920.00 - sum(nets), 2))
    months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"]
    rows = []
    tg = tf = tn = 0.0
    for i, (m, n) in enumerate(zip(months, nets)):
        gross = round(n / (1 - 0.029) + 0.30 * (4 + i % 3), 2)
        fees = round(gross - n, 2)
        rows.append([f"{m} 2025", str(4 + i % 3), num(gross), num(fees), num(n)])
        tg += gross
        tf += fees
        tn += n
    rows.append(["Totals", "", money(round(tg, 2)), money(round(tf, 2)), money(round(tn, 2))])
    p.fill(48, 120, 230, 40, HexColor("#F0FDFA"))
    p.text(58, 136, "Total payouts", size=9, color=GREY)
    p.text(58, 152, money(round(tn, 2)), size=14, bold=True)
    p.text(48, 186, "Payouts by month", size=10, bold=True)
    cols = [("Month", 150, "left"), ("Payouts", 70, "right"), ("Gross volume", 110, "right"), ("Fees", 90, "right"), ("Net payouts", 96, "right")]
    end = p.table(48, 194, cols, rows, row_h=18, bold_last=True)
    p.text(48, end + 26, "Net payouts were sent to Lone Star Community Bank, business checking ...6612.", size=8.2)
    p.text(48, end + 38, "Gross volume is what customers paid by card before PayNorth fees. Refunds: none in 2025.", size=8.2, color=GREY)
    p.text(48, end + 50, "PayNorth is a fictional payment processor used in Clerkbox sample documents.", size=7, color=GREY)
    p.save()


def make_retainer(path: Path):
    p = Page(path, letter, title="Retainer deposit - Harbor Dental Group")
    accent = HexColor("#C2410C")
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, "Ortiz Design Studio LLC", ["1906 E Cesar Chavez St, Austin, TX 78702", "hello@ortizdesign.example"], accent, mark="OD")
    p.right(p.w - 48, 60, "Payment received", size=18, bold=True, color=accent)
    p.text(48, 140, "Retainer deposit", size=13, bold=True)
    p.text(48, 156, "Thank you. We have received your retainer for the Harbor Dental Group brand refresh.", size=9.5)
    p.rect(48, 176, p.w - 96, 132, stroke=LIGHT)
    fields = [("Received from", "Harbor Dental Group"), ("Project", "Brand refresh (50% retainer)"),
              ("Date received", "October 2, 2025"), ("Method", "ACH transfer, ref. HDG-1002"),
              ("Deposited to", "Lone Star Community Bank ...6612"), ("Amount received", money(2400))]
    for i, (k, v) in enumerate(fields):
        p.text(64, 196 + i * 19, k, size=9, color=GREY)
        p.text(220, 196 + i * 19, v, size=10, bold=k == "Amount received")
    p.text(48, 332, "The retainer will be credited against the final bill for the project.", size=9)
    p.text(48, 346, "Deposit received with thanks - Maya Ortiz", size=9, color=GREY)
    p.save()


def make_engagement_letter(path: Path):
    """What the firm hands back: shared with the client as 'Ready for you'."""
    p = Page(path, letter, title="Engagement letter 2025 - Fernhill Tax & Bookkeeping")
    accent = HexColor("#0F766E")
    p.fill(0, 0, p.w, 6, accent)
    letterhead(p, "Fernhill Tax & Bookkeeping", ["Dana Whitfield, Priya Natarajan, Tom Okafor", "hello@fernhill-tax.example"], accent, mark="FT")
    p.right(p.w - 48, 60, "Engagement letter", size=18, bold=True, color=accent)
    p.text(48, 140, "Ortiz Design Studio LLC - tax year 2025", size=13, bold=True)
    p.text(48, 156, "Prepared for Maya Ortiz, 1906 E Cesar Chavez St, Austin, TX 78702", size=9.5, color=GREY)
    body = [
        "Dear Maya,",
        "",
        "Thank you for choosing Fernhill Tax & Bookkeeping. This letter sets out what we will do for the",
        "2025 tax year and what we need from you.",
        "",
        "We will: organize the documents you send into your client vault; prepare your 2025 federal",
        "return with Schedule C for Ortiz Design Studio LLC; and review your Q4 payroll filings.",
        "",
        "You will: send every tax form you receive, including any 1099-INT from your bank, and a copy",
        "of a photo ID. Your checklist in the shared vault shows what is still missing.",
        "",
        "Our fee for this engagement is $1,450.00, due when the return is ready to file.",
        "",
        "Please sign and return a copy, or reply to confirm.",
        "",
        "Dana Whitfield, Fernhill Tax & Bookkeeping        Date: January 12, 2026",
    ]
    for i, line in enumerate(body):
        p.text(48, 190 + i * 15, line, size=10)
    p.save()


# ---------------------------------------------------------------- UK/CA/AU forms


def make_p60(path: Path):
    p = Page(path, A4, title="P60 End of Year Certificate 2024-25")
    x0, width = 40, p.w - 80
    p.text(x0, 50, "P60", size=30, bold=True)
    p.text(x0 + 70, 38, "End of Year Certificate", size=14, bold=True)
    p.text(x0 + 70, 53, "Tax year to 5 April 2025", size=10)
    p.right(x0 + width, 38, "HM Revenue & Customs", size=10, bold=True)
    p.right(x0 + width, 52, "To the employee:", size=8)
    p.right(x0 + width, 62, "Please keep this certificate in a safe place.", size=7.5)
    top = 80
    p.box(x0, top, width * 0.45, 30, "Employee's details - Surname", "HUGHES")
    p.box(x0 + width * 0.45, top, width * 0.55, 30, "Forenames or initials", "ELEANOR M")
    p.box(x0, top + 30, width * 0.45, 30, "National Insurance number", "QQ 12 34 56 C")
    p.box(x0 + width * 0.45, top + 30, width * 0.55, 30, "Works/payroll number", "001")
    top += 76
    p.text(x0, top, "Pay and Income Tax details", size=10, bold=True)
    cols = [("", 230, "left"), ("Pay", 140, "right"), ("Tax deducted", 145, "right")]
    rows = [["In previous employment(s)", "", ""], ["In this employment", money(12570, "£"), money(0, "£")],
            ["Total for year", money(12570, "£"), money(0, "£")]]
    end = p.table(x0, top + 6, cols, rows, row_h=18, bold_last=True, zebra=False)
    p.rect(x0, top + 6, width, end - top - 6)
    p.box(x0, end + 8, 200, 30, "Final tax code", "1257L")
    p.box(x0 + 200, end + 8, width - 200, 30, "Student Loan deductions in this employment (whole £s only)", "")
    top = end + 62
    p.text(x0, top, "National Insurance contributions in this employment", size=10, bold=True)
    cols = [("NIC letter", 60, "left"), ("Earnings at the LEL", 105, "right"), ("Above LEL up to PT", 110, "right"),
            ("Above PT up to UEL", 110, "right"), ("Employee's NIC above PT", 130, "right")]
    end = p.table(x0, top + 6, cols, [["A", money(6396, "£"), money(6174, "£"), money(0, "£"), money(0, "£")]], row_h=18, size=7.6, zebra=False)
    p.rect(x0, top + 6, width, end - top - 6)
    top = end + 24
    p.text(x0, top, "Statutory payments included in the pay 'In this employment' figure above", size=9, bold=True)
    for i, label in enumerate(["Statutory Maternity Pay", "Statutory Paternity Pay", "Statutory Adoption Pay", "Statutory Shared Parental Pay"]):
        p.box(x0 + i * (width / 4), top + 6, width / 4, 30, label, money(0, "£"), value_size=9)
    top += 56
    p.text(x0, top, "Employer name and address", size=8.5, bold=True)
    for i, line in enumerate(["Bramble & Rye Bakery Ltd", "42 North Street, Bedminster", "Bristol BS3 1HW"]):
        p.text(x0, top + 14 + i * 12, line, size=10, font="Courier-Bold" if i == 0 else "Courier")
    p.box(x0 + width / 2, top - 8, width / 2, 30, "Employer PAYE reference", "120/BR48213")
    top += 66
    p.rect(x0, top, width, 66, stroke=LIGHT)
    cert = [
        "Certificate by Employer/Paying Office:",
        "This form shows your total pay for Income Tax purposes in this employment for the year.",
        "Any overtime, bonus, commission etc, Statutory Sick Pay, Statutory Maternity Pay, Statutory Paternity Pay,",
        "Statutory Adoption Pay or Statutory Shared Parental Pay is included.",
    ]
    for i, line in enumerate(cert):
        p.text(x0 + 8, top + 14 + i * 12, line, size=7.8, bold=i == 0)
    p.text(x0, p.h - 40, "P60(Substitute)(2025)  |  Produced by the employer's payroll software", size=7, color=GREY)
    p.save()


def make_t4(path: Path):
    p = Page(path, letter, title="T4 Statement of Remuneration Paid 2025")
    x0, width = 36, p.w - 72
    p.fill(x0, 40, width, 34, HexColor("#F3F4F6"))
    p.text(x0 + 8, 56, "Canada Revenue Agency", size=9, bold=True)
    p.center(x0 + width / 2, 56, "T4", size=18, bold=True)
    p.center(x0 + width / 2, 68, "Statement of Remuneration Paid", size=9, bold=True)
    p.box(x0 + width - 90, 40, 90, 34, "Year", "2025", value_size=12)
    top = 82
    p.box(x0, top, width * 0.55, 66, "Employer's name", lines=["North Pine Plumbing Inc.", "7720 Ogden Rd SE", "Calgary AB T2C 1B4"])
    grid = [("14  Employment income", money(58240.00)), ("22  Income tax deducted", money(8930.40))]
    gx = x0 + width * 0.55
    gw = width * 0.45 / 2
    for i, (label, value) in enumerate(grid):
        p.box(gx + i * gw, top, gw, 33, label, value, align="right", label_size=5.9)
    p.box(gx, top + 33, gw, 33, "10  Province of employment", "AB", label_size=5.9)
    p.box(gx + gw, top + 33, gw, 33, "29  Employment code", "", label_size=5.9)
    top += 66
    p.box(x0, top, width * 0.3, 30, "54  Employer's account number", "81234 5678 RP0001", value_size=9)
    p.box(x0 + width * 0.3, top, width * 0.25, 30, "12  Social insurance number", "XXX XXX 482", value_size=9)
    boxes = [
        ("16  Employee's CPP contributions", money(3257.03)), ("24  EI insurable earnings", money(58240.00)),
        ("18  Employee's EI premiums", money(955.14)), ("26  CPP/QPP pensionable earnings", money(58240.00)),
        ("44  Union dues", ""), ("46  Charitable donations", ""),
        ("20  RPP contributions", ""), ("52  Pension adjustment", ""),
        ("45  Employer-offered dental benefits", "1"), ("50  RPP or DPSP registration number", ""),
    ]
    by = top + 30
    for i, (label, value) in enumerate(boxes):
        col = i % 2
        row = i // 2
        p.box(x0 + width * 0.55 + col * gw, top + row * 33, gw, 33, label, value, align="right", label_size=5.6)
    p.box(x0, by, width * 0.55, 135, "Employee's name and address", lines=["REID, JORDAN T", "1206 Radcliffe Cres SE", "Calgary AB T2A 5V1"])
    top += 5 * 33 + 10
    p.text(x0, top + 12, "Other information (see over)", size=7.5, bold=True)
    for i in range(3):
        p.box(x0 + i * (width / 3), top + 18, width / 6, 30, "Box - Case", "", label_size=5.6)
        p.box(x0 + i * (width / 3) + width / 6, top + 18, width / 6, 30, "Amount - Montant", "", label_size=5.6)
    p.text(x0, top + 70, "T4 (25)  |  Keep this slip for your records. Report these amounts on your income tax and benefit return.", size=7.2, color=GREY)
    p.save()


def make_payg(path: Path):
    p = Page(path, A4, title="PAYG payment summary 2024-25 - Lena Marsh")
    x0, width = 40, p.w - 80
    p.fill(x0, 36, width, 46, HexColor("#F3F4F6"))
    p.text(x0 + 10, 54, "Australian Taxation Office", size=8.5, bold=True)
    p.text(x0 + 10, 72, "PAYG payment summary - individual non-business", size=13, bold=True)
    p.right(x0 + width - 10, 54, "Payment summary for year ending", size=8)
    p.right(x0 + width - 10, 72, "30 June 2025", size=13, bold=True)
    top = 92
    p.box(x0, top, width * 0.6, 70, "Payee details", lines=["Lena Marsh", "31 Arthur Tce", "Red Hill QLD 4059"])
    p.box(x0 + width * 0.6, top, width * 0.4, 35, "Payee's tax file number", "XXX XXX 318")
    p.box(x0 + width * 0.6, top + 35, width * 0.4, 35, "Period of payment", "01/07/2024 to 30/06/2025", value_size=9)
    top += 82
    p.box(x0, top, width, 34, "TOTAL TAX WITHHELD", money(18912.00), align="right", value_size=12)
    top += 44
    rows = [("Gross payments", money(86400.00)), ("CDEP salary or wage", ""), ("Reportable fringe benefits amount", money(0)),
            ("Reportable employer superannuation contributions", money(0)), ("Allowances", money(0))]
    for i, (label, value) in enumerate(rows):
        p.box(x0, top + i * 30, width, 30, label, value, align="right")
    top += len(rows) * 30 + 12
    p.text(x0, top, "Lump sum payments", size=8, bold=True)
    for i, label in enumerate(["A", "B", "D", "E", "W"]):
        p.box(x0 + i * (width / 5), top + 6, width / 5, 30, label, money(0), align="right", value_size=9)
    top += 52
    p.text(x0, top, "Payer details", size=9, bold=True)
    p.box(x0, top + 6, width * 0.6, 30, "Payer's ABN or withholding payer number", "51 824 113 902")
    p.box(x0 + width * 0.6, top + 6, width * 0.4, 30, "Branch number", "001")
    p.box(x0, top + 36, width, 30, "Payer's name", "Saltwater Physio Pty Ltd")
    p.box(x0, top + 66, width * 0.6, 34, "Signature of authorised person", "")
    p.box(x0 + width * 0.6, top + 66, width * 0.4, 34, "Date", "14/07/2025", value_size=9)
    p.text(x0, top + 120, "This information is also shown on your income statement in ATO online services.", size=7.8, color=GREY)
    p.text(x0, top + 132, "NAT 0046-06.2025 (sample layout)", size=7, color=GREY)
    p.save()


# ---------------------------------------------------------------- phone photo


def font(name: str, size: int):
    for candidate in [FONT_DIR / "dejavu" / name, FONT_DIR / "liberation" / name]:
        if candidate.exists():
            return ImageFont.truetype(str(candidate), size)
    return ImageFont.load_default()


COFFEE_LINES = [
    ("big", "CEDAR STREET"),
    ("big", "COFFEE"),
    ("c", "812 Cedar St, Austin TX 78702"),
    ("c", "(512) 555-0136"),
    ("rule", ""),
    ("l", "Receipt  Order #2291"),
    ("l", "12/18/2025   9:41 AM   Table 6"),
    ("rule", ""),
    ("p", "Latte 12oz", "4.95"),
    ("p", "Cortado", "4.45"),
    ("p", "Kouign-amann", "3.76"),
    ("rule", ""),
    ("p", "Subtotal", "13.16"),
    ("p", "Tax 8.25%", "1.09"),
    ("total", "TOTAL", "$14.25"),
    ("p", "VISA ****4242", "14.25"),
    ("rule", ""),
    ("c", "Thank you! Come again"),
]

COFFEE_TEXT = """CEDAR STREET COFFEE
812 Cedar St, Austin TX 78702
Receipt  Order #2291
12/18/2025 9:41 AM
Latte 12oz 4.95
Cortado 4.45
Kouign-amann 3.76
Subtotal 13.16
Tax 8.25% 1.09
TOTAL $14.25
VISA ****4242 14.25
Thank you! Come again
"""


def receipt_paper(rng: random.Random) -> Image.Image:
    w, h = 560, 900
    paper = Image.new("RGB", (w, h), (246, 243, 234))
    d = ImageDraw.Draw(paper)
    mono = font("DejaVuSansMono.ttf", 25)
    mono_b = font("DejaVuSansMono-Bold.ttf", 27)
    big = font("DejaVuSans-Bold.ttf", 46)
    y = 60
    ink = (52, 50, 56)
    for item in COFFEE_LINES:
        kind = item[0]
        if kind == "big":
            tw = d.textlength(item[1], font=big)
            d.text(((w - tw) / 2, y), item[1], fill=ink, font=big)
            y += 56
        elif kind == "c":
            tw = d.textlength(item[1], font=mono)
            d.text(((w - tw) / 2, y), item[1], fill=ink, font=mono)
            y += 36
        elif kind == "l":
            d.text((38, y), item[1], fill=ink, font=mono)
            y += 36
        elif kind == "rule":
            for x in range(38, w - 38, 14):
                d.line((x, y + 14, x + 7, y + 14), fill=(120, 118, 120), width=2)
            y += 32
        elif kind == "p":
            d.text((38, y), item[1], fill=ink, font=mono)
            tw = d.textlength(item[2], font=mono)
            d.text((w - 38 - tw, y), item[2], fill=ink, font=mono)
            y += 36
        elif kind == "total":
            # Thermal print fades: the total is the faintest line on the slip.
            faint = (168, 163, 158)
            d.text((38, y + 6), item[1], fill=faint, font=mono_b)
            tw = d.textlength(item[2], font=mono_b)
            d.text((w - 38 - tw, y + 6), item[2], fill=faint, font=mono_b)
            y += 48
    # Torn bottom edge.
    mask = Image.new("L", (w, h), 255)
    md = ImageDraw.Draw(mask)
    pts = [(0, h)]
    for x in range(0, w + 1, 16):
        pts.append((x, h - 24 + rng.randint(-10, 10)))
    pts.append((w, h))
    md.polygon(pts, fill=0)
    paper.putalpha(mask)
    # Crumples: soft light and dark diagonal bands.
    shade = Image.new("L", (w, h), 128)
    sd = ImageDraw.Draw(shade)
    for _ in range(14):
        x1, y1 = rng.randint(-100, w), rng.randint(0, h)
        x2, y2 = x1 + rng.randint(200, 700), y1 + rng.randint(-260, 260)
        tone = rng.choice([84, 92, 160, 172, 180])
        sd.line((x1, y1, x2, y2), fill=tone, width=rng.randint(10, 34))
    for _ in range(5):
        yy = rng.randint(100, h - 100)
        sd.line((0, yy, w, yy + rng.randint(-30, 30)), fill=rng.choice([90, 170]), width=3)
    shade = shade.filter(ImageFilter.GaussianBlur(9))
    rgb = paper.convert("RGB")
    dark = Image.new("RGB", (w, h), (150, 144, 130))
    light = Image.new("RGB", (w, h), (255, 255, 250))
    lo = shade.point(lambda v: max(0, 128 - v) * 3)
    hi = shade.point(lambda v: max(0, v - 128) * 3)
    rgb = Image.composite(dark, rgb, lo)
    rgb = Image.composite(light, rgb, hi)
    rgb.putalpha(paper.getchannel("A"))
    return rgb


def wood_table(w: int, h: int, rng: random.Random) -> Image.Image:
    img = Image.new("RGB", (w, h))
    px = img.load()
    phases = [rng.random() * 6.28 for _ in range(4)]
    for y in range(h):
        for x in range(w):
            g = math.sin((x * 0.018) + 3.0 * math.sin(y * 0.0045 + phases[0]) + phases[1])
            g2 = math.sin(x * 0.11 + 1.5 * math.sin(y * 0.01 + phases[2]))
            v = 0.55 + 0.25 * g + 0.08 * g2
            r = int(118 + 60 * v)
            gg = int(80 + 42 * v)
            b = int(48 + 24 * v)
            px[x, y] = (r, gg, b)
    # Plank seams.
    d = ImageDraw.Draw(img)
    for x in (int(w * 0.31), int(w * 0.74)):
        d.line((x, 0, x + 6, h), fill=(70, 44, 26), width=4)
    return img.filter(ImageFilter.GaussianBlur(1.2))


def perspective_coeffs(src, dst):
    """Coefficients for Image.transform(PERSPECTIVE) mapping dst -> src."""
    matrix = []
    for (x, y), (u, v) in zip(dst, src):
        matrix.append([x, y, 1, 0, 0, 0, -u * x, -u * y])
        matrix.append([0, 0, 0, x, y, 1, -v * x, -v * y])
    b = [c for pt in src for c in pt]
    # Solve 8x8 by Gaussian elimination.
    a = [row[:] + [b[i]] for i, row in enumerate(matrix)]
    n = 8
    for i in range(n):
        piv = max(range(i, n), key=lambda r: abs(a[r][i]))
        a[i], a[piv] = a[piv], a[i]
        for r in range(n):
            if r != i:
                f = a[r][i] / a[i][i]
                for c in range(i, n + 1):
                    a[r][c] -= f * a[i][c]
    return [a[i][n] / a[i][i] for i in range(n)]


def make_phone_photo(path: Path):
    rng = random.Random(4471)
    W, H = 1200, 1600
    bg = wood_table(W, H, rng)
    paper = receipt_paper(rng)
    pw, ph = paper.size
    # Place the slip with a little perspective and rotation.
    dst = [(318, 300), (898, 318), (918, 1262), (296, 1244)]
    src = [(0, 0), (pw, 0), (pw, ph), (0, ph)]
    coeffs = perspective_coeffs(src, dst)
    warped = paper.transform((W, H), Image.Transform.PERSPECTIVE, coeffs, Image.Resampling.BICUBIC)
    alpha = warped.getchannel("A")
    shadow = Image.new("L", (W, H), 0)
    shadow.paste(alpha, (18, 26))
    shadow = shadow.filter(ImageFilter.GaussianBlur(18)).point(lambda v: int(v * 0.7))
    black_img = Image.new("RGB", (W, H), (20, 12, 6))
    photo = Image.composite(black_img, bg, shadow)
    photo.paste(warped.convert("RGB"), (0, 0), alpha)
    # Light falloff from the top left, like a phone held over a table.
    vignette = Image.new("L", (W, H), 0)
    vd = ImageDraw.Draw(vignette)
    for i in range(30):
        t = i / 30
        vd.ellipse((-W * 0.3 + i * 18, -H * 0.35 + i * 20, W * 1.2 - i * 10, H * 1.15 - i * 12), fill=int(255 * t))
    vignette = vignette.filter(ImageFilter.GaussianBlur(60))
    dim = Image.new("RGB", (W, H), (30, 22, 14))
    photo = Image.composite(photo, dim, vignette.point(lambda v: 150 + int(v * 105 / 255)))
    # Sensor noise and a touch of softness.
    small = Image.frombytes("L", (W // 2, H // 2), bytes(rng.randrange(80, 176) for _ in range((W // 2) * (H // 2))))
    noise = small.resize((W, H), Image.Resampling.BILINEAR)
    noise_rgb = Image.merge("RGB", (noise, noise, noise))
    photo = Image.blend(photo, noise_rgb, 0.08)
    photo = photo.filter(ImageFilter.GaussianBlur(1.0))
    path.parent.mkdir(parents=True, exist_ok=True)
    comment = ("clerkbox-text:" + COFFEE_TEXT).encode("utf-8")
    photo.save(path, "JPEG", quality=84, optimize=True, comment=comment)


# ---------------------------------------------------------------- spreadsheet


def write_xlsx(path: Path, rows: list[list], sheet: str, widths: list[int], bold_rows: set[int]) -> None:
    """A small .xlsx built by hand: one sheet, shared strings, a bold style,
    column widths, fixed timestamps so the bytes are the same every run."""
    strings: list[str] = []

    def index(text: str) -> int:
        if text not in strings:
            strings.append(text)
        return strings.index(text)

    body = []
    for r, row in enumerate(rows, 1):
        cells = []
        style = ' s="1"' if r in bold_rows else ""
        for c, value in enumerate(row):
            if value is None or value == "":
                continue
            ref = f"{'ABCDEFGHIJ'[c]}{r}"
            if isinstance(value, str):
                cells.append(f'<c r="{ref}" t="s"{style}><v>{index(value)}</v></c>')
            else:
                cells.append(f'<c r="{ref}"{style}><v>{value}</v></c>')
        body.append(f'<row r="{r}">{"".join(cells)}</row>')
    cols = "".join(f'<col min="{i}" max="{i}" width="{w}" customWidth="1"/>' for i, w in enumerate(widths, 1))
    main = "http://schemas.openxmlformats.org/spreadsheetml/2006/main"
    rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships"
    pkg = "http://schemas.openxmlformats.org/package/2006"
    head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
    ct = "application/vnd.openxmlformats-officedocument.spreadsheetml"
    parts = {
        "[Content_Types].xml": f'{head}<Types xmlns="{pkg}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="{ct}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="{ct}.worksheet+xml"/><Override PartName="/xl/sharedStrings.xml" ContentType="{ct}.sharedStrings+xml"/><Override PartName="/xl/styles.xml" ContentType="{ct}.styles+xml"/></Types>',
        "_rels/.rels": f'{head}<Relationships xmlns="{pkg}/relationships"><Relationship Id="rId1" Type="{rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>',
        "xl/workbook.xml": f'{head}<workbook xmlns="{main}" xmlns:r="{rel}"><sheets><sheet name="{escape(sheet)}" sheetId="1" r:id="rId1"/></sheets></workbook>',
        "xl/_rels/workbook.xml.rels": f'{head}<Relationships xmlns="{pkg}/relationships"><Relationship Id="rId1" Type="{rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="{rel}/sharedStrings" Target="sharedStrings.xml"/><Relationship Id="rId3" Type="{rel}/styles" Target="styles.xml"/></Relationships>',
        "xl/styles.xml": f'{head}<styleSheet xmlns="{main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>',
        "xl/worksheets/sheet1.xml": f'{head}<worksheet xmlns="{main}"><cols>{cols}</cols><sheetData>{"".join(body)}</sheetData></worksheet>',
    }
    shared = "".join(f"<si><t>{escape(t)}</t></si>" for t in strings)
    parts["xl/sharedStrings.xml"] = f'{head}<sst xmlns="{main}" count="{len(strings)}" uniqueCount="{len(strings)}">{shared}</sst>'
    path.parent.mkdir(parents=True, exist_ok=True)
    with zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as archive:
        for name, data in parts.items():
            info = zipfile.ZipInfo(name, date_time=(2026, 1, 5, 0, 0, 0))
            info.compress_type = zipfile.ZIP_DEFLATED
            archive.writestr(info, data)


def make_mileage_log(path: Path):
    trips = [
        ("01/14/2025", "Studio", "Harbor Dental Group", "Kickoff meeting", 38),
        ("02/03/2025", "Studio", "Brightline Media", "Campaign review", 22),
        ("02/27/2025", "Studio", "Print shop, Round Rock", "Proof check", 56),
        ("03/18/2025", "Studio", "Hill Country Coworking", "Client workshop", 14),
        ("04/09/2025", "Studio", "San Antonio client site", "Signage install", 164),
        ("05/06/2025", "Studio", "Brightline Media", "Shoot day", 22),
        ("05/22/2025", "Studio", "Houston trade show", "Booth setup", 330),
        ("06/12/2025", "Studio", "Harbor Dental Group", "Photo shoot", 38),
        ("07/08/2025", "Studio", "Georgetown client", "Brand workshop", 62),
        ("08/19/2025", "Studio", "Dallas client site", "Pitch", 392),
        ("09/10/2025", "Studio", "Brightline Media", "Quarterly review", 22),
        ("10/02/2025", "Studio", "Harbor Dental Group", "Brand refresh kickoff", 38),
        ("10/21/2025", "Studio", "San Marcos print shop", "Press check", 64),
        ("11/04/2025", "Studio", "Harbor Dental Group", "Design review", 38),
        ("11/25/2025", "Studio", "Waco client site", "Signage survey", 206),
        ("12/09/2025", "Studio", "Harbor Dental Group", "Handover", 38),
    ]
    total = sum(t[4] for t in trips)
    # Round trips in town fill the rest of the year's business miles.
    local = 1842 - total
    rows = [["Mileage log 2025 - Ortiz Design Studio LLC"], ["Vehicle: 2019 Subaru Outback (business use)"], [],
            ["Date", "From", "To", "Purpose", "Business miles"]]
    rows += [list(t) for t in trips]
    rows.append(["various", "Studio", "Austin errands (see phone app)", "Supplies, client drop-offs", local])
    rows += [[], ["Total business miles", "", "", "", 1842], ["Standard mileage rate 2025", "", "", "", "$0.70 per mile"],
             ["Estimated deduction", "", "", "", "$1,289.40"]]
    bold = {1, 4, len(rows) - 2, len(rows)}
    write_xlsx(path, rows, "Mileage 2025", [14, 12, 32, 28, 16], bold)


# ---------------------------------------------------------------- run


def main() -> None:
    for old in [INBOX, LIBRARY, ROOT / "piles", ROOT / "firm"]:
        if old.exists():
            shutil.rmtree(old)
    INBOX.mkdir(parents=True)

    # Ortiz Design Studio LLC (US): the unsorted demo pile.
    make_w2(INBOX / "W2_2025_Maya_Ortiz.pdf")
    make_1099_nec(INBOX / "1099-NEC Brightline Media.pdf")
    make_1099_misc(INBOX / "1099-MISC_rent_2025.pdf")
    make_lone_star_statement(INBOX / "bank_stmt_dec2025.pdf")
    make_staples_receipt(INBOX / "Staples receipt.pdf")
    make_phone_photo(INBOX / "IMG_4471.jpg")
    make_harbor_invoice(INBOX / "Invoice_1044_Harbor_Dental.pdf")
    make_adobe_invoice(INBOX / "adobe-invoice-nov.pdf")
    make_ledgerly_register(INBOX / "payroll_register_Q4.pdf")
    make_paynorth_summary(INBOX / "paynorth-payout-summary-2025.pdf")
    make_retainer(INBOX / "retainer_deposit_harbor.pdf")
    make_mileage_log(INBOX / "mileage_log_2025.xlsx")
    (INBOX / "note_from_maya.txt").write_text(
        "Hi! Here's everything I could find. The coffee one was a client meeting.\n\nThanks,\nMaya\n",
        encoding="utf-8",
    )

    # What the firm prepared for Ortiz: shared with the client as ready.
    (ROOT / "firm").mkdir(parents=True)
    make_engagement_letter(ROOT / "firm" / "Engagement letter 2025 - Fernhill Tax & Bookkeeping.pdf")

    # Bramble & Rye Bakery Ltd (UK, tax year 2024-25).
    b = LIBRARY / "bramble"
    make_p60(b / "P60_2024-25_Eleanor_Hughes.pdf")
    make_avon_statement(b / "avon_mutual_statement_mar2025.pdf")
    make_mill_lane_invoice(b / "mill_lane_flour_invoice_MLF-20871.pdf")
    make_bramble_payroll(b / "payroll_summary_mar2025.pdf")
    make_harbourside_receipt(b / "harbourside_packaging_receipt.pdf")

    # North Pine Plumbing Inc. (Canada, 2025).
    n = LIBRARY / "northpine"
    make_t4(n / "T4_2025_Jordan_Reid.pdf")
    make_prairie_statement(n / "prairie_cu_statement_dec2025.pdf")
    make_glenmore_invoice(n / "invoice_NP-2291_Glenmore.pdf")
    make_bow_river_receipt(n / "bow_river_supply_receipt.pdf")

    # Saltwater Physio Pty Ltd (Australia, 2024-25).
    s = LIBRARY / "saltwater"
    make_payg(s / "PAYG_summary_2024-25_Lena_Marsh.pdf")
    make_coral_statement(s / "coral_coast_statement_jun2025.pdf")
    make_reef_receipt(s / "reef_medical_receipt.pdf")
    make_bayside_invoice(s / "invoice_SP-0412_Bayside_Health.pdf")

    print(f"wrote samples under {ROOT}")


if __name__ == "__main__":
    main()
