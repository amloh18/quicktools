/* ============================================================
   QuickDoc tools — icons and mascot
   Stroke icons drawn inline so there is no sprite, no font and
   no network request. They inherit currentColor everywhere.
   ============================================================ */
'use strict';

const QD_ICON_PATHS = {
  panel: '<rect x="3" y="4" width="18" height="16" rx="2.5"/><path d="M9 4v16"/>',
  home: '<path d="M4 10.6 12 4l8 6.6V20a1 1 0 0 1-1 1h-4.5v-6h-5v6H5a1 1 0 0 1-1-1z"/>',
  grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.8"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.8"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.8"/>',
  docs: '<path d="M7 3.5h6.5L18 8v12.5H7z"/><path d="M13.5 3.5V8H18"/><path d="M9.5 12h6M9.5 15h6M9.5 18h3.5"/>',
  doc: '<path d="M6.5 3.5h7L18 8v12.5H6.5z"/><path d="M13.5 3.5V8H18"/>',
  people: '<circle cx="9" cy="8.5" r="3"/><path d="M3.5 20c0-3 2.5-5.2 5.5-5.2s5.5 2.2 5.5 5.2"/><path d="M16 5.6a3 3 0 0 1 0 5.8"/><path d="M17.2 14.6c2 .7 3.3 2.4 3.3 4.6"/>',
  person: '<circle cx="12" cy="8" r="3.4"/><path d="M5 20c0-3.3 3-5.8 7-5.8s7 2.5 7 5.8"/>',
  brand: '<path d="M4 20h16"/><path d="M6 20V9l6-4.5L18 9v11"/><path d="M10 20v-5h4v5"/>',
  palette: '<path d="M12 3.5a8.5 8.5 0 1 0 0 17c1.4 0 2-.9 2-2 0-1.6 1.1-2.3 2.6-2.3H18a3 3 0 0 0 3-3A8.7 8.7 0 0 0 12 3.5Z"/><circle cx="8" cy="10" r="1"/><circle cx="12" cy="7.5" r="1"/><circle cx="16" cy="10" r="1"/>',
  invoice: '<path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9 8h6M9 11.5h6M9 15h3.5"/>',
  sessions: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  scan: '<path d="M4 8.5V6a2 2 0 0 1 2-2h2.5M20 8.5V6a2 2 0 0 0-2-2h-2.5M4 15.5V18a2 2 0 0 0 2 2h2.5M20 15.5V18a2 2 0 0 1-2 2h-2.5"/><path d="M4 12h16"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  plus: '<path d="M12 5v14M5 12h14"/>',
  minus: '<path d="M5 12h14"/>',
  download: '<path d="M12 4v11"/><path d="m7.5 10.5 4.5 4.5 4.5-4.5"/><path d="M4.5 19.5h15"/>',
  upload: '<path d="M12 20V9"/><path d="m7.5 13.5 4.5-4.5 4.5 4.5"/><path d="M4.5 4.5h15"/>',
  print: '<path d="M7 9V4h10v5"/><rect x="4" y="9" width="16" height="7" rx="2"/><path d="M7 16h10v4H7z"/>',
  image: '<rect x="3.5" y="4.5" width="17" height="15" rx="2"/><circle cx="9" cy="10" r="1.8"/><path d="m4.5 17 5-4.5 4 3.5 3-2.5 3 3"/>',
  pdf: '<path d="M6.5 3.5h7L18 8v12.5H6.5z"/><path d="M13.5 3.5V8H18"/><path d="M9 12h6M9 15.5h4"/>',
  html: '<path d="m8.5 8-4 4 4 4M15.5 8l4 4-4 4"/><path d="M13 5.5 11 18.5"/>',
  close: '<path d="m6 6 12 12M18 6 6 18"/>',
  check: '<path d="m5 12.5 4.5 4.5L19 7.5"/>',
  chevron: '<path d="m6 9.5 6 6 6-6"/>',
  arrowRight: '<path d="M4.5 12h14"/><path d="m13 6.5 5.5 5.5L13 17.5"/>',
  sparkle: '<path d="M12 3.5 13.9 9l5.6 1.9-5.6 1.9L12 18.5l-1.9-5.7L4.5 11l5.6-2z"/><path d="M18.5 16.5l.7 1.8 1.8.7-1.8.7-.7 1.8-.7-1.8-1.8-.7 1.8-.7z"/>',
  layers: '<path d="m12 3.5 8.5 4.5L12 12.5 3.5 8z"/><path d="m3.5 12 8.5 4.5 8.5-4.5"/><path d="m3.5 16 8.5 4.5 8.5-4.5"/>',
  shield: '<path d="M12 3.5 19 6v5.5c0 4.4-2.9 7.6-7 9-4.1-1.4-7-4.6-7-9V6z"/><path d="m9 12 2 2 4-4"/>',
  fingerprint: '<path d="M7 10a5 5 0 0 1 10 0v2"/><path d="M9.3 10a2.7 2.7 0 0 1 5.4 0v3.5c0 2.5-.8 4.6-2.2 6.2"/><path d="M4.8 13.5a10 10 0 0 1 .5-4.6"/><path d="M12 13v3c0 2.6-.7 4.7-2 6.3"/><path d="M16.5 10.8a12 12 0 0 1-.4 5.7"/>',
  cloud: '<path d="M7.5 18.5a4.5 4.5 0 0 1-.4-9A6 6 0 0 1 18.6 11a3.8 3.8 0 0 1-.4 7.5z"/>',
  copy: '<rect x="8" y="8" width="11" height="11" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/>',
  swap: '<path d="M4 8h13"/><path d="m13.5 4.5 3.5 3.5-3.5 3.5"/><path d="M20 16H7"/><path d="m10.5 12.5-3.5 3.5 3.5 3.5"/>',
  trash: '<path d="M4.5 7h15"/><path d="M9.5 7V4.5h5V7"/><path d="M6.5 7l1 12.5h9l1-12.5"/><path d="M10.5 11v5M13.5 11v5"/>',
  search: '<circle cx="11" cy="11" r="6.5"/><path d="m16 16 4.5 4.5"/>',
  chevronLeft: '<path d="m14.5 6-6 6 6 6"/>',
  moon: '<path d="M20 14.5A8.5 8.5 0 0 1 9.5 4 8.5 8.5 0 1 0 20 14.5Z"/>',
  bolt: '<path d="M13 3.5 5.5 13.5H11l-1 7 7.5-10H12z"/>',
  rupee: '<path d="M7 5h10M7 9h10"/><path d="M14 5c0 3.5-2.5 4-6 4l7 9"/>',
  star: '<path d="m12 4 2.4 5.1 5.6.7-4.1 3.9 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.8l5.6-.7z"/>',
  mail: '<rect x="3.5" y="5.5" width="17" height="13" rx="2"/><path d="m4.5 7 7.5 6 7.5-6"/>',
  award: '<circle cx="12" cy="9.5" r="5"/><path d="m8.8 13.8-1.3 6.2 4.5-2.4 4.5 2.4-1.3-6.2"/>',
  grid2: '<path d="M4 4h7v7H4zM13 4h7v7h-7zM4 13h7v7H4zM13 13h7v7h-7z"/>',
  filter: '<path d="M4 5.5h16l-6.2 7.4V20l-3.6-2v-5.1z"/>',
  stamp: '<circle cx="12" cy="11" r="7.5"/><circle cx="12" cy="11" r="4.6"/><path d="M12 6.5v2M12 13.5v2M7.5 11h2M14.5 11h2"/><path d="M7 18.5h10l1.5 2h-13z"/>',
  plane: '<path d="M3.5 11.5 20.5 4l-6 16-3.5-6.5z"/><path d="M11 13.5 20.5 4"/>',
  suitcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.2"/><path d="M9 7.5V5h6v2.5"/><path d="M3.5 12.5h17"/><path d="M12 7.5v12"/>',
  cap: '<path d="m3 10 9-4.5L21 10l-9 4.5z"/><path d="M7 12v4c0 1.7 2.2 3 5 3s5-1.3 5-3v-4"/><path d="M21 10v5"/>',
  globe: '<circle cx="12" cy="12" r="8.5"/><path d="M3.5 12h17"/><path d="M12 3.5c2.5 2.4 3.8 5.4 3.8 8.5S14.5 18.1 12 20.5c-2.5-2.4-3.8-5.4-3.8-8.5S9.5 5.9 12 3.5Z"/>',
  heart: '<path d="M12 20.2S4 15.2 4 9.8C4 7 6.2 5 8.7 5c1.4 0 2.6.7 3.3 1.8C12.7 5.7 14 5 15.3 5 17.8 5 20 7 20 9.8c0 5.4-8 10.4-8 10.4Z"/>',
  clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3 2"/>',
  passport: '<rect x="5" y="3.5" width="14" height="17" rx="2"/><circle cx="12" cy="10" r="3"/><path d="M8 17h8"/>',
  sun: '<circle cx="12" cy="12" r="4.2"/><path d="M12 2.5v2.2M12 19.3v2.2M2.5 12h2.2M19.3 12h2.2M5.2 5.2l1.6 1.6M17.2 17.2l1.6 1.6M18.8 5.2l-1.6 1.6M6.8 17.2l-1.6 1.6"/>',
  briefcase: '<rect x="3.5" y="7.5" width="17" height="12" rx="2.2"/><path d="M9 7.5V5.5h6v2"/><path d="M3.5 12.5h17"/><path d="M10 12.5v2h4v-2"/>',
  pen: '<path d="m4 20 4.4-1.2L19 8.2a2.2 2.2 0 0 0-3.1-3.1L5.3 15.7z"/><path d="m13.8 7.2 3 3"/>',
  comment: '<path d="M4.5 5.5h15v10h-8.6l-4.4 3v-3H4.5z"/><path d="M8 9h8M8 12h5"/>',
  qr: '<rect x="4" y="4" width="6" height="6" rx="1"/><rect x="14" y="4" width="6" height="6" rx="1"/><rect x="4" y="14" width="6" height="6" rx="1"/><path d="M14 14h2.5v2.5H14zM18.5 14H20v2.5M14 18.5v1.5h2.5M18.5 18.5H20V20"/>',
  signature: '<path d="M3.5 16.5c3.2 0 3.5-9 6.2-9 2.2 0 1.4 8-.5 8-1.6 0 .2-6.5 2.8-6.5 2.3 0 .6 6 2.6 6 1.4 0 2-2.2 2.4-3.5"/><path d="M3.5 20.5h17"/>',
  chevronRight: '<path d="m9.5 6 6 6-6 6"/>',
  receipt: '<path d="M6 3.5h12v17l-3-1.8-3 1.8-3-1.8-3 1.8z"/><path d="M9.5 8h5M9.5 11.5h5M9.5 15h3"/>',
  fileText: '<path d="M6.5 3.5h7L18 8v12.5H6.5z"/><path d="M13.5 3.5V8H18"/><path d="M9.5 12h5M9.5 15h5"/>',
  fileCheck: '<path d="M6.5 3.5h7L18 8v12.5H6.5z"/><path d="M13.5 3.5V8H18"/><path d="m9.5 14 1.8 1.8 3.7-3.8"/>',
  fileSignature: '<path d="M6.5 3.5h7L18 8v12.5H6.5z"/><path d="M13.5 3.5V8H18"/><path d="M9 15c2 0 2-4 4-4 1.4 0 1 3.5 2.5 3.5"/>',
  userPlus: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c0-3 2.6-5.3 5.5-5.3 1.3 0 2.5.5 3.4 1.3"/><path d="M18 8.5v6M15 11.5h6"/>',
  userCheck: '<circle cx="9" cy="8" r="3.2"/><path d="M3.5 19.5c0-3 2.6-5.3 5.5-5.3 1.2 0 2.3.4 3.2 1.1"/><path d="m15.5 15.5 1.8 1.8 3.2-3.5"/>',
  users: '<circle cx="8.5" cy="8.5" r="3"/><path d="M3 20c0-3 2.4-5.2 5.5-5.2S14 17 14 20"/><path d="M16 5.8a2.8 2.8 0 0 1 0 5.4"/><path d="M17 14.8c2.2.6 3.7 2.3 3.7 4.7"/>',
  logOut: '<path d="M9.5 5H5.5v14h4"/><path d="M12 8.5 15.5 12 12 15.5"/><path d="M9 12h11"/>',
  building: '<path d="M4 20.5V6.5l8-3 8 3v14"/><path d="M4 20.5h16"/><path d="M9 9.5h2M13 9.5h2M9 13.5h2M13 13.5h2M9 17.5h2M13 17.5h2"/>',
  folder: '<path d="M3.5 7.5a2 2 0 0 1 2-2h4l2 2h7a2 2 0 0 1 2 2v9.5h-17z"/>',
  calendar: '<rect x="3.5" y="5.5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3.5v4M16 3.5v4"/>',
  list: '<path d="M9 6h11M9 12h11M9 18h11"/><circle cx="4.5" cy="6" r="1"/><circle cx="4.5" cy="12" r="1"/><circle cx="4.5" cy="18" r="1"/>',
  settings: '<circle cx="12" cy="12" r="3"/><path d="M19 12a7 7 0 0 0-.1-1.2l2-1.6-2-3.4-2.4 1a7 7 0 0 0-2-1.2L14.2 3h-4.4l-.3 2.6a7 7 0 0 0-2 1.2l-2.4-1-2 3.4 2 1.6a7 7 0 0 0 0 2.4l-2 1.6 2 3.4 2.4-1a7 7 0 0 0 2 1.2l.3 2.6h4.4l.3-2.6a7 7 0 0 0 2-1.2l2.4 1 2-3.4-2-1.6c.1-.4.1-.8.1-1.2Z"/>',
  menu: '<path d="M4 6.5h16M4 12h16M4 17.5h16"/>',
  github: '<path d="M9 20.5c-4.5 1.2-4.5-2.2-6-2.7m12 5.2v-3.4c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6.1a4.8 4.8 0 0 0-1.3-3.3 4.4 4.4 0 0 0-.1-3.3S17.4 4.4 15 6a12 12 0 0 0-6 0C6.6 4.4 5.4 4.9 5.4 4.9a4.4 4.4 0 0 0-.1 3.3A4.8 4.8 0 0 0 4 11.5c0 4.7 2.7 5.8 5.5 6.1-.6.6-.6 1.2-.5 2v3.4"/>',
  gitStar: '<path d="M9 20.5c-4.5 1.2-4.5-2.2-6-2.7m12 5.2v-3.4c0-1 .1-1.4-.5-2 2.8-.3 5.5-1.4 5.5-6.1a4.8 4.8 0 0 0-1.3-3.3 4.4 4.4 0 0 0-.1-3.3S17.4 4.4 15 6a12 12 0 0 0-6 0C6.6 4.4 5.4 4.9 5.4 4.9a4.4 4.4 0 0 0-.1 3.3A4.8 4.8 0 0 0 4 11.5c0 4.7 2.7 5.8 5.5 6.1-.6.6-.6 1.2-.5 2v3.4"/><path d="m17.5 4.5.8 1.7 1.9.3-1.4 1.3.4 1.9-1.7-.9-1.7.9.4-1.9-1.4-1.3 1.9-.3z" transform="translate(5 -1) scale(.55)"/>',
  alert: '<path d="M12 3.5 21 20H3z"/><path d="M12 9v5M12 17h.01"/>',
  scale: '<path d="M12 4v16M7 20h10M5 7h14"/><path d="m7 7-3 6h6zM17 7l-3 6h6z"/>',
  landmark: '<path d="M3.5 9 12 4l8.5 5"/><path d="M5.5 9v8M10 9v8M14 9v8M18.5 9v8"/><path d="M3.5 20.5h17"/>',
  clipboard: '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="M9 10h6M9 13.5h6M9 17h3"/>',
  clipboardCheck: '<rect x="5" y="4.5" width="14" height="16" rx="2"/><path d="M9 4.5V3h6v1.5"/><path d="m9 12 2 2 4-4"/>',
  edit: '<path d="M4 20h4l10-10a2.8 2.8 0 0 0-4-4L4 16z"/><path d="m13.5 6.5 4 4"/>',
  undo: '<path d="M8 7 4.5 10.5 8 14"/><path d="M5 10.5h8.5a5.5 5.5 0 0 1 0 11H11"/>',
  redo: '<path d="m16 7 3.5 3.5L16 14"/><path d="M19 10.5h-8.5a5.5 5.5 0 0 0 0 11H13"/>',
  rotate: '<path d="M4 11a8 8 0 1 1 2.3 6"/><path d="M4 5v6h6"/>',
  crop: '<path d="M6 3v13a2 2 0 0 0 2 2h13"/><path d="M18 21V8a2 2 0 0 0-2-2H3"/>',
  tag: '<path d="M3.5 11.5v-7h7L20 14l-6.5 6.5z"/><circle cx="8" cy="8" r="1.2"/>',
  lock: '<rect x="4.5" y="10" width="15" height="10.5" rx="2"/><path d="M8 10V7a4 4 0 0 1 8 0v3"/><path d="M12 14v3"/>',
  unlock: '<rect x="4.5" y="10" width="15" height="10.5" rx="2"/><path d="M8 10V7a4 4 0 0 1 7.5-1.8"/><path d="M12 14v3"/>',
  eye: '<path d="M2.5 12S6 5.5 12 5.5 21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12Z"/><circle cx="12" cy="12" r="3"/>',
  external: '<path d="M14 4h6v6M20 4l-8.5 8.5"/><path d="M18 14v5.5H4.5V6H10"/>',
  camera: '<path d="M4 8h3l1.8-2h6.4L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.2"/>',
  icon: '<path d="M6 3.5h7L18 8v12.5H6.5z"/><path d="M13.5 3.5V8H18"/>'
};

