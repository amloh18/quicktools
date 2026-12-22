/* ============================================================
   QuickDoc tools — data layer: helpers, seed workspace, schemas
   ============================================================ */
'use strict';

const APP = {
  name: 'QuikTools',
  shortName: 'QuikTools',
  version: 2,
  storage: 'quickdoc-workspace-v1',
  legacyStorage: 'ream-workspace-v2',
  legacy: 'payslip-studio-v1',
  sessions: 'quickdoc-sessions-v1',
  legacySessions: 'ream-sessions-v2',
};

/* ---------------- misc ---------------- */
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const num = (v) => {
  const n = parseFloat(String(v ?? '').replace(/[^0-9.\-]/g, ''));
  return Number.isFinite(n) ? n : 0;
};
const round2 = (n) => Math.round(num(n) * 100) / 100;
const fmt = (n) => round2(n).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const money = (n) => (round2(n) ? fmt(n) : '–');
const intFmt = (n) => Math.round(num(n)).toLocaleString('en-IN');
const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const pad = (n, w = 2) => String(n).padStart(w, '0');
const uid = (prefix = 'id') => prefix + '_' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);

/* ---------------- amount in words (Indian) ---------------- */
const ONES = ['', 'One', 'Two', 'Three', 'Four', 'Five', 'Six', 'Seven', 'Eight', 'Nine', 'Ten',
  'Eleven', 'Twelve', 'Thirteen', 'Fourteen', 'Fifteen', 'Sixteen', 'Seventeen', 'Eighteen', 'Nineteen'];
const TENS = ['', '', 'Twenty', 'Thirty', 'Forty', 'Fifty', 'Sixty', 'Seventy', 'Eighty', 'Ninety'];

function two(n) {
  if (n < 20) return ONES[n];
  return TENS[Math.floor(n / 10)] + (n % 10 ? ' ' + ONES[n % 10] : '');
}
function three(n) {
  let s = '';
  if (n > 99) {
    s += ONES[Math.floor(n / 100)] + ' Hundred';
    n %= 100;
    if (n) s += ' ';
  }
  if (n) s += two(n);
  return s;
}
function wordsInt(n) {
  n = Math.floor(Math.abs(num(n)));
  if (n === 0) return 'Zero';
  let out = '';
  const cr = Math.floor(n / 10000000); n %= 10000000;
  const lk = Math.floor(n / 100000); n %= 100000;
  const th = Math.floor(n / 1000); n %= 1000;
  if (cr) out += wordsInt(cr) + ' Crore ';
  if (lk) out += two(lk) + ' Lakh ';
  if (th) out += two(th) + ' Thousand ';
  if (n) out += three(n);
  return out.trim();
}
function inWords(amount) {
  const negative = num(amount) < 0;
  const value = Math.abs(round2(amount));
  const rupees = Math.floor(value);
  const paise = Math.round((value - rupees) * 100);
  let s = 'Rupees ' + wordsInt(rupees);
  if (paise) s += ' and ' + two(paise) + ' Paise';
  return (negative ? 'Minus ' : '') + s + ' Only';
}

/* ---------------- dates ---------------- */
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December'];
const MONTHS_SHORT = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const MONTHS_TITLE = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};
const validISO = (s) => /^\d{4}-\d{2}-\d{2}$/.test(String(s || '')) && !isNaN(new Date(s).getTime());

function fmtDate(iso, style = 'long') {
  if (!validISO(iso)) return iso ? String(iso) : '';
  const [y, m, d] = String(iso).split('-').map(Number);
  if (style === 'short') return `${pad(d)}-${pad(m)}-${y}`;
  if (style === 'slash') return `${pad(d)}/${pad(m)}/${y}`;
  if (style === 'dmy') return `${pad(d)} ${MONTHS_TITLE[m - 1]} ${y}`;
  return `${pad(d)} ${MONTHS_LONG[m - 1]} ${y}`;
}

