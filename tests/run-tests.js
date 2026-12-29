'use strict';
/*
 * Minute Sheet Maker regression tests (Node only, no Python).
 * Run: npm test
 *
 * 1) Core sheet tests: 42 assertions over Auto/Manual composition,
 *    reserved-name guard, amount words/grouping, details/quotation.
 * 2) Category matrix: 46 Auto Mode lines across every category/type.
 * 3) Updater state machine with a fake electron-updater:
 *    newer version -> prompt, same version -> no prompt,
 *    network failure -> app state stays usable, download progress,
 *    downloaded -> silent install + relaunch arguments.
 */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { EventEmitter } = require('node:events');
const { compareVersions, isNewerVersion, createUpdateController } = require('../updater');

const ROOT = path.join(__dirname, '..');

/* ---------- Load the app engine (__MSM__) with a minimal DOM stub ---------- */
function loadAppEngine() {
  const html = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
  const match = html.match(/<script>([\s\S]*)<\/script>/);
  assert.ok(match, 'app script found');

  class FakeElement {
    constructor(id) {
      this.id = id || '';
      this.value = '';
      this.textContent = '';
      this.innerHTML = '';
      this.className = '';
      this.style = {};
      this.dataset = {};
      this.files = [];
      this.checked = false;
      this.disabled = false;
      this.children = [];
      this._attrs = {};
      this._listeners = {};
      const classes = new Set();
      this.classList = {
        add: (...names) => names.forEach((n) => classes.add(n)),
        remove: (...names) => names.forEach((n) => classes.delete(n)),
        toggle: (name, force) => {
          if (force === undefined) { classes.has(name) ? classes.delete(name) : classes.add(name); }
          else if (force) classes.add(name); else classes.delete(name);
        },
        contains: (name) => classes.has(name)
      };
    }
    addEventListener(type, fn) { (this._listeners[type] = this._listeners[type] || []).push(fn); }
    removeEventListener() {}
    appendChild(child) { this.children.push(child); return child; }
    remove() {}
    focus() {}
    click() {}
    setAttribute(name, value) { this._attrs[name] = String(value); }
    getAttribute(name) { return this._attrs[name] || null; }
    removeAttribute(name) { delete this._attrs[name]; }
    querySelectorAll() { return []; }
    querySelector() { return null; }
  }

  const elements = new Map();
  const storage = new Map();
  const sandbox = {
    console,
    setTimeout,
    clearTimeout,
    Promise,
    Date,
    Math,
    JSON,
    Blob: class Blob {},
    FileReader: class FileReader {},
    localStorage: {
      getItem: (k) => (storage.has(k) ? storage.get(k) : null),
      setItem: (k, v) => storage.set(k, String(v)),
      removeItem: (k) => storage.delete(k)
    },
    document: {
      getElementById(id) {
        if (!elements.has(id)) elements.set(id, new FakeElement(id));
        return elements.get(id);
      },
      createElement() { return new FakeElement(''); },
      querySelectorAll() { return []; },
      body: new FakeElement('body')
    },
    navigator: {},
    URL: { createObjectURL: () => 'blob:test', revokeObjectURL: () => {} }
  };
  sandbox.window = sandbox;
  sandbox.self = sandbox;
  sandbox.top = sandbox;
  sandbox.scrollTo = () => {};
  sandbox.print = () => {};
  vm.createContext(sandbox);
  vm.runInContext(match[1], sandbox, { filename: 'app/index.html' });
  assert.ok(sandbox.__MSM__, 'window.__MSM__ exposed');
  return sandbox.__MSM__;
}

const MSM = loadAppEngine();
const parse = MSM.parseAutoLine;
const ROMAN_URDU = /\b(qarz|tankhwah|tankha|bijli|doodh|hazar|lakh|mahine|katoti|kharcha|wala|walay|denay|hain|ka bill|kiraya|safar|mehman|akhbar|ishtehaar|tohfa|marammat|bawarchi|safai|chowkidar|roz marra)\b/i;

function sheetText(result) {
  return [result.subject, result.purposeText, result.detail, result.cat]
    .filter(Boolean).join(' | ');
}
function assertEnglishSheet(result, label) {
  const text = sheetText(result);
  assert.ok(!ROMAN_URDU.test(text), label + ' output must be pure English: ' + text);
  assert.ok(!/\bMr\.\s+(Against|Agaist|Personal|Salary|Loan)\b/i.test(text),
    label + ' must never invent Mr. Against etc: ' + text);
}