/* map document types onto the icon set */
const TYPE_ICONS = {
  payslip: 'receipt',
  joining: 'userPlus',
  relieving: 'logOut',
  experience: 'award',
  termination: 'minus',
  employmentCertificate: 'fileCheck',
  bonafide: 'check',
  salaryCertificate: 'receipt',
  marksheet: 'grid2',
  degree: 'cap',
  offerLetter: 'mail',
  offerIntern: 'userPlus',
  employmentContract: 'fileSignature',
  mutualNda: 'fileSignature',
  rentAgreement: 'fileSignature',
  purchaseOrder: 'clipboardCheck',
  quotation: 'fileText',
  invoice: 'invoice',
  legalNotice: 'alert',
  policeVerification: 'shield',
  visaCoverLetter: 'plane',
  visaAppointment: 'passport',
  nocVehicle: 'fileCheck',
  warningLetter: 'alert',
  promotionLetter: 'award',
  salaryStructure: 'layers',
  meetingMinutes: 'clipboard',
  officeCircular: 'mail',
  insuranceClaimForm: 'shield',
  rentReceipt: 'receipt',
  trainingNomination: 'cap',
  paymentAdvice: 'rupee',
  employmentVerification: 'userCheck',
  salaryAccountChange: 'landmark',
  leaveTravelConcession: 'plane',
  internshipOffer: 'cap',
  offerAcceptance: 'fileCheck',
  appointmentOrder: 'fileCheck',
  joiningReport: 'clipboardCheck',
  insuranceCoverNote: 'shield',
};