const parseKey = (key) => {
  const [y, m] = String(key || '').split('-').map(Number);
  return { y, m };
};
const daysInMonth = (key) => {
  const { y, m } = parseKey(key);
  return y && m ? new Date(y, m, 0).getDate() : 30;
};
const monthLabel = (key) => {
  const { y, m } = parseKey(key);
  return y && m ? `${MONTHS_LONG[m - 1]} ${y}` : '';
};
const monthShort = (key) => {
  const { y, m } = parseKey(key);
  return y && m ? `${MONTHS_SHORT[m - 1]}-${y}` : '';
};
function keyOf(y, mIndex0) {
  const d = new Date(y, mIndex0, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}
const shiftKey = (key, delta) => {
  const { y, m } = parseKey(key);
  return keyOf(y, m - 1 + delta);
};
const currentKey = () => keyOf(new Date().getFullYear(), new Date().getMonth());
const yearOf = (iso) => (validISO(iso) ? String(iso).slice(0, 4) : '');

/* ============================================================
   Seed workspace
   ============================================================ */
const DEFAULT_BRAND = () => ({
  name: 'NORTHWIND DESIGN CO.',
  shortName: 'Northwind',
  tagline: 'Brand, product & document design',
  address: '14, Ashram Road, Ahmedabad - 380009, Gujarat, India',
  city: 'Ahmedabad',
  phone: '+91 79 4000 2090',
  email: 'hello@northwind.design',
  website: 'www.northwind.design',
  cin: '',
  gstin: '24AABCN4821M1Z6',
  logo: '',
  signature: '',
  stamp: '',
  accent: '#14315c',
  signatoryName: 'AVERY CHEN',
  signatoryRole: 'Studio lead',
  footerNote: '',
  footerStyle: 'rule',
  footerAlign: 'split',
  footerShowIds: true,
  footerShowContact: true,
  footerShowAddress: true,
  sealText: 'NORTHWIND DESIGN CO.',
  letterhead: 'classic',
  useBrandLetterhead: true,
});

const SEED_TEAM = () => ([
  {
    id: 'emp_mira', name: 'MIRA PATEL', code: 'NW-104', designation: 'Senior Designer',
    department: 'Design', employmentType: 'Full time', doj: '2021-04-12', dol: '', guardian: '',
    location: 'Ahmedabad', band: 'L2', reportingTo: 'Studio lead',
    pan: 'AKPPM4821L', pfNo: 'GJAHD14061430000020904', pfUan: '101351067902', esiNo: '2613654198',
    bankName: 'HDFC Bank', bankAccount: 'XXXXX4417', ifsc: 'HDFC0000123',
    email: 'mira.patel@northwind.design', phone: '+91 98250 44117',
  },
  {
    id: 'emp_jon', name: 'JON BELL', code: 'NW-118', designation: 'Operations Manager',
    department: 'Operations', employmentType: 'Full time', doj: '2020-06-08', dol: '', guardian: '',
    location: 'Ahmedabad', band: 'L3', reportingTo: 'Studio lead',
    pan: 'BQRPB7734K', pfNo: 'GJAHD14061430000021017', pfUan: '101351068114', esiNo: '2613654210',
    bankName: 'ICICI Bank', bankAccount: 'XXXXX9028', ifsc: 'ICIC0000456',
    email: 'jon.bell@northwind.design', phone: '+91 99043 22840',
  },
]);

const DEFAULT_EARNINGS = () => ([
  { label: 'Basic Pay', amount: 24649 },
  { label: 'House Rent Allowance', amount: 4500 },
  { label: 'Standard Allowance', amount: 5400 },
  { label: 'Conveyance', amount: 1600 },
  { label: 'Special Allowance', amount: 2000 },
]);
const DEFAULT_DEDUCTIONS = () => ([
  { label: 'Provident Fund', amount: 1800 },
  { label: 'Profession Tax', amount: 200 },
  { label: 'ESI', amount: 0 },
]);

function makePayslipDoc(empId, period, over = {}) {
  const dim = daysInMonth(period);
  return {
    id: uid('doc'), type: 'payslip', employeeId: empId,
    refNo: '', date: todayISO(), place: '', subject: '',
    period,
    days: { inMonth: dim, paid: dim, worked: dim, lop: 0 },
    earnings: DEFAULT_EARNINGS(),
    deductions: DEFAULT_DEDUCTIONS(),
    body: '', note: '',
    template: 'classic',
    paper: 'a4',
    showHeader: true,
    showFooter: true,
    fields: {},
    meta: { title: '', author: '', subject: '', keywords: '' },
    annexures: [],
    stamps: [],
    createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(),
    ...over,
  };
}

function seedWorkspace() {
  const brand = DEFAULT_BRAND();
  const team = SEED_TEAM();
  return {
    v: APP.version,
    mode: 'company',
    brand,
    team,
    stamps: [],
    activeStampId: '',
    docs: [],
    activeDocId: '',
    packs: [],
    prefs: { dateStyle: 'long', showZero: true, autoRef: true, stampSeeded: false },
    updatedAt: new Date().toISOString(),
  };
}

/* ============================================================
   Document type definitions
   ============================================================ */
/* paper finishes applied over a rendered document (see effects.css) */
const EFFECTS = [
  { id: 'photocopy', label: 'Photocopied', hint: 'Toner grey, hard contrast and speckled edges.' },
  { id: 'old', label: 'Aged', hint: 'Sepia paper, foxing spots and a dark rim.' },
  { id: 'wet', label: 'Water damaged', hint: 'Damp blotches, tide marks and cool paper.' },
  { id: 'coffee', label: 'Coffee ring', hint: 'A dried cup ring on a lightly brewed page.' },
  { id: 'creased', label: 'Creased', hint: 'Folded in three with soft crease shadows.' },
  { id: 'fax', label: 'Fax', hint: 'Harsh black and white with thermal banding.' },
  { id: 'carbon', label: 'Carbon copy', hint: 'Blue carbon ink on thin copy paper.' },
  { id: 'faded', label: 'Sun-faded', hint: 'Bleached ink and a washed-out edge.' },
  { id: 'smudge', label: 'Ink smudged', hint: 'Roller smears and blurred ink.' },
  { id: 'worn', label: 'Worn edges', hint: 'Rubbed brown edges and a dog-eared corner.' },
];
const effectById = (id) => EFFECTS.find((e) => e.id === id) || null;

/* paper formats a document can be issued on (see styles.css) */
const PAPERS = {
  a4: { label: 'A4', short: 'A4', note: '210 × 297 mm', zoom: 1, css: 'A4', mm: [210, 297] },
  letter: { label: 'US Letter', short: 'Letter', note: '8.5 × 11 in', zoom: .94, css: 'letter', mm: [215.9, 279.4] },
  legal: { label: 'US Legal', short: 'Legal', note: '8.5 × 14 in', zoom: 1, css: 'legal', mm: [215.9, 355.6] },
  a3: { label: 'A3', short: 'A3', note: '297 × 420 mm', zoom: 1.413, css: 'A3', mm: [297, 420] },
  a5: { label: 'A5', short: 'A5', note: '148 × 210 mm', zoom: .704, css: 'A5', mm: [148, 210] },
  b5: { label: 'B5', short: 'B5', note: '176 × 250 mm', zoom: .8375, css: 'B5', mm: [176, 250] },
  tabloid: { label: 'Tabloid', short: '11×17', note: '279 × 432 mm', zoom: 1.33, css: 'tabloid', mm: [279.4, 431.8] },
};
const paperOptions = (current) => Object.entries(PAPERS)
  .map(([id, p]) => `<option value="${id}" ${id === current ? 'selected' : ''}>${esc(p.label)} — ${esc(p.note)}</option>`)
  .join('');

const GROUPS = [
  { id: 'payroll', label: 'Payroll', note: 'Salary documentation, monthly and on demand.' },
  { id: 'letters', label: 'Employment letters', note: 'The paperwork of someone starting, staying or leaving.' },
  { id: 'certificates', label: 'Certificates', note: 'Proof of employment, income and standing.' },
  { id: 'academics', label: 'Academics', note: 'Marksheets and degrees for training or education wings.' },
  { id: 'tools', label: 'Tools', note: 'Everything else in the document workflow.' },
];

const DOC_TYPES = {
  /* ---------------- payroll ---------------- */
  payslip: {
    label: 'Payslip', group: 'payroll', layout: 'payslip', icon: '₹', prefix: 'PS',
    desc: 'Monthly salary statement with earnings, deductions and net pay in five Indian layouts.',
    batch: true, bulkMonths: true,
    subject: 'Payslip',
    fields: [
      { k: 'paymentMode', label: 'Payment mode', type: 'select', options: ['Bank transfer', 'NEFT', 'IMPS', 'Cheque', 'Cash'], def: 'Bank transfer' },
      { k: 'paymentDate', label: 'Payment date', type: 'date' },
    ],
    body: '',
  },

  /* ---------------- letters ---------------- */
  joining: {
    label: 'Joining Letter', group: 'letters', layout: 'letter', icon: '✉', prefix: 'JNL',
    desc: 'Appointment letter with reporting, location, CTC and probation terms.',
    subject: 'Letter of Appointment',
    fields: [
      { k: 'joiningDate', label: 'Joining date', type: 'date' },
      { k: 'reportingTo', label: 'Reporting to', ph: 'Head of Engineering' },
      { k: 'workLocation', label: 'Work location', def: '{{location}}' },
      { k: 'ctc', label: 'Annual CTC', ph: '₹6,50,000' },
      { k: 'probation', label: 'Probation', ph: '6 months' },
    ],
    body: `Dear {{name}},

With reference to your discussions with our team, we are pleased to appoint you as {{designation}} in the {{department}} team at {{company}}, with effect from {{joiningDate}}. You will report to {{reportingTo}} and will be based at {{workLocation}}.

Your annual cost to company will be {{ctc}}, inclusive of all allowances and subject to statutory deductions. You will be on probation for {{probation}}, during which either party may terminate the employment by giving fifteen days' written notice.

Please carry the following on your first day: proof of identity and address, your PAN card, bank account details, educational certificates, and the relieving letter from your previous employer.

We look forward to working with you.`,
  },

  relieving: {
    label: 'Relieving Letter', group: 'letters', layout: 'letter', icon: '⎋', prefix: 'REL',
    desc: 'Confirms the last working day and that duties have been handed over.',
    subject: 'Relieving Letter',
    fields: [
      { k: 'lastWorkingDay', label: 'Last working day', type: 'date' },
      { k: 'resignationDate', label: 'Resignation date', type: 'date' },
      { k: 'noticeServed', label: 'Notice period served', ph: '60 days' },
    ],
    body: `Dear {{name}},

This has reference to your resignation dated {{resignationDate}} and the notice period of {{noticeServed}} served by you.

We confirm that you have been relieved of your duties as {{designation}} at {{company}} at the close of business on {{lastWorkingDay}}. Your no-dues clearance has been completed and full and final settlement will be processed in accordance with company policy.

We thank you for your contribution during your tenure from {{doj}} to {{lastWorkingDay}} and wish you success in your future endeavours.

This letter is issued at your request for your records.`,
  },

  experience: {
    label: 'Experience Letter', group: 'letters', layout: 'letter', icon: '★', prefix: 'EXP',
    desc: 'Certifies designation, tenure and conduct at the end of employment.',
    subject: 'Certificate of Experience',
    fields: [
      { k: 'lastWorkingDay', label: 'Last working day', type: 'date' },
      { k: 'conduct', label: 'Conduct remark', def: 'sincere, diligent and professional' },
    ],
    body: `To Whom It May Concern,

This is to certify that {{name}} was employed with {{company}} as {{designation}} in the {{department}} department from {{doj}} to {{lastWorkingDay}}.

During this period, {{name}} was found to be {{conduct}}. Their responsibilities included day-to-day execution of departmental work, coordination with internal teams, and adherence to the company's quality and compliance standards.

We wish {{name}} continued success in all future endeavours.`,
  },

  termination: {
    label: 'Termination Letter', group: 'letters', layout: 'letter', icon: '⊘', prefix: 'TRM',
    desc: 'Records the end of employment, the effective date and the settlement terms.',
    subject: 'Termination of Employment',
    fields: [
      { k: 'effectiveDate', label: 'Effective date', type: 'date' },
      { k: 'reason', label: 'Stated reason', def: 'continued non-performance despite review' },
      { k: 'noticePay', label: 'Notice pay / settlement', def: 'as per the appointment letter' },
    ],
    body: `Dear {{name}},

Please refer to the discussions held with you regarding your performance and the review process concluded on {{date}}.

In accordance with the terms of your appointment letter dated {{doj}}, and on account of {{reason}}, your employment with {{company}} stands terminated with effect from {{effectiveDate}}.

Your full and final settlement, including salary up to the effective date and leave encashment where applicable, will be processed within thirty days, less notice pay and other recoveries {{noticePay}}. You are requested to return all company property, access cards and confidential material in your possession.

This letter is issued in accordance with the applicable company policy and the laws of India.`,
  },

  /* ---------------- certificates ---------------- */
  employmentCertificate: {
    label: 'Employment Certificate', group: 'certificates', layout: 'certificate', icon: '❖', prefix: 'EMP',
    desc: 'Confirms current employment, designation and date of joining.',
    subject: 'Certificate of Employment',
    fields: [
      { k: 'purpose', label: 'Purpose', def: 'for official records' },
      { k: 'employmentStatus', label: 'Status', type: 'select', options: ['Currently employed', 'Employed on contract', 'Former employee'], def: 'Currently employed' },
    ],
    body: `This is to certify that {{name}}, holding employee code {{code}}, is {{employmentStatusLower}} with {{company}} as {{designation}} in the {{department}} department, having joined on {{doj}}.

This certificate is issued at the request of the employee {{purpose}}.`,
  },

  bonafide: {
    label: 'Bonafide Certificate', group: 'certificates', layout: 'certificate', icon: '✧', prefix: 'BNF',
    desc: 'Confirms that a named person is a genuine employee or student of the organisation.',
    subject: 'Bonafide Certificate',
    fields: [
      { k: 'guardian', label: 'Parent / guardian name', ph: 'e.g. Suresh Banerjee' },
      { k: 'purpose', label: 'Purpose', def: 'for submission to the concerned authority' },
    ],
    body: `This is to certify that {{name}}${''}, {{guardianLine}}is a bonafide {{bonafideRole}} of {{company}} bearing employee code {{code}}, associated with the {{department}} department since {{doj}}.

This certificate is issued on request {{purpose}}.`,
  },

  salaryCertificate: {
    label: 'Salary Certificate', group: 'certificates', layout: 'certificate', icon: '₹', prefix: 'SAL',
    desc: 'Declares monthly gross, net and annual CTC for loans, visas or schools.',
    subject: 'Salary Certificate',
    salary: true,
    fields: [
      { k: 'monthlyGross', label: 'Monthly gross', type: 'number', def: 38149 },
      { k: 'monthlyNet', label: 'Monthly net (take home)', type: 'number', def: 36149 },
      { k: 'annualCTC', label: 'Annual CTC', type: 'number', def: 457788 },
      { k: 'purpose', label: 'Purpose', def: 'for a home loan application' },
      { k: 'bankName', label: 'Salary account bank', def: '{{bankName}}' },
    ],
    body: `This is to certify that {{name}}, employee code {{code}}, is employed with {{company}} as {{designation}} since {{doj}} and is currently drawing the following salary.

This certificate is issued at the request of the employee {{purpose}} and does not constitute any guarantee of continued employment.`,
  },

  /* ---------------- academics ---------------- */
  marksheet: {
    label: 'Marksheet', group: 'academics', layout: 'marksheet', icon: '▦', prefix: 'MRK',
    desc: 'Subject-wise marks with totals, percentage, grade and result.',
    rows: 'subjects', paper: 'a5',
    subject: 'Statement of Marks',
    fields: [
      { k: 'examName', label: 'Examination', def: 'Annual Examination' },
      { k: 'session', label: 'Session', ph: '2025-26' },
      { k: 'rollNo', label: 'Roll number', ph: 'e.g. 24CS1042' },
      { k: 'course', label: 'Course / class', def: '{{department}}' },
      { k: 'institution', label: 'Institution name', def: '{{company}}' },
    ],
    body: '',
  },

  degree: {
    label: 'Degree Certificate', group: 'academics', layout: 'degree', icon: '♛', prefix: 'DEG',
    desc: 'Formal degree award certificate with seal and signatures.',
    subject: 'Certificate of Degree',
    fields: [
      { k: 'degreeName', label: 'Degree', def: 'Bachelor of Technology' },
      { k: 'branch', label: 'Branch / specialisation', def: 'Computer Science & Engineering' },
      { k: 'honours', label: 'Honours / distinction', ph: 'First Class with Distinction' },
      { k: 'year', label: 'Year of award', ph: '2026' },
      { k: 'rollNo', label: 'Roll / registration no', ph: 'e.g. 20CS1042' },
      { k: 'institution', label: 'Institution name', def: '{{company}}' },
      { k: 'secondSignatory', label: 'Second signatory', def: 'REGISTRAR' },
    ],
    body: '',
  },
};

/* Custom documents built by the Universal Document Engine (not shown in the catalogue grid). */
DOC_TYPES.custom = { label: 'Custom document', layout: 'letter', fields: [], body: '', subject: '' };

const TYPE_ORDER = ['payslip', 'joining', 'relieving', 'experience', 'termination',
  'employmentCertificate', 'bonafide', 'salaryCertificate', 'marksheet', 'degree'];

const typeDef = (type) => DOC_TYPES[type] || DOC_TYPES.payslip;
const docLabel = (doc) => (doc && doc.subject) || typeDef(doc && doc.type).label;

/* most documents print on A4; a marksheet is issued on A5 */
const defaultPaper = (type) => typeDef(type).paper || 'a4';
const docPaper = (doc) => {
  const key = doc && doc.paper;
  return PAPERS[key] ? key : defaultPaper(doc && doc.type);
};

function defaultFields(type) {
  const out = {};
  (typeDef(type).fields || []).forEach((f) => {
    if (f.def !== undefined) out[f.k] = f.def;
    else if (f.type === 'number') out[f.k] = 0;
    else out[f.k] = '';
  });
  return out;
}

function defaultSubjectRows() {
  return [
    { subject: 'Mathematics', max: 100, obtained: 88, grade: '' },
    { subject: 'Physics', max: 100, obtained: 79, grade: '' },
    { subject: 'Chemistry', max: 100, obtained: 82, grade: '' },
    { subject: 'English', max: 100, obtained: 74, grade: '' },
    { subject: 'Computer Science', max: 100, obtained: 93, grade: '' },
  ];
}

function defaultCvData() {
  return {
    education: [
      {
        title: 'BA Hons English, Worcester College, University Of Oxford',
        period: '2018-2021',
        details: '- First year exam results: 2.1 (65% average)',
      },
      {
        title: "St John's School, Milton Keynes",
        period: '2016-2018',
        details: "A Levels: French A*, English A*, Chemistry A, Geography A\nGCSEs: 9x A*, 3 A, 1 B including A* in English and Maths\n- Awarded School Prize for A-Level results and Smith Prize for 'Contribution to School Life'",
      },
    ],
    experience: [
      {
        title: 'Worcester College Wind Ensemble, Marketing Officer',
        period: '2020-ongoing',
        bullets: 'Responsible for promoting termly college concerts using social media and printed material\nOrganised online events during lockdown period\nManage ticket sales, successfully increasing audience numbers by 30% in the first term',
      },
      {
        title: 'WWOOF, Organic Farm In Haute Vienne, France, Volunteer (Summer)',
        period: '2016-2018',
        bullets: 'Independently planned and organised two months work in France\nImproved to near-fluent French, while learning organic food production chain processes\nDeveloped good working relationships with 22 colleagues from 12 countries',
      },
      {
        title: 'Student Consultancy, Team Leader, Oxford University',
        period: '2014-2016',
        bullets: 'Led a team of five students to develop marketing strategy for local start-up\nDesigned and executed paper and phone surveys, engaging 250 participants\nPresented recommendations to client; all implemented within 3 months and delivering 20% increase in sales within 6 months',
      },
      {
        title: 'Red Lion Hotel, Newport Pagnell, Waitress (Part-Time Summer Work)',
        period: '2010-2012',
        bullets: 'Provided professional, courteous dinner service in busy gastro-pub with 80 covers\nMaintained positivity and good working relationships in high-pressure service environment',
      },
      {
        title: 'EGM Analysis, Market Research Assistant (1-Month Internship)',
        period: '2012-2014',
        bullets: 'Responsible for producing eight data tables summarising previous field activities using SPSS\nPresented daily key data summary to four senior managers, with a colleague\nDeveloped knowledge and interest in marketing and consumer goods',
      },
    ],
    skills: [
      { label: 'Languages', value: 'Bilingual Punjabi and English; French - near-fluent; German - conversational' },
      { label: 'IT', value: 'Advanced proficiency in Excel, WordPress, InDesign' },
      { label: 'Music', value: 'Lead clarinettist in Milton Keynes Youth Band; member of National Youth Orchestra' },
      { label: 'Sport', value: 'College football team, training twice a week' },
      { label: 'Travel', value: 'Extensive travel throughout Europe, including organising work placement in France' },
    ],
  };
}

function makeDoc(type, employeeId, over = {}) {
  const base = {
    id: uid('doc'),
    type,
    employeeId,
    refNo: '',
    date: todayISO(),
    place: '',
    subject: typeDef(type).subject || '',
    body: typeDef(type).body || '',
    paper: defaultPaper(type),
    showHeader: true,
    showFooter: true,
    fields: defaultFields(type),
    rows: typeDef(type).rows === 'subjects' ? defaultSubjectRows() : [],
    ...(type === 'cv' ? { cv: defaultCvData() } : {}),
    meta: { title: '', author: '', subject: '', keywords: '' },
    annexures: [],
    stamps: [],
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  };
  if (type === 'payslip') {
    const period = currentKey();
    return { ...makePayslipDoc(employeeId, period), ...base, ...over, type: 'payslip', earnings: DEFAULT_EARNINGS(), deductions: DEFAULT_DEDUCTIONS(), days: { inMonth: daysInMonth(period), paid: daysInMonth(period), worked: daysInMonth(period), lop: 0 }, period };
  }
  return { ...base, ...over, type, fields: { ...base.fields, ...(over.fields || {}) } };
}

/* ============================================================
   Tokens — the text engine behind every letter
   ============================================================ */
function tokensFor(ws, doc, emp) {
  const b = ws.brand || {};
  const e = emp || {};
  const f = doc.fields || {};
  const isIndividual = ws.mode === 'individual';
  const company = isIndividual ? (b.name || e.name || '') : (b.name || '');
  const map = {
    company,
    companyShort: b.shortName || company,
    tagline: b.tagline || '',
    address: b.address || '',
    city: b.city || '',
    phone: b.phone || '',
    email: b.email || '',
    website: b.website || '',
    cin: b.cin || '',
    gstin: b.gstin || '',
    companyEmail: b.email || '',
    signatory: b.signatoryName || '',
    signatoryRole: b.signatoryRole || '',
    name: e.name || '',
    firstName: (e.name || '').split(/\s+/)[0] || '',
    designation: e.designation || '',
    department: e.department || '',
    code: e.code || '',
    doj: fmtDate(e.doj),
    dol: fmtDate(e.dol),
    pan: e.pan || '',
    pfNo: e.pfNo || '',
    pfUan: e.pfUan || '',
    esiNo: e.esiNo || '',
    bankName: e.bankName || '',
    bankAccount: e.bankAccount || '',
    ifsc: e.ifsc || '',
    location: e.location || '',
    band: e.band || '',
    reportingTo: e.reportingTo || '',
    employeeEmail: e.email || '',
    employeePhone: e.phone || '',
    guardian: e.guardian || '',
    date: fmtDate(doc.date),
    dateShort: fmtDate(doc.date, 'short'),
    place: doc.place || b.city || '',
    ref: doc.refNo || '',
    period: doc.period ? monthLabel(doc.period) : '',
    year: yearOf(doc.date) || String(new Date().getFullYear()),
    title: doc.subject || typeDef(doc.type).label,
    annualCTC: doc.type === 'salaryCertificate' ? intFmt(f.annualCTC) : '',
    monthlyGross: doc.type === 'salaryCertificate' ? fmt(f.monthlyGross) : '',
    monthlyNet: doc.type === 'salaryCertificate' ? fmt(f.monthlyNet) : '',
  };
  const fieldTypes = new Map((typeDef(doc.type).fields || []).map((x) => [x.k, x.type]));
  Object.keys(f).forEach((k) => {
    const value = fieldTypes.get(k) === 'date' ? fmtDate(f[k]) : f[k];
    /* a filled field may override a roster token (e.g. reporting line on one letter) */
    if (k in map) {
      if (f[k] !== '' && f[k] !== null && f[k] !== undefined) map[k] = value;
      return;
    }
    map[k] = value;
  });

  // field values may themselves be tokens ("{{location}}"); resolve them in place
  for (let pass = 0; pass < 5; pass++) {
    let changed = false;
    Object.keys(map).forEach((key) => {
      const value = map[key];
      if (typeof value === 'string' && value.includes('{{')) {
        const next = applyTokens(value, map);
        if (next !== value) { map[key] = next; changed = true; }
      }
    });
    if (!changed) break;
  }

  // convenience derived tokens
  map.guardianLine = map.guardian ? `son/daughter of ${map.guardian}, ` : '';
  map.employmentStatusLower = String(map.employmentStatus || 'currently employed').toLowerCase();
  map.bonafideRole = 'employee';
  return map;
}

function applyTokens(text, map) {
  return String(text ?? '').replace(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g, (m, key, offset, whole) => {
    const v = map[key];
    if (v === undefined || v === null) return '';
    let value = String(v);
    /* "Northwind Design Co." + "." should not print as "Co.." */
    if (value.endsWith('.') && whole.charAt(offset + m.length) === '.') value = value.slice(0, -1);
    return value;
  });
}

const tokenList = (doc) => {
  const t = typeDef(doc.type);
  const keys = ['name', 'designation', 'department', 'code', 'doj', 'dol', 'pan', 'company',
    'date', 'place', 'ref', 'reportingTo', 'location', 'bankAccount', 'pfUan'];
  if (t.fields) t.fields.forEach((f) => { if (!keys.includes(f.k)) keys.push(f.k); });
  if (doc.type === 'salaryCertificate') keys.push('monthlyGross', 'monthlyNet', 'annualCTC');
  return keys;
};

/* ============================================================
   Calculations, validation, numbering
   ============================================================ */
function payTotals(doc) {
  const earnings = (doc.earnings || []).reduce((s, r) => s + num(r.amount), 0);
  const deductions = (doc.deductions || []).reduce((s, r) => s + num(r.amount), 0);
  return { earnings: round2(earnings), deductions: round2(deductions), net: round2(earnings - deductions) };
}

function marksTotals(doc) {
  const rows = doc.rows || [];
  const max = rows.reduce((s, r) => s + num(r.max), 0);
  const got = rows.reduce((s, r) => s + num(r.obtained), 0);
  const pct = max ? (got / max) * 100 : 0;
  return { max, got, pct: Math.round(pct * 100) / 100, grade: gradeFor(pct), pass: pct >= 33 };
}

function gradeFor(pct) {
  if (!Number.isFinite(pct)) return '—';
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B+';
  if (pct >= 60) return 'B';
  if (pct >= 50) return 'C';
  if (pct >= 40) return 'D';
  if (pct >= 33) return 'E';
  return 'F';
}

const refPrefix = (doc) => typeDef(doc.type).prefix || 'DOC';

function suggestRef(ws, type) {
  const prefix = typeDef(type).prefix || 'DOC';
  const year = new Date().getFullYear();
  const used = (ws.docs || [])
    .filter((d) => d.type === type && String(d.refNo || '').includes(`/${year}/`))
    .map((d) => parseInt(String(d.refNo).split('/').pop(), 10))
    .filter((n) => Number.isFinite(n));
  const next = (used.length ? Math.max(...used) : 0) + 1;
  return `${prefix}/${year}/${pad(next, 3)}`;
}

function docIssues(ws, doc) {
  const out = [];
  const emp = (doc.employeeData && Object.keys(doc.employeeData).length)
    ? doc.employeeData
    : ws.team.find((e) => e.id === doc.employeeId);
  const t = typeDef(doc.type);
  if (!emp) out.push('No person is attached to this document.');
  else {
    if (!emp.name) out.push('The person has no name yet.');
    if (!emp.code && ['payslip', 'joining', 'relieving', 'experience', 'employmentCertificate', 'bonafide'].includes(doc.type))
      out.push('Employee code is missing — some documents refer to it.');
  }
  if (doc.refNo && (ws.docs || []).some((d) => d.id !== doc.id && d.refNo && d.refNo === doc.refNo))
    out.push(`Reference number ${doc.refNo} is used by another document.`);
  if (!doc.date) out.push('The issue date is empty.');
  if (doc.type === 'payslip') {
    const t2 = payTotals(doc);
    if (!(doc.earnings || []).length) out.push('This payslip has no earnings rows.');
    if (t2.net < 0) out.push('Deductions exceed earnings — net pay is negative.');
    if (num(doc.days.paid) > num(doc.days.inMonth)) out.push('Paid days are more than the days in the month.');
    if (num(doc.days.worked) > num(doc.days.inMonth)) out.push('Days worked are more than the days in the month.');
  }
  if (doc.type === 'marksheet') {
    (doc.rows || []).forEach((r, i) => {
      if (num(r.obtained) > num(r.max) && num(r.max) > 0)
        out.push(`Row ${i + 1} (${r.subject || 'untitled'}): marks obtained exceed maximum.`);
    });
    if (!(doc.rows || []).length) out.push('Add at least one subject row.');
  }
  if (['relieving', 'experience', 'termination'].includes(doc.type)) {
    const from = emp && emp.doj;
    const to = doc.fields.lastWorkingDay || doc.fields.effectiveDate || (emp && emp.dol);
    if (!to) out.push('No last working day is set — the letter will print a blank date.');
    if (from && to && new Date(to) < new Date(from)) out.push('The end date falls before the joining date.');
  }
  if (['joining'].includes(doc.type) && doc.fields.joiningDate && emp && emp.doj &&
      doc.fields.joiningDate !== emp.doj)
    out.push('Joining date on the letter differs from the person’s record.');
  if (['letter', 'memo'].includes(t.layout) && !String(doc.body || '').trim()) out.push('The document body is empty.');
  if (['certificates', 'academics'].includes(t.group) && !String(doc.body || '').trim() && t.layout === 'certificate')
    out.push('The certificate body is empty.');
  if (doc.place === '' && !ws.brand.city) out.push('No place of issue set — it will print blank.');
  return out;
}

function docMeta(ws, doc) {
  const emp = (doc.employeeData && Object.keys(doc.employeeData).length)
    ? doc.employeeData
    : ws.team.find((e) => e.id === doc.employeeId);
  const t = typeDef(doc.type);
  const name = doc.type === 'payslip' ? `${monthLabel(doc.period)} payslip` : t.label;
  const holderName = doc.type === 'cv' && doc.fields && doc.fields.fullName
    ? doc.fields.fullName
    : (emp ? emp.name : ws.brand.name);
  const title = (doc.meta && doc.meta.title) || `${name} — ${holderName}`;
  return {
    title,
    author: (doc.meta && doc.meta.author) || (doc.type === 'cv' ? holderName : ws.brand.name),
    subject: (doc.meta && doc.meta.subject) || `${t.label}${doc.refNo ? ' · ' + doc.refNo : ''}`,
    keywords: (doc.meta && doc.meta.keywords) || [t.label, emp && emp.name, emp && emp.code, doc.period && monthLabel(doc.period), ws.brand.name].filter(Boolean).join(', '),
    creator: 'QuikTools',
  };
}
