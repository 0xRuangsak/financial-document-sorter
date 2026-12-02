// Prints the Thai sample documents to PDF: two in Paypers Studio's pile
// (samples/inbox/) and the café's monthly pile (samples/piles/baansuan/).
//
// Thai needs a shaping engine for its vowels and tone marks, which the
// hand-written PDFs in generate_samples.py do not have, so Chromium prints
// these. Run from the repository root with Playwright and a Thai font
// installed (Loma, Garuda or Noto Sans Thai):
//
//   node scripts/generate_thai_samples.cjs
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.join(__dirname, '..', 'samples');

const page = (body) => `<!doctype html><html lang="th"><head><meta charset="utf-8"><style>
  body { font-family: Loma, Garuda, "Noto Sans Thai", sans-serif; font-size: 13px; color: #1c2340; margin: 0; }
  h1 { font-size: 20px; margin: 0 0 2px; }
  .muted { color: #555; }
  table { width: 100%; border-collapse: collapse; margin: 14px 0; }
  th, td { border-bottom: 1px solid #ccc; padding: 6px 4px; text-align: left; }
  td.n, th.n { text-align: right; }
  .row { display: flex; justify-content: space-between; margin: 3px 0; }
  .total { font-weight: bold; font-size: 15px; border-top: 2px solid #1c2340; padding-top: 6px; }
</style></head><body>${body}</body></html>`;