function icon(name, cls = '') {
  const path = QD_ICON_PATHS[name] || QD_ICON_PATHS.doc;
  return `<svg class="ico ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${path}</svg>`;
}

function iconKeyForType(type) {
  if (TYPE_ICONS[type]) return TYPE_ICONS[type];
  const def = (typeof DOC_TYPES !== 'undefined' && DOC_TYPES[type]) || {};
  const hay = [type, def.label, def.desc, def.group, def.layout].join(' ').toLowerCase();
  if (/payslip|salary slip|wage|payroll|pay advice|pay stub/.test(hay)) return 'receipt';
  if (/invoice|bill of supply|tax invoice|purchase bill/.test(hay)) return 'invoice';
  if (/receipt|remittance|payment advice/.test(hay)) return 'receipt';
  if (/quote|quotation|estimate|proposal/.test(hay)) return 'fileText';
  if (/purchase order|work order|procurement/.test(hay)) return 'clipboardCheck';
  if (/nda|non.disclosure|contract|agreement|bond|undertaking|indemn/.test(hay)) return 'fileSignature';
  if (/offer|joining|appointment|intern|hiring|onboard|welcome/.test(hay)) return 'userPlus';
  if (/relieving|resign|exit|termination|full and final|pink slip/.test(hay)) return 'logOut';
  if (/experience|service certificate|tenure/.test(hay)) return 'award';
  if (/certificate|bonafide|completion|participation|appreciation/.test(hay)) return 'award';
  if (/marksheet|transcript|result|grade|report card/.test(hay)) return 'grid2';
  if (/degree|diploma|graduation|convocation/.test(hay)) return 'cap';
  if (/visa|passport|travel|flight|embassy|itinerary/.test(hay)) return 'plane';
  if (/police|verification|character|clearance/.test(hay)) return 'shield';
  if (/warning|notice|legal|demand|complaint/.test(hay)) return 'alert';
  if (/tax|gst|tds|pf |provident|esi |bank|account/.test(hay)) return 'landmark';
  if (/payment|salary|reimburse|claim|insurance/.test(hay)) return 'receipt';
  if (/circular|memo|letter|mail|notice of meeting/.test(hay)) return 'mail';
  if (/minutes|report|inspection|checklist|audit/.test(hay)) return 'clipboard';
  if (/policy|handbook|guide|procedure|sop/.test(hay)) return 'layers';
  if (/id card|identity|badge|access/.test(hay)) return 'passport';
  if (/rent|lease|tenancy|property/.test(hay)) return 'fileSignature';
  if (def.group === 'academics') return 'cap';
  if (def.group === 'invoicing') return 'invoice';
  if (def.group === 'letters') return 'mail';
  return 'fileText';
}

