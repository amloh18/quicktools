/* Practical starter spreadsheet templates (all local, formula-first). */
import type { SheetColumn, SheetTab, SpreadsheetBlueprint, SheetCellValue } from './spreadsheet-model';
import { cloneSpreadsheet } from './spreadsheet-model';

export interface SheetTemplateInfo {
  id: string;
  name: string;
  description: string;
  columns: SheetColumn[];
  build: () => SpreadsheetBlueprint;
}

function tab(id: string, name: string, columns: SheetColumn[], rows: Array<Record<string, SheetCellValue>>, rules?: SheetTab['conditionalRules']): SheetTab {
  return {
    id,
    name,
    columns,
    rows,
    freezeHeaderRow: true,
    ...(rules ? { conditionalRules: rules } : {}),
  };
}

function book(templateId: string, title: string, sheet: SheetTab): SpreadsheetBlueprint {
  return {
    id: `sheet_${templateId}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    kind: 'spreadsheet',
    title,
    templateId,
    activeSheetId: sheet.id,
    sheets: [sheet],
    userTouchedCells: [],
    version: 0,
  };
}

const INR = '₹#,##0.00';
const PCT = '0.0%';

function expenseTracker(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'date', header: 'Date', type: 'date', format: 'yyyy-mm-dd', width: 110 },
    { key: 'category', header: 'Category', type: 'text', width: 120 },
    { key: 'description', header: 'Description', type: 'text', width: 220 },
    { key: 'mode', header: 'Payment Mode', type: 'text', width: 110 },
    { key: 'amount', header: 'Amount', type: 'currency', format: INR, width: 120 },
    { key: 'taxPct', header: 'Tax %', type: 'percent', format: PCT, width: 80 },
    { key: 'taxAmount', header: 'Tax Amount', type: 'formula', format: INR, width: 120 },
    { key: 'total', header: 'Total', type: 'formula', format: INR, width: 120 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { date: '2026-04-02', category: 'Travel', description: 'Cab to client office', mode: 'UPI', amount: 850, taxPct: 0.05, taxAmount: '=E2*F2', total: '=E2+G2' },
    { date: '2026-04-05', category: 'Software', description: 'Design tool subscription', mode: 'Card', amount: 4200, taxPct: 0.18, taxAmount: '=E3*F3', total: '=E3+G3' },
    { date: '2026-04-09', category: 'Office', description: 'Printer paper and ink', mode: 'Cash', amount: 1260, taxPct: 0.12, taxAmount: '=E4*F4', total: '=E4+G4' },
    { date: '2026-04-12', category: 'Meals', description: 'Team lunch', mode: 'Card', amount: 2450, taxPct: 0.05, taxAmount: '=E5*F5', total: '=E5+G5' },
    { date: '', category: '', description: 'TOTAL', mode: '', amount: '=SUM(E2:E5)', taxPct: '', taxAmount: '=SUM(G2:G5)', total: '=SUM(H2:H5)' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'total', operator: '>', value: 3000, tone: 'warning' },
    { columnKey: 'category', operator: 'empty', value: '', tone: 'accent' },
  ];
  return book('expense-tracker', 'Expense Tracker', tab('expenses', 'Expenses', columns, rows, rules));
}

function invoiceLedger(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'invoiceNo', header: 'Invoice No', type: 'text', width: 110 },
    { key: 'client', header: 'Client', type: 'text', width: 180 },
    { key: 'invoiceDate', header: 'Invoice Date', type: 'date', format: 'yyyy-mm-dd', width: 110 },
    { key: 'dueDate', header: 'Due Date', type: 'date', format: 'yyyy-mm-dd', width: 110 },
    { key: 'status', header: 'Status', type: 'text', width: 100 },
    { key: 'subtotal', header: 'Subtotal', type: 'currency', format: INR, width: 120 },
    { key: 'gstPct', header: 'GST %', type: 'percent', format: PCT, width: 80 },
    { key: 'gstAmount', header: 'GST Amount', type: 'formula', format: INR, width: 120 },
    { key: 'total', header: 'Total', type: 'formula', format: INR, width: 120 },
    { key: 'paid', header: 'Paid', type: 'currency', format: INR, width: 120 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { invoiceNo: 'INV/2026/101', client: 'Acme Retail Pvt. Ltd.', invoiceDate: '2026-03-01', dueDate: '2026-03-31', status: 'Paid', subtotal: 85000, gstPct: 0.18, gstAmount: '=F2*G2', total: '=F2+H2', paid: 100300 },
    { invoiceNo: 'INV/2026/102', client: 'Meridian Supply Co.', invoiceDate: '2026-03-14', dueDate: '2026-04-13', status: 'Due', subtotal: 42500, gstPct: 0.18, gstAmount: '=F3*G3', total: '=F3+H3', paid: 0 },
    { invoiceNo: 'INV/2026/103', client: 'Northwind Foods', invoiceDate: '2026-04-02', dueDate: '2026-05-02', status: 'Due', subtotal: 64000, gstPct: 0.12, gstAmount: '=F4*G4', total: '=F4+H4', paid: 20000 },
    { invoiceNo: '', client: 'TOTAL', invoiceDate: '', dueDate: '', status: '', subtotal: '=SUM(F2:F4)', gstPct: '', gstAmount: '=SUM(H2:H4)', total: '=SUM(I2:I4)', paid: '=SUM(J2:J4)' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'status', operator: '=', value: 'Paid', tone: 'positive' },
    { columnKey: 'status', operator: '=', value: 'Overdue', tone: 'danger' },
    { columnKey: 'total', operator: '>', value: 100000, tone: 'accent' },
  ];
  return book('invoice-ledger', 'Invoice Ledger', tab('ledger', 'Invoice Ledger', columns, rows, rules));
}

function monthlyBudget(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'category', header: 'Category', type: 'text', width: 150 },
    { key: 'planned', header: 'Planned', type: 'currency', format: INR, width: 120 },
    { key: 'actual', header: 'Actual', type: 'currency', format: INR, width: 120 },
    { key: 'variance', header: 'Variance', type: 'formula', format: INR, width: 120 },
    { key: 'status', header: 'Status', type: 'formula', width: 120 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { category: 'Rent', planned: 25000, actual: 25000, variance: '=B2-C2', status: '=IF(D2<0,"Over budget","On track")' },
    { category: 'Groceries', planned: 12000, actual: 13400, variance: '=B3-C3', status: '=IF(D3<0,"Over budget","On track")' },
    { category: 'Transport', planned: 6000, actual: 5200, variance: '=B4-C4', status: '=IF(D4<0,"Over budget","On track")' },
    { category: 'Utilities', planned: 4500, actual: 4100, variance: '=B5-C5', status: '=IF(D5<0,"Over budget","On track")' },
    { category: 'Entertainment', planned: 4000, actual: 4650, variance: '=B6-C6', status: '=IF(D6<0,"Over budget","On track")' },
    { category: 'TOTAL', planned: '=SUM(B2:B6)', actual: '=SUM(C2:C6)', variance: '=B7-C7', status: '=IF(D7<0,"Over budget","On track")' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'status', operator: 'contains', value: 'Over budget', tone: 'danger' },
    { columnKey: 'status', operator: 'contains', value: 'On track', tone: 'positive' },
  ];
  return book('monthly-budget', 'Monthly Budget', tab('budget', 'Budget', columns, rows, rules));
}

function payrollSheet(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'employee', header: 'Employee', type: 'text', width: 150 },
    { key: 'code', header: 'Employee Code', type: 'text', width: 110 },
    { key: 'basic', header: 'Basic', type: 'currency', format: INR, width: 120 },
    { key: 'hra', header: 'HRA', type: 'currency', format: INR, width: 120 },
    { key: 'allowances', header: 'Allowances', type: 'currency', format: INR, width: 120 },
    { key: 'gross', header: 'Gross', type: 'formula', format: INR, width: 120 },
    { key: 'pf', header: 'PF (12%)', type: 'formula', format: INR, width: 120 },
    { key: 'tax', header: 'Tax (10%)', type: 'formula', format: INR, width: 120 },
    { key: 'netPay', header: 'Net Pay', type: 'formula', format: INR, width: 120 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { employee: 'Mira Patel', code: 'NW-104', basic: 52000, hra: 21000, allowances: 9000, gross: '=SUM(C2:E2)', pf: '=C2*0.12', tax: '=F2*0.1', netPay: '=F2-G2-H2' },
    { employee: 'Jon Bell', code: 'NW-118', basic: 46000, hra: 18000, allowances: 7500, gross: '=SUM(C3:E3)', pf: '=C3*0.12', tax: '=F3*0.1', netPay: '=F3-G3-H3' },
    { employee: 'Avery Chen', code: 'NW-131', basic: 68000, hra: 27000, allowances: 12000, gross: '=SUM(C4:E4)', pf: '=C4*0.12', tax: '=F4*0.1', netPay: '=F4-G4-H4' },
    { employee: 'TOTAL', code: '', basic: '=SUM(C2:C4)', hra: '=SUM(D2:D4)', allowances: '=SUM(E2:E4)', gross: '=SUM(F2:F4)', pf: '=SUM(G2:G4)', tax: '=SUM(H2:H4)', netPay: '=SUM(I2:I4)' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'netPay', operator: '>', value: 90000, tone: 'positive' },
  ];
  return book('payroll-sheet', 'Payroll Sheet', tab('payroll', 'Payroll', columns, rows, rules));
}

function inventoryTracker(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'sku', header: 'SKU', type: 'text', width: 100 },
    { key: 'item', header: 'Item', type: 'text', width: 190 },
    { key: 'category', header: 'Category', type: 'text', width: 120 },
    { key: 'opening', header: 'Opening Stock', type: 'number', width: 110 },
    { key: 'received', header: 'Received', type: 'number', width: 90 },
    { key: 'issued', header: 'Issued', type: 'number', width: 90 },
    { key: 'closing', header: 'Closing Stock', type: 'formula', width: 110 },
    { key: 'reorder', header: 'Reorder Level', type: 'number', width: 110 },
    { key: 'status', header: 'Status', type: 'formula', width: 100 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { sku: 'CH-220', item: 'Ergonomic Task Chair', category: 'Furniture', opening: 14, received: 10, issued: 18, closing: '=D2+E2-F2', reorder: 8, status: '=IF(G2<H2,"Reorder","OK")' },
    { sku: 'DS-104', item: 'Standing Desk Frame', category: 'Furniture', opening: 6, received: 4, issued: 5, closing: '=D3+E3-F3', reorder: 4, status: '=IF(G3<H3,"Reorder","OK")' },
    { sku: 'LP-310', item: 'Desk Lamp Pro', category: 'Lighting', opening: 22, received: 0, issued: 19, closing: '=D4+E4-F4', reorder: 6, status: '=IF(G4<H4,"Reorder","OK")' },
    { sku: 'CB-007', item: 'USB-C Cable 2m', category: 'Accessories', opening: 40, received: 25, issued: 30, closing: '=D5+E5-F5', reorder: 20, status: '=IF(G5<H5,"Reorder","OK")' },
    { sku: '', item: 'TOTAL', category: '', opening: '=SUM(D2:D5)', received: '=SUM(E2:E5)', issued: '=SUM(F2:F5)', closing: '=SUM(G2:G5)', reorder: '', status: '' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'status', operator: 'contains', value: 'Reorder', tone: 'danger' },
    { columnKey: 'closing', operator: '<', value: 10, tone: 'warning' },
  ];
  return book('inventory-tracker', 'Inventory Tracker', tab('inventory', 'Inventory', columns, rows, rules));
}

function attendanceSheet(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'employee', header: 'Employee', type: 'text', width: 160 },
    { key: 'department', header: 'Department', type: 'text', width: 130 },
    { key: 'workingDays', header: 'Working Days', type: 'number', width: 110 },
    { key: 'present', header: 'Present', type: 'number', width: 90 },
    { key: 'absent', header: 'Absent', type: 'formula', width: 90 },
    { key: 'leave', header: 'Leave', type: 'number', width: 80 },
    { key: 'attendance', header: 'Attendance %', type: 'formula', format: PCT, width: 120 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { employee: 'Mira Patel', department: 'Design', workingDays: 22, present: 20, absent: '=C2-D2', leave: 2, attendance: '=D2/C2' },
    { employee: 'Jon Bell', department: 'Operations', workingDays: 22, present: 21, absent: '=C3-D3', leave: 1, attendance: '=D3/C3' },
    { employee: 'Avery Chen', department: 'Design', workingDays: 22, present: 18, absent: '=C4-D4', leave: 4, attendance: '=D4/C4' },
    { employee: 'Sam Kulkarni', department: 'Finance', workingDays: 22, present: 22, absent: '=C5-D5', leave: 0, attendance: '=D5/C5' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'attendance', operator: '<', value: 0.85, tone: 'warning' },
    { columnKey: 'attendance', operator: '>', value: 0.95, tone: 'positive' },
  ];
  return book('attendance-sheet', 'Attendance Sheet', tab('attendance', 'Attendance', columns, rows, rules));
}

function salesPipeline(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'opportunity', header: 'Opportunity', type: 'text', width: 190 },
    { key: 'client', header: 'Client', type: 'text', width: 170 },
    { key: 'stage', header: 'Stage', type: 'text', width: 110 },
    { key: 'owner', header: 'Owner', type: 'text', width: 120 },
    { key: 'value', header: 'Value', type: 'currency', format: INR, width: 130 },
    { key: 'probability', header: 'Probability', type: 'percent', format: PCT, width: 100 },
    { key: 'weighted', header: 'Weighted Value', type: 'formula', format: INR, width: 130 },
    { key: 'closeDate', header: 'Expected Close', type: 'date', format: 'yyyy-mm-dd', width: 120 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { opportunity: 'Brand refresh 2026', client: 'Acme Retail Pvt. Ltd.', stage: 'Proposal', owner: 'Avery Chen', value: 480000, probability: 0.6, weighted: '=E2*F2', closeDate: '2026-05-15' },
    { opportunity: 'Packaging system', client: 'Northwind Foods', stage: 'Negotiation', owner: 'Mira Patel', value: 350000, probability: 0.75, weighted: '=E3*F3', closeDate: '2026-05-05' },
    { opportunity: 'Retail signage rollout', client: 'Meridian Supply Co.', stage: 'Won', owner: 'Jon Bell', value: 620000, probability: 1, weighted: '=E4*F4', closeDate: '2026-04-20' },
    { opportunity: 'Website redesign', client: 'Harbour Logistics', stage: 'Qualified', owner: 'Avery Chen', value: 210000, probability: 0.35, weighted: '=E5*F5', closeDate: '2026-06-30' },
    { opportunity: '', client: 'TOTAL', stage: '', owner: '', value: '=SUM(E2:E5)', probability: '', weighted: '=SUM(G2:G5)', closeDate: '' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'stage', operator: '=', value: 'Won', tone: 'positive' },
    { columnKey: 'buyside', operator: 'empty', value: '', tone: 'accent' },
  ];
  // Replace the placeholder rule above with a valid column rule.
  rules[rules.length - 1] = { columnKey: 'weighted', operator: '>', value: 400000, tone: 'accent' };
  return book('sales-pipeline', 'Sales Pipeline', tab('pipeline', 'Pipeline', columns, rows, rules));
}

function projectTracker(): SpreadsheetBlueprint {
  const columns: SheetColumn[] = [
    { key: 'task', header: 'Task', type: 'text', width: 200 },
    { key: 'owner', header: 'Owner', type: 'text', width: 130 },
    { key: 'status', header: 'Status', type: 'text', width: 110 },
    { key: 'dueDate', header: 'Due Date', type: 'date', format: 'yyyy-mm-dd', width: 110 },
    { key: 'percent', header: '% Complete', type: 'percent', format: '0%', width: 100 },
    { key: 'health', header: 'Health', type: 'formula', width: 110 },
  ];
  const rows: Array<Record<string, SheetCellValue>> = [
    { task: 'Kick-off and scope sign-off', owner: 'Avery Chen', status: 'Done', dueDate: '2026-04-10', percent: 1, health: '=IF(E2>=1,"Done",IF(D2<TODAY(),"Overdue","On track"))' },
    { task: 'Wireframes review', owner: 'Mira Patel', status: 'In progress', dueDate: '2026-05-12', percent: 0.7, health: '=IF(E3>=1,"Done",IF(D3<TODAY(),"Overdue","On track"))' },
    { task: 'Visual design system', owner: 'Mira Patel', status: 'In progress', dueDate: '2026-05-24', percent: 0.35, health: '=IF(E4>=1,"Done",IF(D4<TODAY(),"Overdue","On track"))' },
    { task: 'Content migration', owner: 'Jon Bell', status: 'Blocked', dueDate: '2026-05-18', percent: 0.2, health: '=IF(E5>=1,"Done",IF(D5<TODAY(),"Overdue","On track"))' },
    { task: 'Launch checklist', owner: 'Jon Bell', status: 'Not started', dueDate: '2026-06-01', percent: 0, health: '=IF(E6>=1,"Done",IF(D6<TODAY(),"Overdue","On track"))' },
  ];
  const rules: SheetTab['conditionalRules'] = [
    { columnKey: 'health', operator: 'contains', value: 'Overdue', tone: 'danger' },
    { columnKey: 'health', operator: 'contains', value: 'Done', tone: 'positive' },
    { columnKey: 'health', operator: 'contains', value: 'On track', tone: 'accent' },
  ];
  return book('project-tracker', 'Project Tracker', tab('projects', 'Project Tracker', columns, rows, rules));
}

export const SHEET_TEMPLATES: SheetTemplateInfo[] = [
  { id: 'expense-tracker', name: 'Expense Tracker', description: 'Track expenses with tax and live totals.', columns: expenseTracker().sheets[0]!.columns, build: expenseTracker },
  { id: 'invoice-ledger', name: 'Invoice Ledger', description: 'Invoices, GST and payment status with totals.', columns: invoiceLedger().sheets[0]!.columns, build: invoiceLedger },
  { id: 'monthly-budget', name: 'Monthly Budget', description: 'Planned vs actual spend with variance flags.', columns: monthlyBudget().sheets[0]!.columns, build: monthlyBudget },
  { id: 'payroll-sheet', name: 'Payroll Sheet', description: 'Gross pay, PF, tax and net pay formulas.', columns: payrollSheet().sheets[0]!.columns, build: payrollSheet },
  { id: 'inventory-tracker', name: 'Inventory Tracker', description: 'Stock in/out with reorder alerts.', columns: inventoryTracker().sheets[0]!.columns, build: inventoryTracker },
  { id: 'attendance-sheet', name: 'Attendance Sheet', description: 'Present days and attendance % formulas.', columns: attendanceSheet().sheets[0]!.columns, build: attendanceSheet },
  { id: 'sales-pipeline', name: 'Sales Pipeline', description: 'Weighted deal value by stage and owner.', columns: salesPipeline().sheets[0]!.columns, build: salesPipeline },
  { id: 'project-tracker', name: 'Project Tracker', description: 'Task owners, due dates and health flags.', columns: projectTracker().sheets[0]!.columns, build: projectTracker },
];

export function findSheetTemplate(query: string): SheetTemplateInfo | null {
  const q = String(query || '').trim().toLowerCase().replace(/[_-]+/g, ' ');
  if (!q) return null;
  const exact = SHEET_TEMPLATES.find((t) => t.id === q.replace(/\s+/g, '-') || t.name.toLowerCase() === q);
  if (exact) return exact;
  const scored = SHEET_TEMPLATES.map((t) => {
    const name = t.name.toLowerCase();
    const hay = `${t.id} ${name} ${t.description}`.toLowerCase();
    let score = 0;
    if (name.includes(q) || q.includes(name)) score += 10;
    const words = q.split(/\s+/).filter((w) => w.length > 2);
    words.forEach((w) => { if (name.includes(w)) score += 4; else if (hay.includes(w)) score += 1; });
    return { t, score };
  }).filter((x) => x.score >= 4).sort((a, b) => b.score - a.score);
  return scored[0] ? scored[0].t : null;
}

export function templateBlueprint(templateId: string): SpreadsheetBlueprint | null {
  const t = SHEET_TEMPLATES.find((x) => x.id === templateId);
  if (!t) return null;
  return cloneSpreadsheet(t.build());
}

export function templateSummaries(): Array<{ id: string; name: string; description: string; columns: string[] }> {
  return SHEET_TEMPLATES.map((t) => ({ id: t.id, name: t.name, description: t.description, columns: t.columns.map((c) => c.header) }));
}