const DOCS = {
  // Paypers Studio bills a Thai client: lands in Invoices, in baht.
  'inbox/inv-2568-031.pdf': page(`
    <h1>ใบแจ้งหนี้</h1>
    <div class="muted">Paypers Studio · 88 ถนนสุขุมวิท แขวงคลองเตย กรุงเทพฯ 10110</div>
    <p>เลขที่ INV-2568-031<br>วันที่ 5 ธันวาคม 2568<br>ลูกค้า ร้านกาแฟบ้านสวน</p>
    <table>
      <tr><th>รายการ</th><th class="n">จำนวน</th><th class="n">ราคา</th></tr>
      <tr><td>ออกแบบเมนูและป้ายหน้าร้าน</td><td class="n">1</td><td class="n">18,000.00</td></tr>
    </table>
    <div class="row"><span>รวมเงิน</span><span>18,000.00</span></div>
    <div class="row"><span>ภาษีมูลค่าเพิ่ม 7%</span><span>1,260.00</span></div>
    <div class="row total"><span>ยอดชำระทั้งสิ้น</span><span>19,260.00 บาท</span></div>
    <p class="muted">กรุณาชำระภายใน 30 วัน</p>`),
  // A client withheld 3% from a design fee: lands in Tax Forms.
  'inbox/wht-northwind-nov.pdf': page(`
    <h1>หนังสือรับรองการหักภาษี ณ ที่จ่าย</h1>
    <div class="muted">ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร · เล่มที่ 12 เลขที่ 0457</div>
    <p>ผู้มีหน้าที่หักภาษี ณ ที่จ่าย บริษัท นอร์ธวินด์ แกลเลอรี จำกัด<br>
       ผู้ถูกหักภาษี ณ ที่จ่าย Paypers Studio<br>
       ลำดับที่ 3 ในแบบ ภ.ง.ด.53</p>
    <table>
      <tr><th>ประเภทเงินได้ที่จ่าย</th><th>วันเดือนปีที่จ่าย</th><th class="n">จำนวนเงินที่จ่าย</th><th class="n">ภาษีที่หักและนำส่งไว้</th></tr>
      <tr><td>ค่าบริการออกแบบ</td><td>28 พ.ย. 2568</td><td class="n">40,000.00</td><td class="n">1,200.00</td></tr>
    </table>
    <div class="row total"><span>รวมเงินที่จ่ายและภาษีที่หักนำส่ง</span><span>40,000.00 · 1,200.00</span></div>`),

  // ร้านกาแฟบ้านสวน's November pile, as it arrives in the office's LINE.
  // A shop receipt: Faem asks whether it is a receipt or an expense.
  'piles/baansuan/ใบเสร็จ นมสด พย.pdf': page(`
    <h1>ใบเสร็จรับเงิน</h1>
    <p>ผู้ขาย: ฟาร์มนมบ้านไร่<br>เลขที่ 2568/1187<br>วันที่ 12 พฤศจิกายน 2568<br>ลูกค้า ร้านกาแฟบ้านสวน</p>
    <table>
      <tr><th>รายการ</th><th class="n">จำนวน</th><th class="n">เงิน</th></tr>
      <tr><td>นมสดพาสเจอร์ไรส์ 2 ลิตร</td><td class="n">40</td><td class="n">3,400.00</td></tr>
    </table>
    <div class="row total"><span>รวมทั้งสิ้น</span><span>3,400.00 บาท</span></div>
    <p class="muted">ได้รับเงินเรียบร้อยแล้ว</p>`),
  'piles/baansuan/ใบกำกับภาษี เมล็ดกาแฟ.pdf': page(`
    <h1>ใบกำกับภาษี</h1>
    <p>ผู้ขาย: โรงคั่วดอยหลวง</p><div class="muted">เลขประจำตัวผู้เสียภาษี 0505561000123</div>
    <p>เลขที่ TX-2568-0932<br>วันที่ 3 พฤศจิกายน 2568<br>ลูกค้า ร้านกาแฟบ้านสวน</p>
    <table>
      <tr><th>รายการ</th><th class="n">จำนวน</th><th class="n">เงิน</th></tr>
      <tr><td>เมล็ดกาแฟคั่วกลาง 1 กก.</td><td class="n">12</td><td class="n">7,200.00</td></tr>
    </table>
    <div class="row"><span>รวมเงิน</span><span>7,200.00</span></div>
    <div class="row"><span>ภาษีมูลค่าเพิ่ม 7%</span><span>504.00</span></div>
    <div class="row total"><span>ยอดชำระ</span><span>7,704.00 บาท</span></div>`),
  'piles/baansuan/statement พย.pdf': page(`
    <h1>รายการเดินบัญชี</h1>
    <div class="muted">ธนาคารตัวอย่าง · บัญชีออมทรัพย์ 123-4-56789-0 · ร้านกาแฟบ้านสวน</div>
    <p>รอบวันที่ 1 พ.ย. 2568 ถึง 30 พ.ย. 2568</p>
    <table>
      <tr><th>วันที่</th><th>รายการ</th><th class="n">ถอน</th><th class="n">ฝาก</th></tr>
      <tr><td>01/11/2568</td><td>ยอดยกมา</td><td class="n"></td><td class="n">48,210.00</td></tr>
      <tr><td>03/11/2568</td><td>โอนเข้า ยอดขายหน้าร้าน</td><td class="n"></td><td class="n">22,480.00</td></tr>
      <tr><td>05/11/2568</td><td>โอนออก โรงคั่วดอยหลวง</td><td class="n">7,704.00</td><td class="n"></td></tr>
      <tr><td>28/11/2568</td><td>โอนออก เงินเดือนพนักงาน</td><td class="n">26,600.00</td><td class="n"></td></tr>
    </table>
    <div class="row total"><span>ยอดคงเหลือ 30/11/2568</span><span>36,386.00</span></div>`),
  'piles/baansuan/สปส 1-10 พย.pdf': page(`
    <h1>แบบ สปส. 1-10</h1>
    <div class="muted">แบบรายการแสดงการส่งเงินสมทบ สำนักงานประกันสังคม</div>
    <p>ชื่อสถานประกอบการ ร้านกาแฟบ้านสวน<br>ประจำเดือน พฤศจิกายน 2568<br>วันที่ 7 ธันวาคม 2568</p>
    <table>
      <tr><th>รายการ</th><th class="n">จำนวนเงิน</th></tr>
      <tr><td>ค่าจ้างที่ใช้คำนวณ (2 คน)</td><td class="n">28,000.00</td></tr>
      <tr><td>เงินสมทบผู้ประกันตน 5%</td><td class="n">1,400.00</td></tr>
      <tr><td>เงินสมทบนายจ้าง 5%</td><td class="n">1,400.00</td></tr>
    </table>
    <div class="row total"><span>รวมเงินสมทบที่นำส่ง</span><span>2,800.00</span></div>`),
  'piles/baansuan/50ทวิ ค่าเช่า พย.pdf': page(`
    <h1>หนังสือรับรองการหักภาษี ณ ที่จ่าย</h1>
    <div class="muted">ตามมาตรา 50 ทวิ แห่งประมวลรัษฎากร</div>
    <p>ผู้มีหน้าที่หักภาษี ณ ที่จ่าย ร้านกาแฟบ้านสวน<br>ผู้ถูกหักภาษี ณ ที่จ่าย นางสมศรี ใจดี (ผู้ให้เช่าอาคาร)<br>ลำดับที่ 1 ในแบบ ภ.ง.ด.3</p>
    <table>
      <tr><th>ประเภทเงินได้ที่จ่าย</th><th>วันเดือนปีที่จ่าย</th><th class="n">จำนวนเงินที่จ่าย</th><th class="n">ภาษีที่หัก</th></tr>
      <tr><td>ค่าเช่าอาคาร</td><td>30 พ.ย. 2568</td><td class="n">25,000.00</td><td class="n">1,250.00</td></tr>
    </table>
    <div class="row total"><span>รวมเงินที่จ่ายและภาษีที่หักนำส่ง</span><span>25,000.00 · 1,250.00</span></div>`),
  'piles/baansuan/ภพ30 ตค.pdf': page(`
    <h1>แบบ ภ.พ.30</h1>
    <div class="muted">แบบแสดงรายการภาษีมูลค่าเพิ่ม · ร้านกาแฟบ้านสวน</div>
    <p>เดือนภาษี ตุลาคม 2568<br>วันที่ยื่น 15 พฤศจิกายน 2568</p>
    <div class="row"><span>ยอดขายที่ต้องเสียภาษี</span><span>96,300.00</span></div>
    <div class="row"><span>ภาษีขาย</span><span>6,741.00</span></div>
    <div class="row"><span>ภาษีซื้อ</span><span>2,104.20</span></div>
    <div class="row total"><span>ภาษีที่ต้องชำระ</span><span>4,636.80 บาท</span></div>`),
  'piles/baansuan/ยอดขาย พย.pdf': page(`
    <h1>สรุปยอดขาย</h1>
    <div class="muted">ร้านกาแฟบ้านสวน · เครื่องขายหน้าร้าน</div>
    <p>เดือนพฤศจิกายน 2568<br>วันที่ 30 พฤศจิกายน 2568</p>
    <div class="row"><span>เงินสด</span><span>31,920.00</span></div>
    <div class="row"><span>โอนผ่านพร้อมเพย์</span><span>58,410.00</span></div>
    <div class="row total"><span>ยอดขายรวม</span><span>90,330.00 บาท</span></div>`),
};

(async () => {
  const browser = await chromium.launch();
  const tab = await browser.newPage();
  for (const [name, html] of Object.entries(DOCS)) {
    await tab.setContent(html);
    await tab.pdf({ path: path.join(OUT, name), format: 'A5', margin: { top: '14mm', bottom: '14mm', left: '12mm', right: '12mm' } });
    console.log('wrote', name);
  }
  await browser.close();
})();
