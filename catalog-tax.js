/* ============================================================
   QuickDoc tools — catalogue: tax & filing
   Country-neutral schedules, declarations and covering
   letters that travel with a tax return in any jurisdiction.
   ============================================================ */
'use strict';

window.QDCatalog.register([
  {
    id: 'taxFilingCover', label: 'Tax Filing Cover Letter', group: 'tax', layout: 'letter', icon: 'rupee', prefix: 'TXC',
    desc: 'A covering letter to the tax office that introduces the return and its schedules.',
    subject: 'Covering Letter — Income Tax Return',
    fields: [
      ['taxOffice', 'Tax office', 'text', 'Assessing Officer, Ward 4(2)'],
      ['taxYear', 'Tax year', 'text', '2025'],
      ['taxCountry', 'Country', 'text', 'India'],
      ['taxId', 'Tax identification number', 'text', 'ABCDE1234F'],
      ['filingType', 'Filing type', 'select', 'Original return', '', ['Original return', 'Revised return', 'Amended return']],
      ['dueDate', 'Filing due date', 'date'],
    ],
    body: `To
{{taxOffice}}

Subject: Income tax return for the year {{taxYear}}

Dear Sir or Madam,

I am filing my {{filingType}} for the tax year {{taxYear}} as a resident of {{taxCountry}}. My tax identification number is {{taxId}}. This letter accompanies the return and the supporting schedules listed below.

The return reports income from salary, house property and other sources, together with the deductions I am eligible to claim. All amounts are stated in the local currency and are supported by the statements enclosed with the filing.

The return is due on {{dueDate}}. If any figure needs correction, please write to me at {{email}} or call {{phone}} so I can file a revised return within the permitted window.

Yours sincerely,
{{name}}
{{designation}}, {{company}}`,
  },

  {
    id: 'incomeTaxSummary', label: 'Income Tax Summary', group: 'tax', layout: 'memo', icon: 'docs', prefix: 'TXI',
    desc: 'Income, exemptions, taxable income and the tax balance in one schedule.',
    subject: 'Income Tax Computation',
    fieldsTable: true,
    fields: [
      ['taxYear', 'Tax year', 'text', '2025'],
      ['taxCountry', 'Country', 'text', 'India'],
      ['grossIncome', 'Gross income', 'text', '', '1,840,000'],
      ['exemptions', 'Exemptions', 'text', '', '150,000'],
      ['deductions', 'Deductions', 'text', '', '200,000'],
      ['taxableIncome', 'Taxable income', 'text', '', '1,490,000'],
      ['taxPayable', 'Tax payable', 'text', '', '224,400'],
      ['taxPaid', 'Tax already paid', 'text', '', '210,000'],
      ['balanceDue', 'Balance due', 'text', '', '14,400'],
    ],
    body: `This statement summarises the income, deductions and tax computed for {{name}} for the tax year {{taxYear}} in {{taxCountry}}.

Gross income for the year was {{grossIncome}}. Exemptions and deductions claimed amount to {{exemptions}} and {{deductions}} respectively, leaving taxable income of {{taxableIncome}}. Tax payable is {{taxPayable}}, against which {{taxPaid}} has already been paid. The balance due is {{balanceDue}}.

The figures follow the documents and declarations on record. Before filing, check that every deduction has a supporting proof, that the bank details for any refund are current, and that income from all sources — including interest and rent — has been included.

This summary is a working schedule, not a substitute for the official return or the authority's assessment.`,
  },

  {
    id: 'taxPaymentDeclaration', label: 'Tax Payment Declaration', group: 'tax', layout: 'memo', icon: 'rupee', prefix: 'TXP',
    desc: 'Declare advance tax, withholding and self-assessment payments with references.',
    subject: 'Declaration of Taxes Paid',
    fieldsTable: true,
    fields: [
      ['taxYear', 'Tax year', 'text', '2025'],
      ['taxCountry', 'Country', 'text', 'India'],
      ['advanceTax', 'Advance / estimated tax', 'text', '', '150,000'],
      ['withheldTax', 'Tax withheld at source', 'text', '', '52,500'],
      ['selfAssessmentTax', 'Self-assessment tax', 'text', '', '7,500'],
      ['totalPaid', 'Total paid', 'text', '', '210,000'],
      ['challanRef', 'Payment reference', 'text', 'CHL-2026-004182'],
      ['paymentDate', 'Last payment date', 'date'],
    ],
    body: `I, {{name}}, declare the taxes paid for the tax year {{taxYear}} in {{taxCountry}}.

Advance or estimated tax paid: {{advanceTax}}. Tax withheld at source: {{withheldTax}}. Self-assessment tax paid: {{selfAssessmentTax}}. Total tax paid: {{totalPaid}}. The most recent payment was made on {{paymentDate}} under reference {{challanRef}}.

The payment references and receipts are enclosed. I understand that any credit will be granted only after the authority reconciles the payment with its own records, and that a mismatch may require a correction statement.

I confirm that the information above is true to the best of my knowledge and that no other credit is being claimed for the same payment.`,
  },

  {
    id: 'taxResidencyRequest', label: 'Tax Residency Certificate Request', group: 'tax', layout: 'letter', icon: 'globe', prefix: 'TXR',
    desc: 'Ask the tax authority for a certificate of residence under a treaty.',
    subject: 'Request for Certificate of Tax Residence',
    fields: [
      ['authorityName', 'Tax authority', 'text', 'Income Tax Department'],
      ['taxYear', 'Tax year', 'text', '2025'],
      ['residenceCountry', 'Country of residence', 'text', 'India'],
      ['treatyCountry', 'Treaty country', 'text', 'Singapore'],
      ['daysPresent', 'Days present', 'text', '210 days'],
      ['permanentHome', 'Permanent home', 'text', 'Ahmedabad, India'],
      ['taxId', 'Tax identification number', 'text', 'ABCDE1234F'],
    ],
    body: `To
{{authorityName}}

Subject: Certificate of residence for the tax year {{taxYear}}

Dear Sir or Madam,

I request a certificate of tax residence for the tax year {{taxYear}} under the agreement between {{residenceCountry}} and {{treatyCountry}} for the avoidance of double taxation.

I am a resident of {{residenceCountry}} for the purposes of the agreement. I was present in the country for {{daysPresent}} during the year and my permanent home is at {{permanentHome}}. My tax identification number is {{taxId}}.

The certificate is needed by the payer in {{treatyCountry}} so that treaty benefits can be applied to the income paid to me. I have enclosed my passport details, address proof and the completed application form.

Please let me know if any further document is required. I can be reached at {{email}} or {{phone}}.

Yours sincerely,
{{name}}
{{designation}}, {{company}}`,
  },

  {
    id: 'taxAgentAuthorization', label: 'Tax Agent Authorisation', group: 'tax', layout: 'letter', icon: 'person', prefix: 'TXA',
    desc: 'Authorise an accountant or agent to file and represent you.',
    subject: 'Authorisation of Tax Representative',
    fields: [
      ['agentName', 'Agent name', 'text', 'Priya Nair'],
      ['agentFirm', 'Firm', 'text', 'Nair & Associates'],
      ['agentId', 'Agent registration number', 'text', 'AG-2019-4482'],
      ['taxYear', 'Tax year', 'text', '2025'],
      ['authorityName', 'Tax authority', 'text', 'Income Tax Department'],
      ['scope', 'Scope of authority', 'text', 'preparing, filing and revising the return, and responding to notices for the year'],
    ],
    body: `To
{{authorityName}}

Subject: Authorisation of a tax representative for {{taxYear}}

I, {{name}}, authorise {{agentName}} of {{agentFirm}} (registration {{agentId}}) to act on my behalf before {{authorityName}} for the tax year {{taxYear}}.

The authority covers {{scope}}. It includes signing and submitting the return, receiving notices and letters, and producing the documents that accompany the filing. It does not extend to withdrawing funds, changing my bank details or agreeing to a settlement without my written consent.

This authorisation remains in force until I revoke it in writing. A copy has been given to the representative.

Yours sincerely,
{{name}}
{{designation}}, {{company}}
{{email}} · {{phone}}`,
  },

  {
    id: 'rentalIncomeStatement', label: 'Rental Income Statement', group: 'tax', layout: 'memo', icon: 'home', prefix: 'RIN',
    desc: 'Rent received, property expenses and net rental income for the year.',
    subject: 'Statement of Rental Income',
    fieldsTable: true,
    fields: [
      ['taxYear', 'Tax year', 'text', '2025'],
      ['taxCountry', 'Country', 'text', 'India'],
      ['propertyAddress', 'Property', 'text', '12, Palm Grove, Satellite, Ahmedabad'],
      ['rentReceived', 'Rent received', 'text', '', '360,000'],
      ['municipalTaxes', 'Municipal taxes', 'text', '', '18,000'],
      ['repairs', 'Repairs and upkeep', 'text', '', '24,000'],
      ['loanInterest', 'Loan interest', 'text', '', '96,000'],
      ['netIncome', 'Net rental income', 'text', '', '222,000'],
    ],
    body: `This statement sets out the rental income and expenses for the property at {{propertyAddress}} for the tax year {{taxYear}} in {{taxCountry}}.

Rent received during the year: {{rentReceived}}. Municipal taxes paid: {{municipalTaxes}}. Repairs and upkeep: {{repairs}}. Interest on the housing loan: {{loanInterest}}. Net rental income: {{netIncome}}.

Rent was received by bank transfer and the tenancy agreement is in force for the full year. Receipts for taxes, repairs and loan interest are kept with the return papers.

The figures above are prepared on a cash basis for the period from the start of the tax year to the date of this statement.`,
  },

  {
    id: 'businessExpenseSummary', label: 'Business Expense Summary', group: 'tax', layout: 'memo', icon: 'briefcase', prefix: 'BEX',
    desc: 'Turnover, operating expenses and profit for a business or freelance year.',
    subject: 'Business Income and Expense Summary',
    fieldsTable: true,
    fields: [
      ['taxYear', 'Tax year', 'text', '2025'],
      ['taxCountry', 'Country', 'text', 'India'],
      ['businessName', 'Business or trade name', 'text', '{{company}}'],
      ['businessId', 'Registration or tax number', 'text', '27ABCDE1234F1Z5'],
      ['turnover', 'Turnover', 'text', '', '2,850,000'],
      ['operatingExpenses', 'Operating expenses', 'text', '', '1,640,000'],
      ['netProfit', 'Net profit', 'text', '', '1,210,000'],
      ['expenseNotes', 'Main expense heads', 'text', 'salaries, rent, software subscriptions, travel and professional fees'],
    ],
    body: `This schedule summarises the business income and expenses of {{businessName}} (registration {{businessId}}) for the tax year {{taxYear}} in {{taxCountry}}.

Turnover for the year was {{turnover}}. Operating expenses were {{operatingExpenses}}, made up mainly of {{expenseNotes}}. Net profit before tax is {{netProfit}}.

Income and expenses are recorded on the accrual basis and reconciled to the books at the year end. Invoices, bank statements and expense receipts are available for inspection. Capital purchases are shown separately and depreciated under the applicable rules.

The summary is prepared for the tax filing and does not replace the audited accounts where an audit is required.`,
  },

  {
    id: 'foreignIncomeDisclosure', label: 'Foreign Income Disclosure', group: 'tax', layout: 'memo', icon: 'globe', prefix: 'FID',
    desc: 'Disclose foreign income, tax paid abroad and foreign account balances.',
    subject: 'Disclosure of Foreign Income and Assets',
    fieldsTable: true,
    fields: [
      ['taxYear', 'Tax year', 'text', '2025'],
      ['taxCountry', 'Country of residence', 'text', 'India'],
      ['foreignCountry', 'Source country', 'text', 'Singapore'],
      ['foreignIncome', 'Foreign income', 'text', '', '480,000'],
      ['foreignTaxPaid', 'Tax paid abroad', 'text', '', '36,000'],
      ['accountValue', 'Peak account balance', 'text', '', '620,000'],
      ['assetsDetail', 'Assets held abroad', 'text', 'a savings account and an index fund held with a Singapore broker'],
    ],
    body: `I, {{name}}, disclose the following foreign income and assets for the tax year {{taxYear}} while resident in {{taxCountry}}.

Income from sources in {{foreignCountry}}: {{foreignIncome}}. Tax paid on that income abroad: {{foreignTaxPaid}}. Peak balance in the foreign account during the year: {{accountValue}}. Assets held abroad: {{assetsDetail}}.

The income has been included in my return and a foreign tax credit is claimed only to the extent permitted by the applicable treaty and local law. Supporting statements from the foreign bank and broker are enclosed.

I confirm that all foreign accounts and assets required to be disclosed have been listed, and I will inform the authority if any detail changes before the return is processed.`,
  },

  {
    id: 'taxDocumentChecklist', label: 'Tax Document Checklist', group: 'tax', layout: 'letter', icon: 'check', prefix: 'TDL',
    desc: 'Cover note listing what is enclosed with a filing and what is still pending.',
    subject: 'Documents Enclosed with the Tax Return',
    fields: [
      ['authorityName', 'Tax authority', 'text', 'Income Tax Department'],
      ['taxYear', 'Tax year', 'text', '2025'],
      ['itemsEnclosed', 'Documents enclosed', 'text', 'income statements, Form 16, bank interest certificates, rent receipts and proof of deductions'],
      ['missingItems', 'Still to be provided', 'text', 'a revised interest certificate from the bank'],
      ['dueDate', 'Final submission date', 'date'],
    ],
    body: `To
{{authorityName}}

Subject: Documents enclosed with the return for {{taxYear}}

Dear Sir or Madam,

Please find enclosed the following documents in support of my return for the tax year {{taxYear}}: {{itemsEnclosed}}.

The documents are numbered and listed on the covering schedule. Still to be provided: {{missingItems}}. I will send it before {{dueDate}} and request that the return be processed without waiting where the law allows.

If a document is illegible or incomplete, please contact me at {{email}} or {{phone}} and I will supply a fresh copy within seven working days.

Yours sincerely,
{{name}}
{{designation}}, {{company}}`,
  },
]);
