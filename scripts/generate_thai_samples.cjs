// Prints the two Thai sample documents in samples/inbox/ to PDF.
//
// Thai needs a shaping engine for its vowels and tone marks, which the
// hand-written PDFs in generate_samples.py do not have, so Chromium prints
// these. Run from the repository root with Playwright and a Thai font
// installed (Loma, Garuda or Noto Sans Thai):
//
//   node scripts/generate_thai_samples.cjs
const path = require('path');
const { chromium } = require('playwright');

const OUT = path.join(__dirname, '..', 'samples', 'inbox');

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
  'inv-2568-031.pdf': page(`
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
  'wht-northwind-nov.pdf': page(`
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