function typeIcon(type, cls = '') {
  return icon(iconKeyForType(type), cls);
}

/* ---------------- mascot (Quik) ---------------- */
function mascotSvg(cls = '', say = "Hi! I'm Quik.") {
  return `
  <span class="pet ${cls}" data-pet data-mood="calm" role="img" aria-label="Quik, the QuikTools mascot">
    <svg class="pet-svg" viewBox="0 0 64 64" fill="none" aria-hidden="true" focusable="false">
      <ellipse class="pet-shadow" cx="32" cy="58.5" rx="13" ry="3"/>
      <g class="pet-body">
        <path class="pet-antenna" d="M32 10V4.5"/>
        <circle class="pet-bulb" cx="32" cy="3.6" r="2.6"/>
        <path class="pet-shell" d="M32 8c11.6 0 19.5 7.2 19.5 18v12.5c0 7.6-5.6 12.5-13 12.5H25.5c-7.4 0-13-4.9-13-12.5V26C12.5 15.2 20.4 8 32 8Z"/>
        <path class="pet-belly" d="M22 42.5c0-4.4 4.5-7.5 10-7.5s10 3.1 10 7.5c0 4-3.4 6.5-9.6 6.5S22 47.4 22 42.5Z"/>
        <g class="pet-eyes">
          <ellipse class="pet-eye pet-eye-l" cx="25.4" cy="27.5" rx="2.5" ry="3"/>
          <ellipse class="pet-eye pet-eye-r" cx="38.6" cy="27.5" rx="2.5" ry="3"/>
          <circle class="pet-glint pet-glint-l" cx="26.4" cy="26.4" r=".8"/>
          <circle class="pet-glint pet-glint-r" cx="39.6" cy="26.4" r=".8"/>
        </g>
        <path class="pet-mouth" d="M27.5 34.5c1.6 1.8 7.4 1.8 9 0"/>
        <ellipse class="pet-cheek pet-cheek-l" cx="20.5" cy="33" rx="2.6" ry="1.5"/>
        <ellipse class="pet-cheek pet-cheek-r" cx="43.5" cy="33" rx="2.6" ry="1.5"/>
        <path class="pet-foot" d="M24 51v3.5M40 51v3.5"/>
      </g>
      <g class="pet-hearts">
        <path d="M12 26c-1.8-2-4.6-.6-4 1.8.4 1.7 4 4.2 4 4.2s3.6-2.5 4-4.2c.6-2.4-2.2-3.8-4-1.8Z"/>
        <path d="M54 22c-1.4-1.5-3.5-.4-3 1.4.3 1.3 3 3.2 3 3.2s2.7-1.9 3-3.2c.5-1.8-1.6-2.9-3-1.4Z"/>
      </g>
      <g class="pet-zzz" aria-hidden="true">
        <text x="45" y="16">z</text><text x="50" y="11">z</text><text x="54" y="7">z</text>
      </g>
      <g class="pet-spark" aria-hidden="true">
        <path d="M49 34l.9 2.1 2.1.9-2.1.9-.9 2.1-.9-2.1-2.1-.9 2.1-.9z"/>
      </g>
    </svg>
    <span class="pet-say">${esc(say)}</span>
  </span>`;
}