/* ---------- 1) Core tests (exactly 42) ---------- */
const core = [];
function test(name, fn) { core.push({ name, fn }); }

test('loan subject is complete with amount, name, designation', () => {
  const r = parse('Loan Mr. Talha Islam Director Finance 50000');
  assert.equal(r.subject, 'Personal Loan of Rs. 50,000/- Against Salary — Mr. Talha Islam, Director Finance');
});
test('loan grant sentence is correct English', () => {
  const c = MSM.composeGrantText('loan', 50000, { title: 'Mr.', name: 'Talha Islam', designation: 'Director Finance' }, null);
  assert.equal(c.point1, 'A sum of Rs. 50,000/- is required for the grant of a loan to Mr. Talha Islam, Director Finance.');
});
test('loan deduction Rs. 5,000 x 10 months', () => {
  const c = MSM.composeGrantText('loan', 50000, { title: 'Mr.', name: 'Talha Islam', designation: 'Director Finance' }, null);
  assert.match(c.deductionLine, /deducting Rs\. 5,000\/- per month from his salary over a period of 10 months/);
});
test('loan detail points carry amount, words, person, designation, deduction, duration, recovery', () => {
  const c = MSM.composeGrantText('loan', 50000, { title: 'Mr.', name: 'Talha Islam', designation: 'Director Finance' }, null);
  const joined = c.detailPoints.join('\n');
  for (const part of ['Loan Amount: Rs. 50,000/-', 'Fifty Thousand', 'Granted To: Mr. Talha Islam, Director Finance',
    'Designation: Director Finance', 'Monthly Deduction from Salary: Rs. 5,000/-', 'Duration: 10 Months',
    'Total Recovery: Rs. 50,000/-']) {
    assert.ok(joined.includes(part), 'missing detail: ' + part);
  }
});
test('Mr. Against never appears when name is missing', () => {
  const r = parse('Personal Loan Against Salary 50000');
  assert.ok(!/Mr\./.test(r.subject), r.subject);
  assert.equal(r.applicant.name, '');
});
test('Mr. Agaist typo never becomes a name', () => {
  const r = parse('Personal Loan Agaist Salary 50000');
  assert.ok(!/Agaist|Mr\./i.test(r.subject), r.subject);
  assert.equal(r.applicant.name, '');
});
test('reserved words are blocked as names', () => {
  for (const w of ['against', 'agaist', 'personal', 'salary', 'salery', 'loan', 'application', 'qarz']) {
    assert.equal(MSM.isReservedNameWord(w), true, w);
  }
});
test('cleanApplicantName rejects reserved-only names, keeps real names', () => {
  assert.equal(MSM.cleanApplicantName('Against'), '');
  assert.equal(MSM.cleanApplicantName('Personal Salary'), '');
  assert.equal(MSM.cleanApplicantName('Talha Islam'), 'Talha Islam');
});
test('advance salary sample sheet parses with person and month amount', () => {
  const r = parse('Advance salary MD Mehmood Sheikh Nov 26, 50000');
  assert.equal(r.purpose, 'advance');
  assert.equal(r.amount, 50000);
  assert.match(r.subject, /Advance of Rs\. 50,000\/-/);
});
test('advance without months adjusts against bills', () => {
  const c = MSM.composeGrantText('advance', 20000, { title: 'Mr.', name: 'Ali Raza', designation: 'Clerk' }, null);
  assert.match(c.deductionLine, /adjusted against the bills\/receipts/);
});
test('advance with months deducts from salary', () => {
  const c = MSM.composeGrantText('advance', 30000, { title: 'Ms.', name: 'Ayesha Bibi', designation: 'Lecturer' }, 3);
  assert.match(c.deductionLine, /deducting Rs\. 10,000\/- per month from her salary/);
});
test('uneven loan remainder lands in final installment', () => {
  const d = MSM.deductionCalc(50000, 6);
  assert.equal(d.monthly, 8333);
  assert.equal(d.finalInstallment, 8335);
  assert.equal(d.monthly * 5 + d.finalInstallment, 50000);
});
test('amount in words: fifty thousand', () => {
  assert.equal(MSM.amountInWords(50000), 'Fifty Thousand');
});
test('amount in words: lakh style', () => {
  assert.match(MSM.amountInWords(150000), /One Lakh Fifty Thousand/);
});
test('Pakistani digit grouping', () => {
  assert.equal(MSM.fmtAmt(150000), '1,50,000');
  assert.equal(MSM.fmtAmt(20000), '20,000');
});
test('word amount hazar', () => {
  assert.equal(parse('Bijli ka bill 50 hazar').amount, 50000);
});
test('word amount lakh', () => {
  assert.equal(parse('Building rent 1 lakh November').amount, 100000);
});
test('electricity bill full subject with amount and month', () => {
  const r = parse('Electricity bill 45000 November');
  assert.match(r.subject, /Payment of Electricity Bill of Rs\. 45,000\/- for the Month of November/);
});
test('details table total is the sum (real Sheet 30 style)', () => {
  const r = parse('Daily milk 16780 + LPG cylinder 8500 + speaker rent 1500 + stationery 5000');
  assert.equal(r.type, 'details');
  assert.equal(r.amount, 31780);
});
test('details rows lettered a b c, spelling corrected, subject names bills', () => {
  // Talha 29 Dec 2026: table mein 1, 2 na ho — a, b, c honi chahiye.
  const html = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
  assert.match(html, /String\.fromCharCode\(97\+/);
  assert.doesNotMatch(html, /class="sno">'\+\\(i\+1\\)/);
  const r = parse('Stationary 10000 + CCTV camera installition 13670');
  assert.equal(r.type, 'details');
  assert.equal(r.amount, 23670);
  assert.equal(r.items[0].name, 'Stationery');
  assert.equal(r.items[1].name, 'CCTV Camera Installation');
  assert.match(r.subject, /Stationery and CCTV Camera Installation/);
});
test('quotation selects lowest vendor, never the sum', () => {
  const r = parse('Quotation stationery Faizan 69142, National 73371, Saad 92475');
  assert.equal(r.type, 'quotation');
  assert.equal(r.amount, 69142);
  assert.match(r.subject, /Lowest Quotation: Faizan/);
});
test('unknown expense still becomes a proper English sheet', () => {
  const r = parse('Warden Khana 5000');
  assert.equal(r.amount, 5000);
  assert.match(r.detail, /payment of Warden Khana expenses/);
});
test('bill-only fallback sentence', () => {
  const r = parse('bill 20000');
  assert.match(r.detail, /payment of the attached bill/);
});
test('Roman Urdu loan input gives English output', () => {
  const r = parse('Qarz Talha Islam Director Finance 50000');
  assert.equal(r.purpose, 'loan');
  assertEnglishSheet(r, 'qarz loan');
});
test('extractPerson finds title, name, designation', () => {
  const p = MSM.extractPerson('Loan Mr. Talha Islam Director Finance 50000');
  assert.deepEqual(
    { title: p.title, name: p.name, designation: p.designation },
    { title: 'Mr.', name: 'Talha Islam', designation: 'Director Finance' }
  );
});
test('extractMonths reads instalments', () => {
  assert.equal(MSM.extractMonths('Loan Ali Raza 60000 12 months'), 12);
  assert.equal(MSM.extractMonths('Loan Ali Raza 60000'), null);
});
test('fullSubject appends amount and month', () => {
  assert.equal(
    MSM.fullSubject('Payment of Electricity Bill', 45000, ' for the Month of November 2026'),
    'Payment of Electricity Bill of Rs. 45,000/- for the Month of November 2026'
  );
});
test('fee refund subject carries student name', () => {
  const r = parse('Fee refund Ahmed Khan 15000');
  assert.match(r.subject, /Refund of Fee of Rs\. 15,000\/-/);
});
test('income tax return year carried', () => {
  const r = parse('Income tax return 2025/2026 150000');
  assert.match(r.detail, /Annual Income Tax Return 2025\/2026/);
});
test('AUST exam fee is submission, not stationery', () => {
  const r = parse('AUST exam fee 200000');
  assert.match(r.detail, /submission of the examination fee to AUST/);
});
test('exam stationery distinct from exam fee', () => {
  const r = parse('Exam stationery 20000');
  assert.match(r.detail, /stationery for the examination/);
});
test('LPG cylinder distinct from gas bill', () => {
  const r = parse('LPG cylinder 8500');
  assert.match(r.detail, /purchase of LPG cylinders/);
});
test('gas bill stays a utility bill', () => {
  const r = parse('Gas bill 12000 November');
  assert.match(r.detail, /payment of the gas bill/);
});
test('monthly salary distinct from advance', () => {
  const r = parse('Salary 850000 November');
  assert.equal(r.cat, 'Monthly Salary');
});
test('travelling route carried in English', () => {
  const r = parse('Travelling expenses Abbottabad to Rawalpindi for collection of Lab Equipment 4500');
  assert.match(r.detail, /travelling expenses from Abbottabad to Rawalpindi/);
});
test('Flash Fiber internet bill wording', () => {
  const r = parse('Flash Fiber bill 12000 November');
  assert.match(r.detail, /Flash Fiber internet bill/);
});
test('Daewoo cargo wording', () => {
  const r = parse('Daewoo cargo 3000');
  assert.match(r.detail, /Daewoo Cargo courier charges/);
});
test('World Pharmacy Day wording', () => {
  const r = parse('World Pharmacy Day banner cake 25000');
  assert.match(r.detail, /World Pharmacy Day/);
});
test('MD fuel charges wording', () => {
  const r = parse('MD fuel charges 40000 November');
  assert.match(r.detail, /fuel charges of the Managing Director/);
});
test('app HTML keeps credit, update button and single-page print CSS', () => {
  const html = fs.readFileSync(path.join(ROOT, 'app', 'index.html'), 'utf8');
  assert.ok(html.includes('Developed by Future AI Technologies'));
  assert.ok(html.includes('id="btnCheckUpdate"'));
  assert.ok(html.includes('Update check karo'));
  assert.ok(html.includes('@page{ size:A4; margin:0; }'));
});
test('package is v1.3.2 with GitHub publish config and updater dependency', () => {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  assert.equal(pkg.version, '1.3.2');
  assert.ok(pkg.dependencies['electron-updater']);
  assert.equal(pkg.build.publish[0].provider, 'github');
  assert.equal(pkg.build.publish[0].owner, 'TalhaIslamJadoon');
  assert.equal(pkg.build.publish[0].repo, 'minute-sheet-maker');
  assert.ok(pkg.build.files.includes('updater.js'));
});
test('installer is silent-update friendly and never touches database/settings', () => {
  const nsi = fs.readFileSync(path.join(ROOT, 'installer.nsi'), 'utf8');
  for (const needle of ['--updated', '--force-run', 'SetSilent silent', '1.3.2',
    '$LOCALAPPDATA\\Programs', 'CreateShortcut', 'WriteUninstaller']) {
    assert.ok(nsi.includes(needle), 'installer missing: ' + needle);
  }
  assert.ok(!/RMDir \/r "\$APPDATA|Delete .*Minute Sheets|msm-settings/.test(nsi),
    'installer must not delete database/settings');
});

assert.equal(core.length, 42, 'core test count must stay 42, got ' + core.length);

/* ---------- 2) Category matrix (exactly 46 Auto lines) ---------- */
const matrix = [
  ['Loan Mr. Talha Islam Director Finance 50000', 'Personal Loan Against Salary', 50000],
  ['LOAN 10000 SHAHZAD KARAMAT', 'Personal Loan Against Salary', 10000],
  ['Advance salary MD Mehmood Sheikh Nov 26, 50000', 'Advance', 50000],
  ['Advance Ali Raza Clerk 20000', 'Advance', 20000],
  ['Salary 850000 November', 'Monthly Salary', 850000],
  ['Electricity bill 45000 November', 'Utilities Bill', 45000],
  ['Gas bill 12000 November', 'Utilities Bill', 12000],
  ['Water bill 6000 November', 'Utilities Bill', 6000],
  ['Telephone bill 8000 November', 'Utilities Bill', 8000],
  ['PTCL bill 9500 November', 'Utilities Bill', 9500],
  ['Internet bill 7000 November', 'Utilities Bill', 7000],
  ['Flash Fiber bill 12000 November', 'Utilities Bill', 12000],
  ['Milk shop 30000 November', 'Milk Shop', 30000],
  ['Doodh walay ko 30000 denay hain', 'Milk Shop', 30000],
  ['Newspapers bill 4500 November', 'Newspapers Bill', 4500],
  ['Building rent 150000 November', 'Building Rent', 150000],
  ['Speaker rent 1500 November', 'Speaker Rent', 1500],
  ['Petty cash 20000', 'Petty Cash', 20000],
  ['Guest expenses 8000', 'Guest Expenses', 8000],
  ['College stationery 25000', 'Stationery — College', 25000],
  ['Exam stationery 20000', 'Stationery — Exam', 20000],
  ['Lab material chemicals 60000', 'Lab Material', 60000],
  ['AUST exam fee 200000', 'Exam Fee — AUST', 200000],
  ['Renewal fee AUST 50000', 'Renewal Fee', 50000],
  ['Registration fee AUST 75000', 'Registration Fee', 75000],
  ['Inspection affiliation charges 40000', 'Inspection / Affiliation Charges', 40000],
  ['External examiner invigilation duty 30000', 'External Examiner / Invigilation Duty', 30000],
  ['Advertisement bill 35000 November', 'Advertisement / Ads Bill', 35000],
  ['Facebook ads bill 15000', 'Advertisement / Ads Bill', 15000],
  ['Gifts donations 10000', 'Gifts & Donations', 10000],
  ['Fuel charges 40000 November', 'Fuel Charges', 40000],
  ['Building maintenance repair 55000', 'Maintenance', 55000],
  ['Fares travel 9000', 'Fares (Travel)', 9000],
  ['Travelling expenses Abbottabad to Rawalpindi 4500', 'Travelling Expenses', 4500],
  ['Transport charges 28000 November', 'Transport Charges', 28000],
  ['Kitchen expenses 18000 November', 'Kitchen Expenses', 18000],
  ['LPG cylinder 8500', 'LPG Cylinder', 8500],
  ['Printing photocopy 14000', 'Printing & Photocopy', 14000],
  ['Courier postage 2500', 'Courier / Postage', 2500],
  ['Furniture purchase 120000', 'Furniture Purchase', 120000],
  ['Computer laptop purchase 180000', 'Computer / IT Equipment', 180000],
  ['Office equipment purchase 45000', 'Office Equipment', 45000],
  ['Cleaning expenses 16000 November', 'Cleaning Expenses', 16000],
  ['Security charges 90000 November', 'Security Charges', 90000],
  ['Library books purchase 65000', 'Library Books', 65000],
  ['Bank charges 3500 November', 'Bank Charges', 3500]
];
assert.equal(matrix.length, 46, 'category matrix must stay 46, got ' + matrix.length);

/* ---------- 2b) Increment / non-payment types (Talha, 24 Dec 2026) ----------
 * Point 1 must be type-specific: present salary, increment figures +
 * words, new salary, effective date. The generic "sum of Rs" line is
 * only for payment types (loan/bills keep it, with the right amount),
 * and "above-mentioned amount" never appears without an amount. */
function combinedTests() {
  // Talha 29 Dec 2026: two bills in one line, one total — BOTH must
  // appear in subject/purpose/detail; picking one category drops a bill.
  const r = parse('payment of cctv camera and stationery for mid term exam 22770');
  assert.equal(r.amount, 22770);
  assert.match(r.subject, /CCTV Camera/);
  assert.match(r.subject, /Stationery for Mid Term Examination/);
  assert.match(r.subject, /22,770/);
  assert.match(r.purposeText, /CCTV Camera/);
  assert.match(r.purposeText, /Stationery/);
  assert.match(r.detail, /CCTV camera/);
  assert.match(r.detail, /stationery for the mid term examination/);
  assertEnglishSheet(r, 'combined cctv+stationery');

  const r2 = parse('bijli bill and gas bill 30000 November');
  assert.match(r2.subject, /Electricity Bill/);
  assert.match(r2.subject, /Gas Bill/);
  assert.equal(r2.amount, 30000);

  const r3 = parse('furniture and computer purchase 200000');
  assert.match(r3.subject, /Furniture/);
  assert.match(r3.subject, /Computer/);

  // Single items stay single-category sheets.
  assert.equal(parse('cctv camera 50000').cat, 'CCTV Camera');
  assert.equal(parse('speaker rent 1500 November').cat, 'Speaker Rent');
  assert.equal(parse('exam stationery 20000').cat, 'Stationery — Exam');
}

function incrementTests() {
  const cases = [
    'Annual increment Ali Akhtar Students Affairs Incharge current salary 60000 increment 5000 January 2027',
    'Salary increment Mr. Ali Akhtar 5000, mojooda tankhwah 60000, January se',
    'Tankhwah mein izafa Ali Akhtar 5 hazar',
    'Annual increment of salary Ali Akhtar Students Affairs Incharge 5000'
  ];
  for (const line of cases) {
    const r = parse(line);
    assert.equal(r.purpose, 'increment', line);
    assert.equal(r.applicant.name, 'Ali Akhtar', line);
    assert.equal(r.incrementAmount, 5000, line);
    assert.equal(r.amount, 5000, line);
    assert.match(r.subject, /Increment in Salary of (Mr\. )?Ali Akhtar/, line + ' subject: ' + r.subject);
    assert.match(r.subject, /Rs\. 5,000\/- per Month/, line + ' subject amount');
    const c = MSM.composeIncrementText(r.applicant, r.currentSalary, r.incrementAmount, r.effectiveMonth, r.annualIncrement);
    assert.ok(!/sum of Rs/i.test(c.point1), line + ' point1 must NOT have sum of Rs: ' + c.point1);
    assert.ok(!/above-mentioned amount/i.test(c.point1 + c.point2), line + ' no above-mentioned amount');
    assert.match(c.point1, /has requested an (annual )?increment/, line + ' request sentence');
    assert.match(c.point1, /Rs\. 5,000\/- \(Rupees Five Thousand only\)/, line + ' increment figures+words');
    assert.match(c.point2, /approval is requested for the grant of an (annual )?increment of Rs\. 5,000\/- per month/, line + ' approval');
    assert.ok(!ROMAN_URDU.test(r.subject + c.point1 + c.point2), line + ' pure English output');
  }
  // Full-detail case: present salary, new salary, effective date, designation.
  {
    const r = parse(cases[0]);
    assert.equal(r.applicant.designation, 'Students Affairs Incharge');
    assert.equal(r.currentSalary, 60000);
    assert.equal(r.newSalary, 65000);
    assert.equal(r.effectiveMonth, 'January 2027');
    assert.equal(r.subject, 'Annual Increment in Salary of Ali Akhtar, Students Affairs Incharge — Rs. 5,000/- per Month');
    const c = MSM.composeIncrementText(r.applicant, r.currentSalary, r.incrementAmount, r.effectiveMonth, r.annualIncrement);
    assert.match(c.point1, /present salary is Rs\. 60,000\/- per month/);
    assert.match(c.point1, /raising .* salary to Rs\. 65,000\/- per month with effect from January 2027/);
    const joined = c.detailPoints.join('\n');
    for (const part of ['Effective From: January 2027', 'Designation: Students Affairs Incharge']) {
      assert.ok(joined.includes(part), 'increment detail missing: ' + part);
    }
    // Amount is not repeated everywhere: subject + point 1 (present,
    // increment, new) + approval line (increment once) = 5 x "Rs.".
    const all = [c.subject, c.point1, c.point2, joined].join(' ');
    assert.equal((all.match(/Rs\./g) || []).length, 5, 'increment Rs. occurrences: ' + all);
    assert.equal((all.match(/Rs\. 5,000/g) || []).length, 3, 'increment amount x3 (subject/point1/approval)');
    assert.equal((all.match(/Rs\. 60,000/g) || []).length, 1, 'present salary once');
    assert.equal((all.match(/Rs\. 65,000/g) || []).length, 1, 'new salary once');
    // Point 2: person + designation + increment amount + effective date.
    assert.match(c.point2, /Ali Akhtar, Students Affairs Incharge, with effect from January 2027/);
    assert.ok(!/above-mentioned amount|further payment/i.test(c.point2), 'point2 generic line: ' + c.point2);
  }
  // Amount-less increment: person/designation still in subject, nothing invented.
  {
    const r = parse('Annual increment Ali Akhtar Students Affairs Incharge');
    assert.equal(r.purpose, 'increment');
    assert.equal(r.subject, 'Annual Increment in Salary — Ali Akhtar, Students Affairs Incharge');
    const c = MSM.composeIncrementText(r.applicant, r.currentSalary, r.incrementAmount, r.effectiveMonth, r.annualIncrement);
    assert.ok(!/Rs\.|sum of|above-mentioned amount/i.test(c.point1 + c.point2),
      'amount-less increment must not invent an amount: ' + c.point1 + ' / ' + c.point2);
  }
  // Salary revision + promotion: type-specific point 1, no sum of Rs.
  {
    const r = parse('Salary revision Ali Akhtar Lecturer current salary 60000 revised salary 65000 January 2027');
    assert.equal(r.purpose, 'revision');
    assert.equal(r.currentSalary, 60000);
    assert.equal(r.newSalary, 65000);
    const c = MSM.composeRevisionText(r.applicant, r.currentSalary, r.newSalary, r.effectiveMonth);
    assert.ok(!/sum of Rs/i.test(c.point1), 'revision point1: ' + c.point1);
    assert.match(c.point1, /revised to Rs\. 65,000\/-/);
  }
  {
    const r = parse('Promotion Ali Akhtar Lecturer to Assistant Professor salary 90000 January 2027');
    assert.equal(r.purpose, 'promotion');
    assert.equal(r.applicant.designation, 'Lecturer');
    assert.equal(r.newDesignation, 'Assistant Professor');
    const c = MSM.composePromotionText(r.applicant, r.newDesignation, r.newSalary, r.effectiveMonth);
    assert.ok(!/sum of Rs/i.test(c.point1), 'promotion point1: ' + c.point1);
    assert.match(c.point1, /proposed for promotion to the post of Assistant Professor/);
  }
  // ASAL CASE (Talha, 24 Dec 2026): Ali Akhtar application, NO amount
  // anywhere — 4 years service, last increment 2.5 years ago,
  // application dated 23 December 2026.
  {
    const r = parse('Annual increment Mr. Ali Akhtar In-charge Student Affairs service 4 years last increment 2.5 years ago application dated 23 December 2026');
    assert.equal(r.purpose, 'increment');
    assert.equal(r.applicant.name, 'Ali Akhtar');
    assert.equal(r.applicant.designation, 'In-charge Student Affairs');
    assert.equal(r.amount, 0, 'no amount may be invented from service years');
    assert.equal(r.serviceYears, 4);
    assert.equal(r.lastIncrementYears, 2.5);
    assert.equal(r.applicationDate, '23 December 2026');
    assert.equal(r.subject, 'Annual Increment in Salary — Mr. Ali Akhtar, In-charge Student Affairs');
    const c = MSM.composeIncrementText(r.applicant, r.currentSalary, r.incrementAmount, r.effectiveMonth, r.annualIncrement,
      { serviceYears: r.serviceYears, lastIncrementYears: r.lastIncrementYears, applicationDate: r.applicationDate });
    assert.match(c.point1, /application dated 23 December 2026 \(copy attached\)/);
    assert.match(c.point1, /serving the institution for the last four years/);
    assert.match(c.point1, /last salary increment was granted about two and a half years ago/);
    assert.match(c.point1, /reasonable increment in his salary is proposed/);
    assert.match(c.point2, /grant of a reasonable annual increment in the salary of Mr\. Ali Akhtar, In-charge Student Affairs, with effect from the date of approval/);
    const all = [c.subject, c.point1, c.point2, c.detailPoints.join(' ')].join(' ');
    assert.ok(!/Rs\.|sum of|above-mentioned amount|further payment/i.test(all),
      'amount-less sheet must contain no Rs. anywhere: ' + all);
  }
  // Amount-less designation change: no Rs. anywhere either.
  {
    const r = parse('Promotion Ali Akhtar Lecturer to Assistant Professor');
    assert.equal(r.purpose, 'promotion');
    const c = MSM.composePromotionText(r.applicant, r.newDesignation, r.newSalary, r.effectiveMonth);
    const all = [c.subject, c.point1, c.point2, c.detailPoints.join(' ')].join(' ');
    assert.ok(!/Rs\./.test(all), 'amount-less promotion must contain no Rs.: ' + all);
  }
  // Payment types KEEP the sum-of-Rs point 1, with the right amount.
  {
    const loan = MSM.composeGrantText('loan', 50000, { title: 'Mr.', name: 'Talha Islam', designation: 'Director Finance' }, null);
    assert.match(loan.point1, /^A sum of Rs\. 50,000\/- is required/);
    assert.equal(MSM.composePoint1(45000, 'for the payment of the electricity bill'),
      'A sum of Rs. 45,000/- is required for the payment of the electricity bill.');
    // Approval line carries the real amount AND the purpose.
    assert.equal(MSM.composePoint2(45000, 'payment of electricity bill for the month of November 2026'),
      'In view of the above, it is therefore requested that a sum of Rs. 45,000/- may kindly be approved for payment of electricity bill for the month of November 2026.');
    assert.match(loan.point2, /grant of a loan of Rs\. 50,000\/- to Mr\. Talha Islam, Director Finance/);
    assert.ok(!/above-mentioned amount|further payment/i.test(loan.point2));
  }
  // No amount anywhere: no sum, no above-mentioned amount.
  {
    assert.ok(!/sum of|above-mentioned amount/i.test(MSM.composePoint1(0, 'for the payment of the electricity bill')));
    assert.ok(!/sum of|above-mentioned amount/i.test(MSM.composePoint2(0, 'payment of electricity bill')));
    assert.ok(!/above-mentioned amount/i.test(MSM.composePoint2(0, '')));
  }
}

/* ---------- 3) Updater state machine ---------- */
class FakeUpdater extends EventEmitter {
  constructor() {
    super();
    this.nextInfo = null;
    this.failCheck = false;
    this.failDownload = false;
    this.installArgs = null;
  }
  async checkForUpdates() {
    this.emit('checking-for-update');
    if (this.failCheck) throw new Error('net::ERR_INTERNET_DISCONNECTED');
    const info = this.nextInfo;
    if (info && isNewerVersion('1.3.0', info.version)) this.emit('update-available', info);
    else this.emit('update-not-available', info || { version: '1.3.0' });
    return { updateInfo: info };
  }
  async downloadUpdate() {
    if (this.failDownload) throw new Error('download failed');
    this.emit('download-progress', { percent: 42 });
    this.emit('download-progress', { percent: 100 });
    this.emit('update-downloaded', { version: this.nextInfo.version });
    return ['installer.exe'];
  }
  quitAndInstall(isSilent, isForceRunAfter) {
    this.installArgs = [isSilent, isForceRunAfter];
  }
}

async function updaterTests() {
  assert.equal(compareVersions('1.3.0', '1.2.0'), 1);
  assert.equal(compareVersions('1.3.0', '1.3.0'), 0);
  assert.equal(compareVersions('1.2.9', '1.3.0'), -1);
  assert.equal(isNewerVersion('1.3.0', '1.3.1'), true);
  assert.equal(isNewerVersion('1.3.0', '1.3.0'), false);

  const quiet = { info() {}, warn() {}, error() {} };

  // Newer version -> prompt state, progress, downloaded, silent install.
  {
    const fake = new FakeUpdater();
    fake.nextInfo = { version: '1.4.0' };
    const sent = [];
    const c = createUpdateController({
      autoUpdater: fake, currentVersion: '1.3.0', supported: true,
      send: (s) => sent.push(s), logger: quiet
    });
    assert.equal(fake.autoDownload, false);
    assert.equal(fake.autoInstallOnAppQuit, false);
    assert.equal(fake.disableDifferentialDownload, true);
    let st = await c.checkForUpdates(false);
    assert.equal(st.status, 'available');
    assert.equal(st.availableVersion, '1.4.0');
    st = await c.downloadUpdate();
    assert.equal(st.status, 'downloaded');
    assert.ok(sent.some((s) => s.status === 'downloading' && s.percent === 42), 'progress sent');
    assert.equal(c.installUpdate(), true);
    assert.deepEqual(fake.installArgs, [true, true], 'silent install + force run');
  }

  // Same version -> no prompt.
  {
    const fake = new FakeUpdater();
    fake.nextInfo = { version: '1.3.0' };
    const c = createUpdateController({
      autoUpdater: fake, currentVersion: '1.3.0', supported: true, send() {}, logger: quiet
    });
    const st = await c.checkForUpdates(true);
    assert.equal(st.status, 'not-available');
    assert.equal(st.availableVersion, null);
  }

  // Network failure at startup -> error state, app remains usable.
  {
    const fake = new FakeUpdater();
    fake.failCheck = true;
    const c = createUpdateController({
      autoUpdater: fake, currentVersion: '1.3.0', supported: true, send() {}, logger: quiet
    });
    const st = await c.checkForUpdates(false);
    assert.equal(st.status, 'error');
    assert.match(st.message, /normal chal raha hai/);
  }

  // Unsupported copy -> clear reason, no crash.
  {
    const c = createUpdateController({
      autoUpdater: null, currentVersion: '1.3.0', supported: false,
      unsupportedReason: 'Auto-update installed version mein chalega.', send() {}, logger: quiet
    });
    const st = await c.checkForUpdates(true);
    assert.equal(st.status, 'unsupported');
  }
}

(async () => {
  let passed = 0;
  for (const t of core) {
    t.fn();
    passed += 1;
    console.log('ok core ' + passed + '/42 - ' + t.name);
  }
  let matrixPassed = 0;
  for (const [line, expectedCat, expectedAmount] of matrix) {
    const r = parse(line);
    assert.equal(r.cat, expectedCat, line + ' category');
    assert.equal(r.amount, expectedAmount, line + ' amount');
    assert.ok(r.subject && r.subject.length > 8, line + ' subject');
    assertEnglishSheet(r, line);
    matrixPassed += 1;
  }
  console.log('ok category matrix ' + matrixPassed + '/46');
  combinedTests();
  console.log('ok combined bills (two bills one line — both covered, CCTV category)');
  incrementTests();
  console.log('ok increment/revision/promotion (type-specific point 1, no sum of Rs, no above-mentioned amount)');
  await updaterTests();
  console.log('ok updater state machine (newer / same / offline / unsupported / progress / silent install)');
  console.log('ALL TESTS PASS: core 42/42, category matrix 46/46, updater OK');
})().catch((error) => {
  console.error('TEST FAILURE:', error && error.stack ? error.stack : error);
  process.exit(1);
});