/* an empty state with Pip in it — used wherever a list can be empty */
function mascotScene(opts = {}) {
  const cls = ['pet-scene', opts.compact ? 'compact' : '', opts.center ? 'center' : '', opts.cls || ''].filter(Boolean).join(' ');
  const mood = opts.mood ? ` data-mood="${esc(opts.mood)}"` : '';
  return `<div class="${cls}">
    ${mascotSvg('', opts.say || "Nothing here yet.")}
    <div class="pet-scene-copy">
      ${opts.title ? `<b>${esc(opts.title)}</b>` : ''}
      ${opts.copy ? `<p>${esc(opts.copy)}</p>` : ''}
      ${opts.actions ? `<div class="row-btns">${opts.actions}</div>` : ''}
    </div>
  </div>`;
}

const PET_TIPS = [
  'Pick a person once — every letter fills itself.',
  'Marksheets default to A5. Everything else is A4.',
  'The download dialog has paper, format and filters.',
  'Open People, Documents or Branding without leaving the editor.',
  'Files never leave this tab. I checked.',
  'Ten paper finishes, from photocopy to coffee ring.',
  'Start with a set — I will gather every paper for the visa.',
  'A set keeps its place, so you can finish it tomorrow.',
  'Scan a supporting page and attach it as an annexure.',
  'The chevron by Workspace folds a whole rail group.',
  'Click me again. I promise I will say something new.',
  'Every template prints on A4 unless it says otherwise.',
];

/* little idle thoughts, grouped by mood */
const PET_MOODS = {
  calm: [
    "I'm here if you need a form.",
    'Pick a job and I will lay out the papers.',
    'Everything autosaves. Go make tea.',
    'Search works across every template.',
  ],
  sleepy: [
    'Still here… just resting my bulb.',
    'Five more minutes of paperwork?',
    'I dream in A4.',
  ],
  curious: [
    'What are we making today?',
    'A student visa? A work permit? Say the word.',
    'Try the guided setup — it asks first, types later.',
  ],
  happy: [
    'That looked satisfying.',
    'One less blank page in the world.',
    'Stamp it, print it, done.',
  ],
  focused: [
    'Watching the fields fill themselves.',
    'This one is nearly ready.',
    'Check the preview before you print.',
  ],
};
