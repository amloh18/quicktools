/* ============================================================
   QuickDoc tools — catalogue: finance, sales, procurement,
   projects and notices.
   ============================================================ */
'use strict';

window.QDCatalog.register([
  /* ============================================================
     Finance & accounts
     ============================================================ */
  {
    id: 'quotation', label: 'Quotation', group: 'finance', layout: 'memo', icon: 'invoice', prefix: 'QTN',
    desc: 'A confident price quote with line item, tax, validity and payment terms.',
    subject: 'Quotation',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['itemSummary', 'Item / service', 'text', 'Brand identity system'],
      ['quantity', 'Quantity', 'number', 1],
      ['unitPrice', 'Unit price', 'text', '', '₹1,80,000'],
      ['taxRate', 'Tax rate', 'text', '18% GST'],
      ['total', 'Total', 'text', '', '₹2,12,400'],
      ['validUntil', 'Valid until', 'date'],
      ['paymentTerms', 'Payment terms', 'text', '50% advance, balance on delivery'],
    ],
    body: `Dear {{customer}},

Thank you for the opportunity to quote for {{itemSummary}}. We have prepared this quotation on the terms below and will be glad to walk you through the scope in more detail.

The quoted total is {{total}}, inclusive of {{taxRate}} where applicable. The price is valid until {{validUntil}}. Payment terms are {{paymentTerms}}, and work begins on written acceptance and receipt of the advance.

This quotation is based on the requirements shared with us. Any change in scope, timeline or quantities may require a revised quote. We look forward to working together.`,
  },

  {
    id: 'proformaInvoice', label: 'Proforma Invoice', group: 'finance', layout: 'memo', icon: 'invoice', prefix: 'PFI',
    desc: 'Request an advance with a proforma invoice carrying amount, tax and validity.',
    subject: 'Proforma Invoice',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['description', 'Description', 'text', 'Website design and build'],
      ['amount', 'Amount', 'text', '', '₹2,40,000'],
      ['taxAmount', 'Tax', 'text', '', '₹43,200'],
      ['validUntil', 'Valid until', 'date'],
      ['paymentTerms', 'Payment terms', 'text', '40% advance'],
    ],
    body: `This proforma invoice is issued to {{customer}} for {{description}}.

The value of the work is {{amount}}, with tax of {{taxAmount}} shown for information. This document is not a tax invoice and does not by itself create a demand for payment. It is valid until {{validUntil}}.

Payment terms are {{paymentTerms}}. On receipt of the advance we will begin work and issue a tax invoice for the amount received. Please quote this reference in all correspondence and bank transfers.`,
  },

  {
    id: 'purchaseOrder', label: 'Purchase Order', group: 'finance', layout: 'memo', icon: 'invoice', prefix: 'PO',
    desc: 'A clean purchase order with vendor, quantity, price and delivery terms.',
    subject: 'Purchase Order',
    fieldsTable: true,
    fields: [
      ['vendor', 'Vendor', 'text', ''],
      ['item', 'Item / service', 'text', ''],
      ['quantity', 'Quantity', 'number', 1],
      ['unitPrice', 'Unit price', 'text', '', '₹45,000'],
      ['deliveryDate', 'Delivery date', 'date'],
      ['paymentTerms', 'Payment terms', 'text', 'Net 30 days from delivery'],
      ['total', 'Order total', 'text', '', '₹53,100'],
    ],
    body: `Please supply the following item under this purchase order: {{item}}.

The order is for {{quantity}} unit at {{unitPrice}} each, for a total of {{total}} inclusive of applicable tax. Delivery is required by {{deliveryDate}} to the address on our letterhead. Payment terms are {{paymentTerms}}.

Please acknowledge this order within two working days and quote the order reference on all invoices, packing slips and correspondence. Goods must match the agreed specification. Any substitution or delay must be notified in writing before dispatch. This order is governed by our standard purchase terms.`,
  },

  {
    id: 'workOrder', label: 'Work Order', group: 'finance', layout: 'memo', icon: 'pdf', prefix: 'WO',
    desc: 'Authorise a vendor to begin defined work with value, dates and retention.',
    subject: 'Work Order',
    fieldsTable: true,
    fields: [
      ['vendor', 'Vendor', 'text', ''],
      ['scope', 'Scope of work', 'text', '', 'Office fit-out and joinery'],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'Completion date', 'date'],
      ['contractValue', 'Contract value', 'text', '', '₹8,50,000'],
      ['retention', 'Retention', 'text', '10% until handover'],
    ],
    body: `This work order authorises {{vendor}} to carry out {{scope}} at the premises identified by {{company}}.

Work starts on {{startDate}} and must be completed by {{endDate}}. The contract value is {{contractValue}}, payable against approved progress claims. Retention of {{retention}} will be released after satisfactory handover and clearance of defects.

The vendor will provide skilled labour, materials and supervision, maintain site safety, and comply with all applicable regulations. Any change to scope, sequence or cost must be approved in writing before it is carried out. This order is subject to the attached terms.`,
  },

  {
    id: 'serviceAgreement', label: 'Service Agreement', group: 'finance', layout: 'memo', icon: 'docs', prefix: 'SVA',
    desc: 'Set client, scope, fee, term, payment and governing law in one page.',
    subject: 'Service Agreement',
    fieldsTable: true,
    fields: [
      ['client', 'Client', 'text', ''],
      ['scope', 'Services', 'text', '', 'monthly brand and campaign support'],
      ['fee', 'Fee', 'text', '', '₹95,000 per month'],
      ['term', 'Term', 'text', '12 months'],
      ['paymentTerms', 'Payment terms', 'text', 'Invoice on the 1st, payable in 15 days'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This service agreement is between {{company}} ("the Provider") and {{client}} ("the Client") and begins on the date of signature.

The Provider will deliver the following services: {{scope}}. The engagement will continue for {{term}} unless renewed or terminated earlier. The Provider will report to the Client's nominated contact and follow an agreed monthly work plan.

The Client will pay a fee of {{fee}} on the following terms: {{paymentTerms}}. Reasonable pre-approved expenses will be reimbursed at cost. Either party may terminate for material breach with thirty days written notice, or for convenience with sixty days notice.

Each party will protect the other's confidential information. Deliverables become the Client's property on full payment. This agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'paymentReminder', label: 'Payment Reminder', group: 'finance', layout: 'memo', icon: 'sessions', prefix: 'PMR',
    desc: 'A polite but firm reminder with invoice, due date and late fee.',
    subject: 'Payment Reminder',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['invoiceRef', 'Invoice', 'text', '', 'INV/2026/108'],
      ['invoiceDate', 'Invoice date', 'date'],
      ['amountDue', 'Amount due', 'text', '', '₹1,18,000'],
      ['dueDate', 'Due date', 'date'],
      ['lateFee', 'Late fee', 'text', '1.5% per month after the due date'],
    ],
    body: `Dear {{customer}},

Our records show that invoice {{invoiceRef}} dated {{invoiceDate}}, for {{amountDue}}, became due on {{dueDate}} and remains unpaid.

We understand that payment cycles can slip. If the invoice is already in your payment run, please disregard this reminder. Otherwise, we would be grateful for settlement within seven working days, or a short note on the expected payment date so we can plan accordingly.

A late fee of {{lateFee}} may apply under the agreed terms. If there is a dispute about the invoice, tell us straight away and we will work through it with you.`,
  },

  {
    id: 'paymentReceipt', label: 'Payment Receipt', group: 'finance', layout: 'memo', icon: 'check', prefix: 'RCP',
    desc: 'Acknowledge money received with mode, reference and invoice.',
    subject: 'Payment Receipt',
    fieldsTable: true,
    fields: [
      ['receivedFrom', 'Received from', 'text', ''],
      ['amount', 'Amount', 'text', '', '₹59,000'],
      ['payMode', 'Payment mode', 'select', 'Bank transfer', '', ['Bank transfer', 'UPI', 'Cheque', 'Cash', 'Card']],
      ['receiptRef', 'Receipt reference', 'text', '', 'RCP/2026/032'],
      ['receivedOn', 'Received on', 'date'],
      ['invoiceRef', 'Against invoice', 'text', '', 'INV/2026/108'],
    ],
    body: `This receipt acknowledges the sum of {{amount}} received from {{receivedFrom}} on {{receivedOn}}.

The payment was made by {{payMode}} and is recorded under receipt {{receiptRef}} against invoice {{invoiceRef}}. It has been credited to the account of {{company}}.

Please quote this receipt reference in future correspondence. If the amount, payer or invoice allocation appears incorrect, contact accounts within seven days so the record can be corrected. This receipt is issued subject to realisation of the instrument where applicable.`,
  },

  {
    id: 'creditNote', label: 'Credit Note', group: 'finance', layout: 'memo', icon: 'minus', prefix: 'CRN',
    desc: 'Issue a credit with original invoice, reason and tax adjustment.',
    subject: 'Credit Note',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['originalInvoice', 'Original invoice', 'text', '', 'INV/2026/108'],
      ['reason', 'Reason', 'text', 'two items returned in good condition'],
      ['amount', 'Credit amount', 'text', '', '₹18,000'],
      ['taxAdjustment', 'Tax adjustment', 'text', '', '₹3,240'],
      ['issuedOn', 'Issued on', 'date'],
    ],
    body: `This credit note is issued to {{customer}} against invoice {{originalInvoice}}.

A credit of {{amount}}, with a tax adjustment of {{taxAdjustment}}, is recorded for the following reason: {{reason}}. The adjusted amount may be set off against future invoices or refunded in line with the payment terms.

This credit note forms part of the original transaction record and should be read with the invoice and any related debit note. If you believe the credit is incorrect, contact accounts within fourteen days.`,
  },

  {
    id: 'debitNote', label: 'Debit Note', group: 'finance', layout: 'memo', icon: 'plus', prefix: 'DBN',
    desc: 'Record an amount recoverable from a vendor with reason and reference.',
    subject: 'Debit Note',
    fieldsTable: true,
    fields: [
      ['vendor', 'Vendor', 'text', ''],
      ['originalBill', 'Original bill', 'text', '', 'VB/2026/077'],
      ['reason', 'Reason', 'text', 'short supply against the purchase order'],
      ['amount', 'Debit amount', 'text', '', '₹12,500'],
      ['issuedOn', 'Issued on', 'date'],
    ],
    body: `This debit note is issued to {{vendor}} against bill {{originalBill}}.

An amount of {{amount}} is recoverable for the following reason: {{reason}}. The amount will be deducted from the next payment or adjusted against outstanding invoices, unless the vendor disputes it in writing within seven days with supporting evidence.

This note is issued without prejudice to the company's other rights under the purchase order and applicable law. Please acknowledge receipt and quote this reference in all correspondence.`,
  },

  {
    id: 'deliveryChallan', label: 'Delivery Challan', group: 'finance', layout: 'memo', icon: 'docs', prefix: 'DCH',
    desc: 'Send goods with consignee, quantity, vehicle and dispatch details.',
    subject: 'Delivery Challan',
    fieldsTable: true,
    fields: [
      ['consignee', 'Consignee', 'text', ''],
      ['orderRef', 'Order reference', 'text', '', 'PO/2026/014'],
      ['items', 'Items', 'text', ''],
      ['quantity', 'Quantity', 'number', 1],
      ['vehicleNo', 'Vehicle number', 'text', ''],
      ['dispatchedOn', 'Dispatched on', 'date'],
    ],
    body: `This challan accompanies goods dispatched to {{consignee}} against order {{orderRef}}.

The consignment contains {{quantity}} unit of {{items}} and left our premises on {{dispatchedOn}} by vehicle {{vehicleNo}}. The consignee should verify the quantity and condition at the time of receipt and note any discrepancy on both copies.

This is a delivery document, not a tax invoice. The invoice will follow separately. Please retain one signed copy for your records and return the acknowledgement copy to us.`,
  },

  {
    id: 'goodsReturn', label: 'Goods Return Note', group: 'finance', layout: 'memo', icon: 'swap', prefix: 'GRN',
    desc: 'Return goods with original order, quantity, reason and date.',
    subject: 'Goods Return Note',
    fieldsTable: true,
    fields: [
      ['vendor', 'Vendor', 'text', ''],
      ['originalOrder', 'Original order', 'text', '', 'PO/2026/014'],
      ['item', 'Item', 'text', ''],
      ['quantity', 'Quantity returned', 'number', 1],
      ['reason', 'Reason', 'text', 'damaged in transit'],
      ['returnDate', 'Return date', 'date'],
    ],
    body: `This note records the return of goods to {{vendor}} against order {{originalOrder}}.

We are returning {{quantity}} unit of {{item}} on {{returnDate}}. The reason for return is {{reason}}. The goods are being sent back in the condition received, and photographs are attached where relevant.

Please acknowledge receipt, issue a credit note for the value, and confirm whether a replacement will be dispatched. Any return freight chargeable to the vendor under the order terms will be deducted from the next payment.`,
  },

  {
    id: 'expenseVoucher', label: 'Expense Voucher', group: 'finance', layout: 'memo', icon: 'rupee', prefix: 'EXV',
    desc: 'Record a petty or business expense with payer, category and approval.',
    subject: 'Expense Voucher',
    fieldsTable: true,
    fields: [
      ['expenseDate', 'Expense date', 'date'],
      ['category', 'Category', 'select', 'Office supplies', '', ['Office supplies', 'Travel', 'Meals', 'Utilities', 'Repairs', 'Other']],
      ['description', 'Description', 'text', ''],
      ['amount', 'Amount', 'text', '', '₹2,400'],
      ['paidBy', 'Paid by', 'text', ''],
      ['approvedBy', 'Approved by', 'text', ''],
    ],
    body: `This voucher records an expense incurred on {{expenseDate}} under the category {{category}}.

Description: {{description}}. Amount: {{amount}}. Paid by: {{paidBy}}. Approved by: {{approvedBy}}. Supporting bills are attached and have been checked against the expense policy.

The amount is charged to the relevant cost centre and will be reimbursed or posted to the books as appropriate. The approver confirms that the expense is genuine, necessary and not claimed elsewhere. Any personal element has been excluded.`,
  },

  {
    id: 'loanAgreement', label: 'Loan Agreement', group: 'finance', layout: 'memo', icon: 'rupee', prefix: 'LNA',
    desc: 'A plain-language loan with principal, interest, tenure and security.',
    subject: 'Loan Agreement',
    fieldsTable: true,
    fields: [
      ['borrower', 'Borrower', 'text', ''],
      ['lender', 'Lender', 'text', '{{company}}'],
      ['principal', 'Principal', 'text', '', '₹5,00,000'],
      ['interestRate', 'Interest rate', 'text', '9% per annum'],
      ['tenure', 'Tenure', 'text', '24 months'],
      ['repayment', 'Repayment', 'text', 'monthly instalments'],
      ['security', 'Security', 'text', 'personal guarantee'],
    ],
    body: `This loan agreement is made between {{lender}} ("the Lender") and {{borrower}} ("the Borrower").

The Lender agrees to advance a principal of {{principal}} at an interest rate of {{interestRate}}. The loan will be repaid over {{tenure}} by {{repayment}}, beginning one month after disbursement. The Borrower may prepay without penalty after giving written notice.

The loan is secured by {{security}}. Late payment may attract additional interest at the rate stated in the schedule. Events of default include non-payment, insolvency or breach of this agreement, after which the Lender may demand immediate repayment.

The Borrower confirms that the funds will be used for lawful purposes. This agreement is governed by the laws of India.`,
  },

  {
    id: 'loanSanction', label: 'Loan Sanction Letter', group: 'finance', layout: 'memo', icon: 'check', prefix: 'LSN',
    desc: 'Sanction a loan with amount, interest, EMI and disbursement date.',
    subject: 'Loan Sanction Letter',
    fieldsTable: true,
    fields: [
      ['borrower', 'Borrower', 'text', ''],
      ['amount', 'Sanctioned amount', 'text', '', '₹5,00,000'],
      ['interestRate', 'Interest rate', 'text', '9% per annum'],
      ['tenure', 'Tenure', 'text', '24 months'],
      ['emi', 'Monthly EMI', 'text', '', '₹22,850'],
      ['disbursementDate', 'Disbursement date', 'date'],
    ],
    body: `Dear {{borrower}},

We are pleased to sanction a loan of {{amount}} on the terms set out below.

Interest will be charged at {{interestRate}} for a tenure of {{tenure}}. The monthly instalment is {{emi}}, payable by the due date each month. Disbursement is scheduled for {{disbursementDate}}, subject to completion of documentation and any conditions recorded in the sanction.

This sanction is valid for thirty days and may be withdrawn if the information supplied is found to be inaccurate or if the borrower's circumstances change materially. The loan agreement and repayment schedule form part of this sanction.`,
  },

  {
    id: 'nocLoan', label: 'Loan No-Objection Certificate', group: 'finance', layout: 'memo', icon: 'check', prefix: 'NCL',
    desc: 'Confirm clearance of a loan against an asset.',
    subject: 'No Objection Certificate — Loan',
    fieldsTable: true,
    fields: [
      ['assetDetails', 'Asset', 'text', ''],
      ['loanAccount', 'Loan account', 'text', ''],
      ['clearanceDate', 'Cleared on', 'date'],
      ['purpose', 'Purpose', 'text', 'release of hypothecation'],
    ],
    body: `This no-objection certificate is issued by {{company}} in respect of the loan account {{loanAccount}} secured against {{assetDetails}}.

We confirm that all amounts due under the loan have been received and the account was cleared on {{clearanceDate}}. {{company}} has no objection to the release of the security, subject to completion of any pending documentation.

This certificate is issued for {{purpose}} and does not relieve the borrower of any obligation that survives under the loan agreement. It should be read together with the closure statement issued by the lender.`,
  },

  {
    id: 'nocProperty', label: 'Property NOC', group: 'finance', layout: 'memo', icon: 'home', prefix: 'NCP',
    desc: 'Give society or landlord consent for a property with validity.',
    subject: 'No Objection Certificate — Property',
    fieldsTable: true,
    fields: [
      ['propertyAddress', 'Property address', 'text', ''],
      ['owner', 'Owner', 'text', ''],
      ['society', 'Society / authority', 'text', ''],
      ['purpose', 'Purpose', 'text', 'leave and licence registration'],
      ['validUntil', 'Valid until', 'date'],
    ],
    body: `This no-objection certificate is issued in respect of {{propertyAddress}}.

{{company}} confirms that it has no objection to {{owner}} using the property for {{purpose}}, subject to the rules of {{society}} and applicable law. This certificate is issued in good faith and does not create any right, title or interest in the property.

The consent is valid until {{validUntil}} and may be withdrawn if the use changes or if any dues or conditions remain unmet. It should be presented with the relevant application and is not transferable without written approval.`,
  },

  {
    id: 'nocVehicle', label: 'Vehicle NOC', group: 'finance', layout: 'letter', icon: 'arrowRight', prefix: 'NCV',
    desc: 'Release a vehicle from company hypothecation with chassis and validity.',
    subject: 'No Objection Certificate — Vehicle',
    fields: [
      ['vehicleNo', 'Vehicle number', 'text', ''],
      ['chassisNo', 'Chassis number', 'text', ''],
      ['purpose', 'Purpose', 'text', 'transfer of registration'],
      ['validUntil', 'Valid until', 'date'],
    ],
    body: `Dear Sir or Madam,

This is to certify that {{company}} has no objection to the transfer or use of the vehicle bearing registration number {{vehicleNo}} and chassis number {{chassisNo}}.

The vehicle has been released from the company's hypothecation and all dues payable to us in respect of it have been settled. This certificate is issued for {{purpose}} and is valid until {{validUntil}}.

Please proceed with the necessary formalities in accordance with the applicable motor vehicle rules. This certificate does not confer ownership and should be verified against the official registration records.`,
  },

  {
    id: 'paymentUndertaking', label: 'Payment Undertaking', group: 'finance', layout: 'memo', icon: 'doc', prefix: 'PUN',
    desc: 'A written promise to pay with amount, due date and consequences.',
    subject: 'Payment Undertaking',
    fieldsTable: true,
    fields: [
      ['payee', 'Payee', 'text', ''],
      ['amount', 'Amount', 'text', '', '₹1,18,000'],
      ['dueDate', 'Due date', 'date'],
      ['purpose', 'Purpose', 'text', 'settlement of invoice INV/2026/108'],
      ['guarantee', 'Guarantee', 'text', 'personal guarantee of the signatory'],
    ],
    body: `I, {{name}}, on behalf of {{company}}, undertake to pay {{amount}} to {{payee}} on or before {{dueDate}}.

The payment relates to {{purpose}} and is supported by {{guarantee}}. If the amount is not paid by the due date, the payee may take such recovery action as is available in law, and reasonable costs of recovery may be added to the outstanding sum.

This undertaking is given voluntarily and is in addition to, not in substitution of, any other obligation owed to the payee. It is governed by the laws of India.`,
  },

  /* ============================================================
     Sales & customers
     ============================================================ */
  {
    id: 'salesOrder', label: 'Sales Order', group: 'sales', layout: 'memo', icon: 'invoice', prefix: 'SO',
    desc: 'Record a customer order with items, value, delivery and payment terms.',
    subject: 'Sales Order',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['orderRef', 'Customer PO / reference', 'text', ''],
      ['items', 'Items', 'text', ''],
      ['quantity', 'Quantity', 'number', 1],
      ['orderValue', 'Order value', 'text', '', '₹2,36,000'],
      ['deliveryDate', 'Delivery date', 'date'],
      ['paymentTerms', 'Payment terms', 'text', '50% advance, balance on delivery'],
    ],
    body: `This sales order confirms the order placed by {{customer}} for {{items}}.

The order is for {{quantity}} unit at a total value of {{orderValue}}, inclusive of applicable tax. Delivery is scheduled for {{deliveryDate}}. Payment terms are {{paymentTerms}}. The customer reference for this order is {{orderRef}}.

We will confirm the dispatch schedule and share tracking details once the order is released. Changes to quantity, specification or delivery address must be notified in writing before dispatch. This order is subject to our standard terms of sale.`,
  },

  {
    id: 'orderConfirmation', label: 'Order Confirmation', group: 'sales', layout: 'memo', icon: 'check', prefix: 'OCF',
    desc: 'Reassure the customer with order, dispatch date, value and terms.',
    subject: 'Order Confirmation',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['orderRef', 'Order reference', 'text', ''],
      ['dispatchDate', 'Expected dispatch', 'date'],
      ['amount', 'Order value', 'text', '', '₹2,36,000'],
      ['paymentTerms', 'Payment terms', 'text', '50% advance, balance on delivery'],
    ],
    body: `Dear {{customer}},

Thank you for your order. We are pleased to confirm that order {{orderRef}} has been accepted and is being prepared for dispatch on {{dispatchDate}}.

The confirmed value is {{amount}}, on the payment terms {{paymentTerms}}. Our team will share tracking details as soon as the consignment leaves our facility. Please check the delivery address and contact details on file and let us know of any change immediately.

If you would like to add items or adjust the delivery schedule, contact us before dispatch so we can update the order. Thank you for choosing {{company}}.`,
  },

  {
    id: 'priceListLetter', label: 'Price List Cover Letter', group: 'sales', layout: 'memo', icon: 'invoice', prefix: 'PLL',
    desc: 'Share a new price list with effective date, category and validity.',
    subject: 'Updated Price List',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
      ['productCategory', 'Category', 'text', ''],
      ['discount', 'Customer discount', 'text', '5% on orders above ₹1,00,000'],
      ['validUntil', 'Price list valid until', 'date'],
    ],
    body: `Dear {{customer}},

Please find attached our updated price list for {{productCategory}}, effective {{effectiveDate}}. The list reflects current material and logistics costs and replaces all earlier versions.

Your account continues to receive {{discount}}, applied at the time of order confirmation. Prices are valid until {{validUntil}} unless withdrawn earlier. Orders already confirmed at previous prices will be honoured as agreed.

We value our relationship and are happy to discuss volumes, specifications or annual arrangements that could improve your pricing. Thank you for your continued business.`,
  },

  {
    id: 'businessProposal', label: 'Business Proposal', group: 'sales', layout: 'memo', icon: 'sparkle', prefix: 'BPR',
    desc: 'A persuasive proposal with objective, scope, timeline and investment.',
    subject: 'Business Proposal',
    fieldsTable: true,
    fields: [
      ['client', 'Client', 'text', ''],
      ['objective', 'Objective', 'text', 'launch a distinct identity for the new product line'],
      ['scope', 'Scope', 'text', 'research, naming, identity and launch toolkit'],
      ['timeline', 'Timeline', 'text', '10 weeks'],
      ['investment', 'Investment', 'text', '', '₹6,80,000'],
      ['validUntil', 'Proposal valid until', 'date'],
    ],
    body: `Dear {{client}},

Thank you for the chance to propose how we can help. Our objective is to {{objective}}, and we believe the work should be clear, distinctive and built to last.

Our scope covers {{scope}}. We will work in short, visible phases with a weekly review, so decisions are made with the work in front of us. The estimated timeline is {{timeline}} from kickoff, and the investment is {{investment}} inclusive of applicable taxes.

This proposal is valid until {{validUntil}}. We would be glad to walk you through the approach and adjust the scope to fit your priorities. We look forward to building something worth noticing with you.`,
  },

  {
    id: 'statementOfWork', label: 'Statement of Work', group: 'sales', layout: 'memo', icon: 'docs', prefix: 'SOW',
    desc: 'Define deliverables, dates, fee and acceptance for a client project.',
    subject: 'Statement of Work',
    fieldsTable: true,
    fields: [
      ['client', 'Client', 'text', ''],
      ['project', 'Project', 'text', ''],
      ['deliverables', 'Deliverables', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['fee', 'Fee', 'text', '', '₹4,20,000'],
      ['acceptance', 'Acceptance criteria', 'text', 'written sign-off after two review rounds'],
    ],
    body: `This statement of work is issued under the agreement between {{company}} and {{client}} for {{project}}.

The work begins on {{startDate}} and is scheduled to finish on {{endDate}}. Deliverables: {{deliverables}}. Acceptance will be confirmed by {{acceptance}}. Each deliverable will be reviewed against the agreed brief, and consolidated feedback will be provided within five working days.

The fee for this scope is {{fee}}, payable against milestones set out in the payment schedule. Additional work outside this scope will be estimated and approved in writing before it begins. Either party may request a change through the change-control process.`,
  },

  {
    id: 'customerOnboarding', label: 'Customer Onboarding', group: 'sales', layout: 'memo', icon: 'people', prefix: 'CON',
    desc: 'Welcome a new account with contacts, kickoff date and support channel.',
    subject: 'Customer Onboarding',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['accountManager', 'Account manager', 'text', ''],
      ['kickoffDate', 'Kickoff date', 'date'],
      ['contacts', 'Key contacts', 'text', ''],
      ['supportChannel', 'Support channel', 'text', 'support@company.com'],
    ],
    body: `Dear {{customer}},

Welcome to {{company}}. We are delighted to begin working with you and have set up your account for a smooth start.

Your account manager is {{accountManager}}, who will be your main point of contact. Our kickoff is scheduled for {{kickoffDate}}. The key contacts on both sides are recorded below so that questions reach the right person quickly.

For day-to-day support, write to {{supportChannel}}. We will share a short onboarding plan, confirm access and reporting, and agree a review rhythm at the kickoff. If anything is unclear before then, contact your account manager directly.`,
  },

  {
    id: 'customerWelcome', label: 'Customer Welcome Letter', group: 'sales', layout: 'memo', icon: 'sparkle', prefix: 'CWL',
    desc: 'A warm welcome with account manager, support email and next steps.',
    subject: 'Welcome to {{company}}',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['accountManager', 'Account manager', 'text', ''],
      ['supportEmail', 'Support email', 'text', '{{companyEmail}}'],
      ['onboardingLink', 'Onboarding link', 'text', ''],
    ],
    body: `Dear {{customer}},

Thank you for choosing {{company}}. We are genuinely glad to have you with us.

Your account manager is {{accountManager}}, and our support team is available at {{supportEmail}}. To help you get started, we have prepared a short onboarding guide at {{onboardingLink}}. It covers access, billing, support hours and the quickest ways to reach us.

Our promise is simple: clear communication, careful work and no surprises. If there is anything you need, tell us early and we will sort it out. We look forward to a long and useful relationship.`,
  },

  {
    id: 'thankYouLetter', label: 'Customer Thank You', group: 'sales', layout: 'memo', icon: 'star', prefix: 'TYL',
    desc: 'A genuine thank-you that names the work and the relationship.',
    subject: 'Thank You',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['project', 'Project', 'text', ''],
      ['relationshipYears', 'Years working together', 'number', 1],
    ],
    body: `Dear {{customer}},

Thank you for trusting us with {{project}} and for the candour and care your team brought to the work. It has been a pleasure to collaborate with you over the past {{relationshipYears}} year.

The best projects are built on clear feedback and mutual respect, and this one showed both. We are proud of what we made together and grateful for the confidence you place in us.

As always, we are here when you need us. If there is anything we can improve, we would value hearing it. Thank you again for your partnership.`,
  },

  {
    id: 'customerApology', label: 'Customer Apology', group: 'sales', layout: 'memo', icon: 'mail', prefix: 'APL',
    desc: 'Own an issue, explain the fix and offer a fair remedy.',
    subject: 'Our Apology',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['incidentDate', 'Incident date', 'date'],
      ['issue', 'Issue', 'text', ''],
      ['resolution', 'Resolution', 'text', ''],
      ['compensation', 'Remedy offered', 'text', ''],
    ],
    body: `Dear {{customer}},

I am sorry for the experience you had on {{incidentDate}} regarding {{issue}}. You were not treated to the standard we expect of ourselves, and the responsibility is ours.

Here is what we have done: {{resolution}}. To make amends, we are offering {{compensation}}. We have also reviewed the process that allowed this to happen and put additional checks in place.

We value your trust and would welcome the chance to discuss this with you directly. Thank you for telling us what went wrong; it helps us do better.`,
  },

  {
    id: 'serviceReport', label: 'Service Report', group: 'sales', layout: 'memo', icon: 'sliders', prefix: 'SRV',
    desc: 'Record a service visit with issue, action and final status.',
    subject: 'Service Report',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['serviceDate', 'Service date', 'date'],
      ['engineer', 'Engineer', 'text', ''],
      ['issue', 'Reported issue', 'text', ''],
      ['action', 'Action taken', 'text', ''],
      ['status', 'Status', 'select', 'Resolved', '', ['Resolved', 'Partially resolved', 'Follow-up required', 'Escalated']],
    ],
    body: `This report records the service visit at {{customer}} on {{serviceDate}} by {{engineer}}.

Reported issue: {{issue}}. Action taken: {{action}}. A functional check was carried out before closing the visit, and the customer contact was briefed on the work done. Current status: {{status}}.

Any parts replaced are listed in the attached schedule. Where a follow-up is required, the next visit will be scheduled with the customer. Please retain this report for warranty and service-history records.`,
  },

  {
    id: 'installationCertificate', label: 'Installation Certificate', group: 'sales', layout: 'memo', icon: 'check', prefix: 'INS',
    desc: 'Certify equipment installed with serial, site and engineer.',
    subject: 'Installation Certificate',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['equipment', 'Equipment', 'text', ''],
      ['serial', 'Serial number', 'text', ''],
      ['siteName', 'Site', 'text', ''],
      ['installedOn', 'Installed on', 'date'],
      ['engineer', 'Engineer', 'text', ''],
    ],
    body: `This certificate confirms that {{equipment}}, serial number {{serial}}, was installed at {{siteName}} for {{customer}} on {{installedOn}}.

The installation was carried out by {{engineer}} and completed in accordance with the agreed specification. Functional tests were performed and the equipment was handed over in working condition.

The customer contact was shown basic operation, safety controls and the support process. This certificate marks the start of the warranty period, subject to the warranty terms. Please keep it with the equipment documents.`,
  },

  {
    id: 'warrantyCertificate', label: 'Warranty Certificate', group: 'sales', layout: 'memo', icon: 'award', prefix: 'WRN',
    desc: 'Issue clear warranty cover with product, serial, period and exclusions.',
    subject: 'Warranty Certificate',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['product', 'Product', 'text', ''],
      ['serial', 'Serial number', 'text', ''],
      ['purchaseDate', 'Purchase date', 'date'],
      ['warrantyMonths', 'Warranty (months)', 'number', 12],
      ['coverage', 'Coverage', 'text', 'manufacturing defects and repair or replacement'],
    ],
    body: `This warranty certificate is issued to {{customer}} for {{product}}, serial number {{serial}}, purchased on {{purchaseDate}}.

The product is covered for {{warrantyMonths}} months from the purchase date against {{coverage}}. The remedy will be repair or replacement at the company's discretion, provided the product is used as intended and installed by an approved technician.

The warranty does not cover accidental damage, misuse, unauthorised repair, normal wear or damage caused by power surges or unsuitable operating conditions. Proof of purchase is required for any claim. Service during warranty does not extend the warranty period.`,
  },

  {
    id: 'amcAgreement', label: 'Annual Maintenance Contract', group: 'sales', layout: 'memo', icon: 'sessions', prefix: 'AMC',
    desc: 'Set equipment, term, visits, fee and response time for maintenance.',
    subject: 'Annual Maintenance Contract',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['equipment', 'Equipment covered', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['visits', 'Scheduled visits', 'number', 4],
      ['fee', 'Annual fee', 'text', '', '₹48,000'],
      ['responseTime', 'Response time', 'text', 'within 24 hours'],
    ],
    body: `This annual maintenance contract is between {{company}} and {{customer}} for {{equipment}}.

The contract runs from {{startDate}} to {{endDate}} and includes {{visits}} scheduled preventive visits. The annual fee is {{fee}}, payable in advance. Emergency support will be provided within {{responseTime}} during business hours.

Preventive visits include inspection, cleaning, calibration where applicable, and a written service report. Parts and consumables are charged separately unless expressly included. The customer will provide safe access and a reasonable working environment.

Either party may terminate for material breach with thirty days written notice. Renewal terms will be shared at least sixty days before expiry.`,
  },

  {
    id: 'renewalNotice', label: 'Renewal Notice', group: 'sales', layout: 'memo', icon: 'sessions', prefix: 'RNW',
    desc: 'Remind a customer about expiry, renewal fee and grace period.',
    subject: 'Subscription Renewal',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['subscription', 'Subscription', 'text', ''],
      ['expiryDate', 'Expiry date', 'date'],
      ['renewalFee', 'Renewal fee', 'text', '', '₹1,20,000'],
      ['gracePeriod', 'Grace period', 'text', '15 days'],
    ],
    body: `Dear {{customer}},

Your {{subscription}} subscription is due to expire on {{expiryDate}}. We would like to make renewal simple and uninterrupted.

The renewal fee is {{renewalFee}} for the next term. A grace period of {{gracePeriod}} applies after expiry, during which access continues while renewal is completed. After the grace period, some services may be suspended until payment is received.

If your needs have changed, we would be glad to review the plan with you. Renew before the expiry date to keep your settings, history and support continuity. Thank you for continuing with {{company}}.`,
  },

  {
    id: 'priceIncreaseNotice', label: 'Price Increase Notice', group: 'sales', layout: 'memo', icon: 'minus', prefix: 'PIN',
    desc: 'Announce a price change with effective date, percentage and reason.',
    subject: 'Price Revision Notice',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
      ['productCategory', 'Category', 'text', ''],
      ['increasePercent', 'Increase', 'text', '6%'],
      ['reason', 'Reason', 'text', 'sustained increases in material and logistics costs'],
    ],
    body: `Dear {{customer}},

We are writing to let you know about a price revision for {{productCategory}}, effective {{effectiveDate}}.

Prices will increase by {{increasePercent}}. The change is necessary because of {{reason}}. We have worked to absorb as much of the increase as possible and have kept the revision below the full cost impact.

Orders confirmed before the effective date will be honoured at the current prices. Your account terms and service commitments are unchanged. We would be glad to discuss volume arrangements or an annual price agreement if that would help your planning. Thank you for your understanding and continued partnership.`,
  },

  {
    id: 'discontinuedNotice', label: 'Product Discontinuation', group: 'sales', layout: 'memo', icon: 'minus', prefix: 'DSC',
    desc: 'Tell customers about a discontinued product with last order and support dates.',
    subject: 'Product Discontinuation Notice',
    fieldsTable: true,
    fields: [
      ['customer', 'Customer', 'text', ''],
      ['product', 'Product', 'text', ''],
      ['lastOrderDate', 'Last order date', 'date'],
      ['supportEndDate', 'Support ends', 'date'],
      ['replacement', 'Recommended replacement', 'text', ''],
    ],
    body: `Dear {{customer}},

We are writing to let you know that {{product}} will be discontinued. The last date for new orders is {{lastOrderDate}}, after which we will fulfil existing commitments but not accept new orders.

We will continue to provide support and service for units already supplied until {{supportEndDate}}. Spare parts availability during that period will follow the standard product support policy. Our recommended replacement is {{replacement}}, and our team can advise on migration and compatibility.

We know changes like this take planning. Please contact your account manager to discuss quantities, transition timing or a migration plan. Thank you for your continued business.`,
  },

  /* ============================================================
     Procurement
     ============================================================ */
  {
    id: 'purchaseRequisition', label: 'Purchase Requisition', group: 'procurement', layout: 'memo', icon: 'invoice', prefix: 'PRQ',
    desc: 'Raise an internal request with item, justification, budget and due date.',
    subject: 'Purchase Requisition',
    fieldsTable: true,
    fields: [
      ['requestingDept', 'Requesting department', 'text', '{{department}}'],
      ['item', 'Item / service', 'text', ''],
      ['quantity', 'Quantity', 'number', 1],
      ['justification', 'Justification', 'text', ''],
      ['requiredBy', 'Required by', 'date'],
      ['budget', 'Budget', 'text', '₹75,000'],
    ],
    body: `This purchase requisition is raised by {{requestingDept}} for {{item}}.

Quantity required: {{quantity}}. Budget indicated: {{budget}}. Required by: {{requiredBy}}. Justification: {{justification}}. The request has been reviewed by the department head and is aligned with the current operating plan.

Procurement will source approved vendors, confirm specifications and obtain the necessary approvals before placing an order. Any change in quantity, specification or timing should be notified promptly so that sourcing can be adjusted.`,
  },

  {
    id: 'rfq', label: 'Request for Quotation', group: 'procurement', layout: 'memo', icon: 'mail', prefix: 'RFQ',
    desc: 'Ask vendors to quote with specifications, quantity and reply deadline.',
    subject: 'Request for Quotation',
    fieldsTable: true,
    fields: [
      ['vendor', 'Vendor', 'text', ''],
      ['material', 'Material / service', 'text', ''],
      ['quantity', 'Quantity', 'number', 1],
      ['specifications', 'Specifications', 'text', ''],
      ['quoteBy', 'Quote by', 'date'],
      ['deliverySite', 'Delivery site', 'text', ''],
    ],
    body: `Dear {{vendor}},

{{company}} invites your quotation for {{material}}.

The requirement is for {{quantity}} unit to the following specification: {{specifications}}. Delivery will be to {{deliverySite}}. Please confirm whether you can meet the requirement and the earliest delivery date.

Your quotation should state unit price, taxes, freight, payment terms and validity. Send it to {{companyEmail}} by {{quoteBy}}. Please also share samples, certifications or references where relevant.

This request is not a commitment to purchase. We will evaluate quotations against price, quality, delivery and compliance with the specification.`,
  },

  {
    id: 'vendorRegistration', label: 'Vendor Registration Form', group: 'procurement', layout: 'memo', icon: 'people', prefix: 'VRG',
    desc: 'Collect vendor identity, tax, contact and bank details in one form.',
    subject: 'Vendor Registration Form',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor name', 'text', ''],
      ['category', 'Category', 'text', ''],
      ['taxId', 'GSTIN / tax ID', 'text', ''],
      ['contactPerson', 'Contact person', 'text', ''],
      ['bankDetails', 'Bank details', 'text', ''],
    ],
    body: `This form registers {{vendorName}} as a prospective vendor with {{company}} in the category {{category}}.

Please provide your tax registration number ({{taxId}}), primary contact ({{contactPerson}}), registered address, bank details ({{bankDetails}}) and copies of the documents listed in the attached checklist. Information must match the legal entity that will issue invoices.

Registration does not guarantee orders. Vendors are onboarded subject to document verification, compliance checks and business need. Changes to ownership, bank details or tax status must be notified immediately. Information supplied will be handled in accordance with our privacy policy.`,
  },

  {
    id: 'vendorApproval', label: 'Vendor Approval Letter', group: 'procurement', layout: 'memo', icon: 'check', prefix: 'VAP',
    desc: 'Approve a vendor with category, code and standard payment terms.',
    subject: 'Vendor Approval',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['category', 'Category', 'text', ''],
      ['approvedOn', 'Approved on', 'date'],
      ['vendorCode', 'Vendor code', 'text', ''],
      ['paymentTerms', 'Payment terms', 'text', 'Net 30 days'],
    ],
    body: `Dear {{vendorName}},

We are pleased to confirm that you have been approved as a vendor for {{company}} in the category {{category}}, effective {{approvedOn}}.

Your vendor code is {{vendorCode}}. Please quote it on all invoices and correspondence. Standard payment terms are {{paymentTerms}}, subject to receipt of a valid tax invoice and satisfactory delivery or acceptance.

Approval is based on the information and documents supplied and may be reviewed periodically. Any change in ownership, tax status, bank details or compliance position must be notified in writing. Purchase orders are required before work or supply begins.`,
  },

  {
    id: 'vendorNda', label: 'Vendor NDA', group: 'procurement', layout: 'memo', icon: 'close', prefix: 'VND',
    desc: 'Protect shared information with a vendor using a mutual NDA.',
    subject: 'Vendor Non-Disclosure Agreement',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['purpose', 'Purpose', 'text', 'evaluating and delivering the proposed engagement'],
      ['effectiveDate', 'Effective date', 'date'],
      ['duration', 'Confidentiality period', 'text', '3 years'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This non-disclosure agreement is between {{company}} and {{vendorName}} and takes effect on {{effectiveDate}}.

Both parties may share confidential information for the purpose of {{purpose}}. Each party will use the information only for that purpose, protect it with reasonable care, and disclose it only to staff and advisers who need to know and are bound by confidentiality.

The obligations continue for {{duration}} after the engagement ends. They do not apply to information that is public without breach, independently developed, or required to be disclosed by law after notice.

On request, each party will return or destroy the other's confidential material. This agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'goodsReceipt', label: 'Goods Receipt Note', group: 'procurement', layout: 'memo', icon: 'check', prefix: 'GRC',
    desc: 'Record received goods against a purchase order with inspection.',
    subject: 'Goods Receipt Note',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['poRef', 'Purchase order', 'text', ''],
      ['items', 'Items', 'text', ''],
      ['receivedQty', 'Quantity received', 'number', 1],
      ['receivedOn', 'Received on', 'date'],
      ['inspectedBy', 'Inspected by', 'text', ''],
    ],
    body: `This note records goods received from {{vendorName}} against purchase order {{poRef}}.

Items: {{items}}. Quantity received: {{receivedQty}}. Received on: {{receivedOn}}. Inspected by: {{inspectedBy}}. The consignment was checked for quantity, visible condition and conformity with the order at the time of receipt.

Acceptance is subject to detailed inspection where required. Any shortage, damage or specification mismatch must be recorded on the delivery documents and notified to the vendor within the agreed period. Payment will be processed after acceptance and a valid tax invoice.`,
  },

  {
    id: 'inspectionReport', label: 'Inspection Report', group: 'procurement', layout: 'memo', icon: 'search', prefix: 'ISP',
    desc: 'Document an inspection with batch, results and follow-up action.',
    subject: 'Inspection Report',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['batchNo', 'Batch / lot', 'text', ''],
      ['inspectedOn', 'Inspected on', 'date'],
      ['inspector', 'Inspector', 'text', ''],
      ['result', 'Result', 'select', 'Accepted', '', ['Accepted', 'Accepted with deviation', 'Rejected', 'Hold']],
      ['remarks', 'Remarks', 'text', ''],
    ],
    body: `This inspection report covers material received from {{vendorName}}, batch or lot {{batchNo}}, inspected on {{inspectedOn}} by {{inspector}}.

The inspection checked quantity, dimensions, finish and compliance with the approved specification. Result: {{result}}. Remarks: {{remarks}}.

Where a deviation is recorded, production or procurement will decide whether to accept with concession, rework, replace or reject. The vendor will be informed in writing and any corrective action tracked. This report forms part of the quality record for the purchase.`,
  },

  {
    id: 'goodsRejection', label: 'Goods Rejection Note', group: 'procurement', layout: 'memo', icon: 'minus', prefix: 'GRJ',
    desc: 'Reject a consignment with reason, quantity and return deadline.',
    subject: 'Rejection of Goods',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['poRef', 'Purchase order', 'text', ''],
      ['item', 'Item', 'text', ''],
      ['rejectedQty', 'Rejected quantity', 'number', 1],
      ['reason', 'Reason', 'text', ''],
      ['returnBy', 'Return by', 'date'],
    ],
    body: `Dear {{vendorName}},

We are unable to accept the goods supplied against purchase order {{poRef}}.

Item: {{item}}. Rejected quantity: {{rejectedQty}}. Reason: {{reason}}. The goods are being held for return and must be collected by {{returnBy}}. Photographs and inspection notes are attached.

Please arrange replacement or collection promptly and issue a credit note for the rejected value. Freight and handling costs arising from the rejection may be recoverable from you under the order terms. We would welcome a corrective action plan to prevent recurrence.`,
  },

  {
    id: 'vendorReview', label: 'Vendor Performance Review', group: 'procurement', layout: 'memo', icon: 'star', prefix: 'VPR',
    desc: 'Score a vendor on quality, delivery and cooperation with a clear action.',
    subject: 'Vendor Performance Review',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['reviewPeriod', 'Review period', 'text', 'Q2 FY 2025-26'],
      ['qualityScore', 'Quality score (1-5)', 'number', 4],
      ['deliveryScore', 'Delivery score (1-5)', 'number', 4],
      ['overallRating', 'Overall rating (1-5)', 'number', 4],
      ['action', 'Action', 'text', 'retain on the approved vendor list'],
    ],
    body: `This review assesses the performance of {{vendorName}} for {{reviewPeriod}}.

Quality was rated {{qualityScore}} out of 5, delivery performance {{deliveryScore}} out of 5, and the overall rating is {{overallRating}}. The assessment considered specification compliance, on-time delivery, responsiveness and resolution of issues.

Action agreed: {{action}}. Where improvement is required, the vendor will be asked for a short corrective action plan and a follow-up review date. Vendors scoring below the approved threshold may be placed on watch, invited to re-tender or removed from the approved list.`,
  },

  {
    id: 'rateContract', label: 'Rate Contract', group: 'procurement', layout: 'memo', icon: 'invoice', prefix: 'RTC',
    desc: 'Fix rates for recurring items over a validity period.',
    subject: 'Rate Contract',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['items', 'Items covered', 'text', ''],
      ['rate', 'Agreed rate', 'text', '', '₹1,250 per unit'],
      ['validFrom', 'Valid from', 'date'],
      ['validTo', 'Valid to', 'date'],
      ['paymentTerms', 'Payment terms', 'text', 'Net 30 days'],
    ],
    body: `This rate contract is between {{company}} and {{vendorName}} for the supply of {{items}}.

The agreed rate is {{rate}} and remains fixed for the contract period from {{validFrom}} to {{validTo}}. Payment terms are {{paymentTerms}}. Quantities are indicative; actual orders will be placed by purchase order and may vary with business need.

The vendor will maintain quality, capacity and delivery performance throughout the period. Rates may be reviewed only by written agreement. Either party may terminate for material breach with thirty days notice. All other terms of the approved vendor agreement continue to apply.`,
  },

  {
    id: 'empanelment', label: 'Vendor Empanelment Letter', group: 'procurement', layout: 'memo', icon: 'award', prefix: 'EMP',
    desc: 'Empanel a vendor for a category with scope and validity.',
    subject: 'Vendor Empanelment',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['category', 'Category', 'text', ''],
      ['empanelledOn', 'Empanelled on', 'date'],
      ['validUntil', 'Valid until', 'date'],
      ['scope', 'Scope of empanelment', 'text', ''],
    ],
    body: `Dear {{vendorName}},

We are pleased to inform you that {{company}} has empanelled you in the category {{category}}, effective {{empanelledOn}}.

The empanelment covers {{scope}} and is valid until {{validUntil}}. It indicates that you meet our registration, compliance and capability requirements and may be invited to quote for relevant requirements. It does not guarantee a minimum volume of work.

Please keep your compliance documents, insurance and contact details current. We may review the empanelment at renewal or if performance or compliance falls below the expected standard. Purchase orders will govern each specific engagement.`,
  },

  {
    id: 'vendorDeactivation', label: 'Vendor Deactivation', group: 'procurement', layout: 'memo', icon: 'minus', prefix: 'VDA',
    desc: 'Deactivate a vendor with reason, effective date and outstanding position.',
    subject: 'Vendor Deactivation',
    fieldsTable: true,
    fields: [
      ['vendorName', 'Vendor', 'text', ''],
      ['deactivatedOn', 'Deactivated on', 'date'],
      ['reason', 'Reason', 'text', ''],
      ['outstanding', 'Outstanding position', 'text', ''],
    ],
    body: `Dear {{vendorName}},

This letter confirms that your registration as a vendor for {{company}} is deactivated with effect from {{deactivatedOn}}.

The reason for deactivation is {{reason}}. Outstanding invoices and obligations are recorded as follows: {{outstanding}}. Deactivation means that no new purchase orders will be issued unless you are re-registered in future.

Please complete any open deliveries, warranties or support commitments and settle outstanding documents. You may apply for re-registration after addressing the reason for deactivation. We thank you for your past service and will confirm closure of the account in writing.`,
  },

  /* ============================================================
     Projects & operations
     ============================================================ */
  {
    id: 'projectCharter', label: 'Project Charter', group: 'projects', layout: 'memo', icon: 'docs', prefix: 'PCH',
    desc: 'Authorise a project with objective, sponsor, budget and dates.',
    subject: 'Project Charter',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['sponsor', 'Sponsor', 'text', ''],
      ['manager', 'Project manager', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'Target completion', 'date'],
      ['budget', 'Budget', 'text', '', '₹12,00,000'],
      ['objective', 'Objective', 'text', ''],
    ],
    body: `This charter authorises {{projectName}} and sets out its mandate.

Sponsor: {{sponsor}}. Project manager: {{manager}}. The project begins on {{startDate}} and is targeted for completion by {{endDate}}, with a budget of {{budget}}.

Objective: {{objective}}. Success will be measured against the agreed outcomes, schedule and budget. The sponsor will approve scope changes and resolve escalations. The project manager will maintain the plan, risks, issues and status reporting.

This charter remains in force until the project is closed or formally re-baselined. Any material change to scope, cost or timeline requires sponsor approval and a revised version of this document.`,
  },

  {
    id: 'kickoffNotice', label: 'Project Kickoff Notice', group: 'projects', layout: 'memo', icon: 'bolt', prefix: 'KOF',
    desc: 'Invite the team to a kickoff with agenda, venue and attendees.',
    subject: 'Project Kickoff',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['kickoffDate', 'Kickoff date', 'date'],
      ['venue', 'Venue / link', 'text', ''],
      ['attendees', 'Attendees', 'text', ''],
      ['agendaItems', 'Agenda', 'text', ''],
    ],
    body: `{{projectName}} will kick off on {{kickoffDate}} at {{venue}}.

Attendees: {{attendees}}. The purpose is to align on the objective, scope, roles, plan and working rhythm before delivery begins. Please come prepared with any dependencies, constraints or questions from your area.

Agenda: {{agendaItems}}. The project manager will circulate the plan, decision log and action tracker after the meeting. If you cannot attend, send a delegate and share your input in advance.

This kickoff marks the start of the project. Changes to scope or dates after this point will follow the change-control process.`,
  },

  {
    id: 'statusReport', label: 'Project Status Report', group: 'projects', layout: 'memo', icon: 'sliders', prefix: 'PSR',
    desc: 'A weekly status with progress, spend, risks and next steps.',
    subject: 'Project Status Report',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['reportPeriod', 'Period', 'text', 'Week 8'],
      ['progress', 'Progress', 'text', ''],
      ['budgetUsed', 'Budget used', 'text', ''],
      ['risks', 'Risks / issues', 'text', ''],
      ['nextSteps', 'Next steps', 'text', ''],
    ],
    body: `Status report for {{projectName}}, covering {{reportPeriod}}.

Progress: {{progress}}. Budget used: {{budgetUsed}}. The current position is assessed against the baseline plan, with any variance explained below.

Risks and issues: {{risks}}. Each item has an owner and a mitigation or decision date. Next steps: {{nextSteps}}. Decisions required from the sponsor or steering group are flagged separately.

Please review and raise corrections within two working days. The next report will be issued at the agreed cadence.`,
  },

  {
    id: 'closureReport', label: 'Project Closure Report', group: 'projects', layout: 'memo', icon: 'check', prefix: 'PCR',
    desc: 'Close a project with outcome, deliverables and lessons.',
    subject: 'Project Closure Report',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['closedOn', 'Closed on', 'date'],
      ['outcome', 'Outcome', 'text', ''],
      ['deliverables', 'Deliverables accepted', 'text', ''],
      ['lessons', 'Lessons', 'text', ''],
    ],
    body: `{{projectName}} was formally closed on {{closedOn}}.

Outcome: {{outcome}}. Deliverables accepted: {{deliverables}}. The final scope, cost and schedule have been reconciled against the approved baseline, and any residual actions have been transferred to the owning team.

Lessons: {{lessons}}. These have been shared with the delivery team and, where relevant, added to the practice knowledge base. Outstanding warranties, support obligations and documentation have been handed over to operations.

With the closure of this report, the project team is released and the project account may be closed. Thank you to everyone who contributed.`,
  },

  {
    id: 'changeRequest', label: 'Change Request', group: 'projects', layout: 'memo', icon: 'swap', prefix: 'CHR',
    desc: 'Request a scope change with impact and a decision owner.',
    subject: 'Change Request',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['change', 'Requested change', 'text', ''],
      ['impact', 'Impact', 'text', ''],
      ['requestedBy', 'Requested by', 'text', ''],
      ['decisionBy', 'Decision by', 'date'],
    ],
    body: `This change request concerns {{projectName}}.

Requested change: {{change}}. Impact on scope, schedule, cost and quality: {{impact}}. Requested by: {{requestedBy}}.

The project manager has assessed the change against the approved baseline. If approved, the plan and budget will be updated and the change recorded in the decision log. If rejected, the project will continue under the current baseline.

A decision is required by {{decisionBy}} so that delivery is not delayed. Work on the change must not begin until written approval is received.`,
  },

  {
    id: 'riskRegister', label: 'Risk Register', group: 'projects', layout: 'memo', icon: 'filter', prefix: 'RSK',
    desc: 'Log a project risk with likelihood, impact, owner and mitigation.',
    subject: 'Risk Register Entry',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['risk', 'Risk', 'text', ''],
      ['likelihood', 'Likelihood', 'select', 'Medium', '', ['Low', 'Medium', 'High']],
      ['impact', 'Impact', 'select', 'High', '', ['Low', 'Medium', 'High']],
      ['owner', 'Risk owner', 'text', ''],
      ['mitigation', 'Mitigation', 'text', ''],
    ],
    body: `Project: {{projectName}}. Risk: {{risk}}.

Likelihood is rated {{likelihood}} and impact {{impact}}. The risk owner is {{owner}}, who is responsible for monitoring triggers and driving the response.

Mitigation: {{mitigation}}. The residual rating will be reassessed at each project review. If the risk materialises, it will be converted into an issue with an assigned action and target date.

This entry is part of the project risk register and should be read with the current status report. Material changes in rating must be escalated to the sponsor.`,
  },

  {
    id: 'meetingMinutes', label: 'Meeting Minutes', group: 'projects', layout: 'memo', icon: 'people', prefix: 'MIN',
    desc: 'Capture decisions and actions from a meeting, with owners.',
    subject: 'Minutes of Meeting',
    fieldsTable: true,
    fields: [
      ['meetingTitle', 'Meeting', 'text', ''],
      ['meetingDate', 'Date', 'date'],
      ['chair', 'Chair', 'text', ''],
      ['attendees', 'Attendees', 'text', ''],
      ['decisions', 'Decisions', 'text', ''],
      ['actions', 'Actions', 'text', ''],
    ],
    body: `Minutes of {{meetingTitle}}, held on {{meetingDate}} and chaired by {{chair}}.

Attendees: {{attendees}}. The agenda was covered in the agreed order, and the discussion is summarised below.

Decisions: {{decisions}}. Actions: {{actions}}. Each action has an owner and a due date in the action tracker. Any correction to these minutes should be sent within three working days; otherwise they will be treated as the agreed record.

The next meeting date and draft agenda will be circulated with the action updates.`,
  },

  {
    id: 'actionItems', label: 'Action Item Log', group: 'projects', layout: 'memo', icon: 'check', prefix: 'ACT',
    desc: 'Track an action, its owner, due date and current status.',
    subject: 'Action Item Log',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['owner', 'Owner', 'text', ''],
      ['action', 'Action', 'text', ''],
      ['dueDate', 'Due date', 'date'],
      ['status', 'Status', 'select', 'Open', '', ['Open', 'In progress', 'Blocked', 'Done']],
    ],
    body: `Project: {{projectName}}. Action: {{action}}.

Owner: {{owner}}. Due date: {{dueDate}}. Current status: {{status}}.

The owner will update the status at each project review and flag any blocker with the support needed. Actions that are overdue without an agreed extension will be escalated to the project manager. Completed actions will be closed with a short note on the outcome and any evidence attached.

This log is the single source of truth for actions arising from meetings and reviews.`,
  },

  {
    id: 'decisionLog', label: 'Decision Log', group: 'projects', layout: 'memo', icon: 'doc', prefix: 'DLE',
    desc: 'Record a project decision, its owner and the reasoning behind it.',
    subject: 'Decision Log Entry',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['decision', 'Decision', 'text', ''],
      ['decisionDate', 'Decision date', 'date'],
      ['owner', 'Decision owner', 'text', ''],
      ['rationale', 'Rationale', 'text', ''],
    ],
    body: `Project: {{projectName}}. Decision: {{decision}}.

Decision date: {{decisionDate}}. Owner: {{owner}}.

Rationale: {{rationale}}. The options considered included the recommended course and the main alternatives. The decision has been checked against the project objective, constraints and risk appetite.

This decision is recorded so that the team can work from a shared understanding and avoid reopening settled questions without new information. If circumstances change materially, a new decision should be recorded rather than editing history.`,
  },

  {
    id: 'lessonsLearned', label: 'Lessons Learned', group: 'projects', layout: 'memo', icon: 'sparkle', prefix: 'LL',
    desc: 'Capture what worked, what did not and a concrete recommendation.',
    subject: 'Lessons Learned',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['phase', 'Phase reviewed', 'text', 'Delivery'],
      ['whatWorked', 'What worked', 'text', ''],
      ['whatDidNot', 'What did not', 'text', ''],
      ['recommendation', 'Recommendation', 'text', ''],
    ],
    body: `This review captures lessons from {{projectName}}, focusing on the {{phase}} phase.

What worked: {{whatWorked}}. What did not: {{whatDidNot}}. The observations are based on the team review and project records, not on individual blame.

Recommendation: {{recommendation}}. The owning practice lead will decide whether to adopt it as a standard, trial it on the next project, or close it as not useful. Actions will be tracked in the practice improvement log and reviewed at the next quarterly retrospective.`,
  },

  {
    id: 'stakeholderUpdate', label: 'Stakeholder Update', group: 'projects', layout: 'memo', icon: 'people', prefix: 'STK',
    desc: 'A short executive update with highlights, blockers and asks.',
    subject: 'Stakeholder Update',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['stakeholders', 'Stakeholders', 'text', ''],
      ['reportPeriod', 'Period', 'text', ''],
      ['highlights', 'Highlights', 'text', ''],
      ['blockers', 'Blockers / asks', 'text', ''],
    ],
    body: `Update for {{stakeholders}} on {{projectName}} for {{reportPeriod}}.

Highlights: {{highlights}}. The project remains aligned to the agreed outcomes unless noted below.

Blockers and asks: {{blockers}}. Each item names the decision or support required and the date by which it is needed. Without it, the affected workstream may move.

The next update will follow at the agreed cadence. For detail, see the full status report and decision log.`,
  },

  {
    id: 'resourceRequest', label: 'Resource Request', group: 'projects', layout: 'memo', icon: 'people', prefix: 'RSR',
    desc: 'Ask for a role with skills, duration and a business justification.',
    subject: 'Resource Request',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['role', 'Role', 'text', ''],
      ['skills', 'Skills required', 'text', ''],
      ['duration', 'Duration', 'text', '3 months'],
      ['startDate', 'Needed from', 'date'],
      ['justification', 'Justification', 'text', ''],
    ],
    body: `{{projectName}} requires additional resource for the role of {{role}}.

Skills required: {{skills}}. Duration: {{duration}}, starting {{startDate}}. Justification: {{justification}}.

The resource will report to the project manager and work against the agreed plan. A named person, an internal loan or an approved contractor may be considered. Any onboarding, equipment or access needs should be confirmed before the start date.

Please confirm availability or propose an alternative by the date discussed at the resourcing review so the plan can be adjusted without affecting delivery.`,
  },

  {
    id: 'timesheet', label: 'Timesheet', group: 'projects', layout: 'memo', icon: 'sessions', prefix: 'TSH',
    desc: 'Record a week of project hours, tasks and approval.',
    subject: 'Timesheet',
    fieldsTable: true,
    fields: [
      ['weekEnding', 'Week ending', 'date'],
      ['projectName', 'Project', 'text', ''],
      ['hours', 'Total hours', 'number', 40],
      ['task', 'Main tasks', 'text', ''],
      ['approver', 'Approver', 'text', ''],
    ],
    body: `Timesheet for {{name}} for the week ending {{weekEnding}}.

Project: {{projectName}}. Total hours recorded: {{hours}}. Main tasks: {{task}}.

The entries reflect time actually worked and exclude breaks, leave and non-project activity unless the timesheet system provides a separate line. Overtime is recorded only where it has been approved in advance.

Approval by {{approver}} confirms that the hours are accurate and chargeable to the project or cost centre indicated. Corrections must be submitted before the payroll or billing cut-off.`,
  },

  {
    id: 'milestoneSignoff', label: 'Milestone Sign-off', group: 'projects', layout: 'memo', icon: 'check', prefix: 'MSO',
    desc: 'Accept a completed milestone with date, accepted by and notes.',
    subject: 'Milestone Acceptance',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['milestone', 'Milestone', 'text', ''],
      ['completedOn', 'Completed on', 'date'],
      ['acceptedBy', 'Accepted by', 'text', ''],
      ['notes', 'Notes', 'text', ''],
    ],
    body: `This sign-off confirms acceptance of the milestone "{{milestone}}" for {{projectName}}.

The milestone deliverables were completed on {{completedOn}} and reviewed against the acceptance criteria. Accepted by: {{acceptedBy}}. Notes: {{notes}}.

Acceptance releases the milestone payment or moves the project to the next phase, as set out in the plan. Any minor items recorded above will be closed through the action tracker and do not prevent acceptance. Defects that materially affect the deliverable must be resolved before final acceptance.

This sign-off should be filed with the project closure records.`,
  },

  {
    id: 'uatSignoff', label: 'UAT Sign-off', group: 'projects', layout: 'memo', icon: 'check', prefix: 'UAT',
    desc: 'Accept a release after user testing, noting defects and approval.',
    subject: 'User Acceptance Testing Sign-off',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['release', 'Release / version', 'text', ''],
      ['testedOn', 'Tested on', 'date'],
      ['tester', 'Test lead', 'text', ''],
      ['defectsOpen', 'Open defects', 'text', ''],
      ['accepted', 'Accepted', 'select', 'Yes with conditions', '', ['Yes', 'Yes with conditions', 'No']],
    ],
    body: `User acceptance testing for {{projectName}}, release {{release}}, was completed on {{testedOn}}.

Test lead: {{tester}}. Open defects: {{defectsOpen}}. The test cases, evidence and defect log are attached to the project record.

Acceptance status: {{accepted}}. Where acceptance is conditional, the listed items must be fixed by the agreed date and re-tested. Critical or high-severity defects block go-live unless a documented exception is approved by the business owner.

This sign-off confirms that the business is satisfied the release meets the agreed requirements.`,
  },

  {
    id: 'goLiveApproval', label: 'Go-Live Approval', group: 'projects', layout: 'memo', icon: 'bolt', prefix: 'GLA',
    desc: 'Approve a release with date, rollback plan and support window.',
    subject: 'Go-Live Approval',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['goLiveDate', 'Go-live date', 'date'],
      ['approver', 'Approver', 'text', ''],
      ['rollbackPlan', 'Rollback plan', 'text', ''],
      ['supportWindow', 'Support window', 'text', ''],
    ],
    body: `Go-live for {{projectName}} is approved for {{goLiveDate}} by {{approver}}.

The release has passed the required testing and readiness checks. The rollback plan is: {{rollbackPlan}}. The support window is: {{supportWindow}}, during which the team will monitor and respond to incidents.

The change freeze and communications plan apply from the approved time. Any condition recorded below must be completed before release. If a critical issue emerges during the support window, the rollback plan will be invoked by the release manager in consultation with the business owner.

This approval is valid only for the release and date stated.`,
  },

  {
    id: 'incidentReport', label: 'Incident Report', group: 'projects', layout: 'memo', icon: 'bolt', prefix: 'INR',
    desc: 'Record a service incident with impact, duration and immediate action.',
    subject: 'Incident Report',
    fieldsTable: true,
    fields: [
      ['incidentDate', 'Incident date', 'date'],
      ['service', 'Service affected', 'text', ''],
      ['impact', 'Impact', 'text', ''],
      ['duration', 'Duration', 'text', ''],
      ['rootCause', 'Root cause', 'text', ''],
      ['action', 'Immediate action', 'text', ''],
    ],
    body: `An incident occurred on {{incidentDate}} affecting {{service}}.

Impact: {{impact}}. Duration: {{duration}}. Root cause (preliminary): {{rootCause}}. Immediate action: {{action}}.

The service has been restored and monitoring confirms stability. A root-cause analysis will follow where required, with corrective and preventive actions tracked to closure. Affected users and stakeholders have been informed in line with the communications plan.

This report is an initial record and may be updated as the investigation progresses. Timestamps are recorded in the incident system.`,
  },

  {
    id: 'rootCause', label: 'Root Cause Analysis', group: 'projects', layout: 'memo', icon: 'search', prefix: 'RCA',
    desc: 'Analyse an incident with cause, evidence and corrective actions.',
    subject: 'Root Cause Analysis',
    fieldsTable: true,
    fields: [
      ['incidentRef', 'Incident reference', 'text', ''],
      ['analysisDate', 'Analysis date', 'date'],
      ['cause', 'Root cause', 'text', ''],
      ['evidence', 'Evidence', 'text', ''],
      ['correctiveAction', 'Corrective action', 'text', ''],
      ['owner', 'Action owner', 'text', ''],
    ],
    body: `This analysis relates to incident {{incidentRef}} and was completed on {{analysisDate}}.

Root cause: {{cause}}. Evidence: {{evidence}}. The analysis distinguished the trigger from the underlying conditions that allowed the impact to occur.

Corrective action: {{correctiveAction}}. Owner: {{owner}}. Actions have due dates and will be verified for effectiveness. Where the same cause could affect other services, the fix will be applied across them.

The aim is learning without blame: the report focuses on system conditions, controls and decisions rather than individual fault.`,
  },

  {
    id: 'handoverDoc', label: 'Project Handover', group: 'projects', layout: 'memo', icon: 'swap', prefix: 'HND',
    desc: 'Transfer a project with owners, items and open issues.',
    subject: 'Project Handover',
    fieldsTable: true,
    fields: [
      ['projectName', 'Project', 'text', ''],
      ['fromOwner', 'From', 'text', ''],
      ['toOwner', 'To', 'text', ''],
      ['handoverDate', 'Handover date', 'date'],
      ['handoverItems', 'Items handed over', 'text', ''],
      ['openIssues', 'Open issues', 'text', ''],
    ],
    body: `This document records the handover of {{projectName}} from {{fromOwner}} to {{toOwner}} on {{handoverDate}}.

Items handed over: {{handoverItems}}. Open issues: {{openIssues}}. The receiving owner has access to the project plan, decision log, risk register and key documents, and has met the main stakeholders.

The handover is complete when both parties confirm the list above and any open issue has a named owner and next action. From the handover date, {{toOwner}} is responsible for delivery and reporting.

Any correction or omission should be raised within five working days so the record can be updated.`,
  },

  {
    id: 'siteVisitReport', label: 'Site Visit Report', group: 'projects', layout: 'memo', icon: 'search', prefix: 'SVR',
    desc: 'Record a site visit with observations and follow-up actions.',
    subject: 'Site Visit Report',
    fieldsTable: true,
    fields: [
      ['siteName', 'Site', 'text', ''],
      ['visitDate', 'Visit date', 'date'],
      ['visitor', 'Visitor', 'text', ''],
      ['purpose', 'Purpose', 'text', ''],
      ['observations', 'Observations', 'text', ''],
      ['actions', 'Actions', 'text', ''],
    ],
    body: `Site: {{siteName}}. Visit date: {{visitDate}}. Visitor: {{visitor}}. Purpose: {{purpose}}.

Observations: {{observations}}. Progress was checked against the agreed plan, and safety, quality and access arrangements were reviewed.

Actions: {{actions}}. Each action has an owner and a due date. Any safety issue that poses an immediate risk was raised with the site supervisor before leaving and recorded here. Photographs, where taken, are attached.

A follow-up visit will be scheduled if required to verify closure.`,
  },

  /* ============================================================
     Notices & circulars
     ============================================================ */
  {
    id: 'officeCircular', label: 'Office Circular', group: 'notices', layout: 'memo', icon: 'docs', prefix: 'CIR',
    desc: 'A formal circular with audience, effective date and action required.',
    subject: 'Office Circular',
    fieldsTable: true,
    fields: [
      ['audience', 'Audience', 'text', 'all employees'],
      ['effectiveDate', 'Effective date', 'date'],
      ['issuedBy', 'Issued by', 'text', ''],
      ['actionRequired', 'Action required', 'text', ''],
    ],
    body: `This circular is issued to {{audience}} and takes effect on {{effectiveDate}}.

It communicates a change or instruction that applies across the organisation. Managers are requested to brief their teams and ensure the necessary action is taken. Questions may be directed to {{issuedBy}}.

Action required: {{actionRequired}}. Please read the circular in full and keep it with your reference material. This circular supersedes any earlier communication on the same subject to the extent of any inconsistency.

Issued by: {{issuedBy}}.`,
  },

  {
    id: 'officeMemo', label: 'Office Memorandum', group: 'notices', layout: 'memo', icon: 'doc', prefix: 'MEM',
    desc: 'An internal memo between departments with a clear subject and action.',
    subject: 'Office Memorandum',
    fieldsTable: true,
    fields: [
      ['toDepartment', 'To', 'text', ''],
      ['fromDepartment', 'From', 'text', ''],
      ['memoDate', 'Date', 'date'],
      ['actionRequired', 'Action required', 'text', ''],
    ],
    body: `To: {{toDepartment}}. From: {{fromDepartment}}. Date: {{memoDate}}.

This memorandum sets out an internal decision or request and the action expected from the receiving department.

Action required: {{actionRequired}}. Please confirm receipt and nominate a contact for follow-up. If the action cannot be completed by the requested date, reply with the reason and a proposed alternative.

This memo is for internal use. It does not amend any employment term or contract unless expressly stated and approved under the relevant policy.`,
  },

  {
    id: 'announcement', label: 'Announcement', group: 'notices', layout: 'memo', icon: 'bolt', prefix: 'ANN',
    desc: 'Share news with an audience, date and effective timing.',
    subject: 'Announcement',
    fieldsTable: true,
    fields: [
      ['audience', 'Audience', 'text', 'all employees'],
      ['announcedOn', 'Announced on', 'date'],
      ['effectiveDate', 'Effective from', 'date'],
    ],
    body: `This announcement is shared with {{audience}} on {{announcedOn}} and takes effect from {{effectiveDate}}.

We are pleased to share news that affects how we work together. The details are set out here so that everyone has the same information at the same time. Please read the announcement carefully and direct questions to your manager or the named contact.

The change will be supported with a briefing and written guidance where needed. We appreciate your patience during the transition and will share further updates as they become available.`,
  },

  {
    id: 'holidayNotice', label: 'Holiday Notice', group: 'notices', layout: 'memo', icon: 'sessions', prefix: 'HOL',
    desc: 'Publish a holiday date with applicability and office closure.',
    subject: 'Holiday Notice',
    fieldsTable: true,
    fields: [
      ['holidayName', 'Holiday', 'text', ''],
      ['holidayDate', 'Date', 'date'],
      ['applicableTo', 'Applicable to', 'text', 'all offices'],
      ['officesClosed', 'Offices closed', 'text', 'yes'],
    ],
    body: `Please note that {{holidayName}} will be observed on {{holidayDate}}. This notice applies to {{applicableTo}}.

Offices closed: {{officesClosed}}. Where critical operations continue, the responsible manager will share the duty roster and contact list separately. Employees on leave or travel should plan their work so that urgent matters are covered.

Regular working hours resume on the next working day. If you have a client commitment during the holiday, confirm the arrangement with your manager in advance. We wish everyone a restful break.`,
  },

  {
    id: 'officeClosure', label: 'Office Closure Notice', group: 'notices', layout: 'memo', icon: 'sessions', prefix: 'CLS',
    desc: 'Announce a closure period with reason and essential contacts.',
    subject: 'Office Closure',
    fieldsTable: true,
    fields: [
      ['closureFrom', 'Closed from', 'date'],
      ['closureTo', 'Reopens on', 'date'],
      ['reason', 'Reason', 'text', ''],
      ['essentialContacts', 'Essential contacts', 'text', ''],
    ],
    body: `Please note that our offices will be closed from {{closureFrom}} to {{closureTo}}.

Reason: {{reason}}. During this period, normal office services, deliveries and in-person meetings will not be available. Essential contacts: {{essentialContacts}}.

Employees should complete urgent handovers before the closure and set appropriate out-of-office messages. Client-facing teams should inform customers of the dates and the escalation route. Any change to the closure period will be communicated as soon as possible.

We reopen on {{closureTo}}. Thank you for planning ahead.`,
  },

  {
    id: 'maintenanceNotice', label: 'Maintenance Notice', group: 'notices', layout: 'memo', icon: 'sliders', prefix: 'MNT',
    desc: 'Warn about planned maintenance, affected services and contact.',
    subject: 'Planned Maintenance Notice',
    fieldsTable: true,
    fields: [
      ['maintenanceDate', 'Maintenance date', 'date'],
      ['maintenanceWindow', 'Window', 'text', '10:00 PM to 2:00 AM'],
      ['affectedServices', 'Affected services', 'text', ''],
      ['contact', 'Contact', 'text', ''],
    ],
    body: `Planned maintenance will take place on {{maintenanceDate}} during {{maintenanceWindow}}.

The following services may be unavailable or intermittent: {{affectedServices}}. Please save your work and plan critical tasks outside the window. We will restore services as soon as possible and confirm completion.

If an urgent issue arises during the maintenance, contact {{contact}}. Any change to the schedule will be communicated in advance. We apologise for the inconvenience and appreciate your cooperation.`,
  },

  {
    id: 'meetingNotice', label: 'Meeting Notice', group: 'notices', layout: 'memo', icon: 'people', prefix: 'MTN',
    desc: 'Call a meeting with date, time, venue and agenda deadline.',
    subject: 'Meeting Notice',
    fieldsTable: true,
    fields: [
      ['meetingTitle', 'Meeting', 'text', ''],
      ['meetingDate', 'Date', 'date'],
      ['meetingTime', 'Time', 'text', '11:00 AM'],
      ['venue', 'Venue / link', 'text', ''],
      ['agendaDeadline', 'Agenda items by', 'date'],
    ],
    body: `A meeting of {{meetingTitle}} will be held on {{meetingDate}} at {{meetingTime}} at {{venue}}.

The purpose is to review progress, take decisions and agree actions. Please send any agenda items to the organiser by {{agendaDeadline}} so that the pack can be circulated in advance.

Attendees should come prepared with updates from their area and any decisions needed. If you cannot attend, nominate a colleague and share your input in writing. The minutes and action tracker will be circulated after the meeting.`,
  },

  {
    id: 'policyUpdate', label: 'Policy Update Notice', group: 'notices', layout: 'memo', icon: 'docs', prefix: 'PUN',
    desc: 'Announce a policy version, effective date and what changed.',
    subject: 'Policy Update',
    fieldsTable: true,
    fields: [
      ['policyName', 'Policy', 'text', ''],
      ['version', 'Version', 'text', '2.0'],
      ['effectiveDate', 'Effective date', 'date'],
      ['summary', 'What changed', 'text', ''],
      ['owner', 'Policy owner', 'text', ''],
    ],
    body: `The {{policyName}} has been updated to version {{version}} and takes effect on {{effectiveDate}}.

What changed: {{summary}}. The update has been reviewed by the policy owner, {{owner}}, and approved through the governance process. The full policy is available in the policy library.

Employees are required to read the updated policy and complete any acknowledgment requested. Managers should brief their teams and apply the policy consistently. Questions about interpretation should go to the policy owner in the first instance.

This notice supersedes earlier communications on the same policy.`,
  },

  {
    id: 'dressCode', label: 'Dress Code Notice', group: 'notices', layout: 'memo', icon: 'person', prefix: 'DRS',
    desc: 'Set practical dress expectations for office and client days.',
    subject: 'Dress Code Guidelines',
    fieldsTable: true,
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['workdays', 'Office days', 'text', 'smart casual'],
      ['clientDays', 'Client / event days', 'text', 'business formal'],
      ['exceptions', 'Exceptions', 'text', ''],
    ],
    body: `These guidelines take effect on {{effectiveDate}} and apply to everyone working from our offices or meeting clients.

On regular office days, the expected standard is {{workdays}}. On client or external event days, the standard is {{clientDays}}. Clothing should be clean, neat and appropriate to the setting. Safety footwear and protective equipment apply in designated areas.

Exceptions: {{exceptions}}. Reasonable adjustments for religious, cultural or medical needs will always be accommodated. Managers should apply the guidelines with good judgment and without discrimination.

If you are unsure about a particular occasion, ask your manager before the day.`,
  },

  {
    id: 'visitorPolicy', label: 'Visitor Policy Notice', group: 'notices', layout: 'memo', icon: 'people', prefix: 'VSP',
    desc: 'Explain visitor hours, registration and escort requirements.',
    subject: 'Visitor Policy',
    fieldsTable: true,
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['visitorHours', 'Visitor hours', 'text', '9:00 AM to 6:00 PM'],
      ['registration', 'Registration', 'text', 'photo ID at reception'],
      ['escortPolicy', 'Escort policy', 'text', 'visitors must be escorted at all times'],
    ],
    body: `This visitor policy takes effect on {{effectiveDate}} and applies to all guests, contractors and interviewees visiting our premises.

Visitors are welcome during {{visitorHours}}. All visitors must complete {{registration}} and wear a visitor badge while on site. The escort policy is: {{escortPolicy}}.

Hosts are responsible for meeting their guests at reception, briefing them on safety and confidentiality, and ensuring they sign out. Visitors must not access restricted areas or connect devices to the network without approval.

We appreciate your cooperation in keeping the workplace safe and welcoming.`,
  },

  {
    id: 'fireDrill', label: 'Fire Drill Notice', group: 'notices', layout: 'memo', icon: 'bolt', prefix: 'FDR',
    desc: 'Announce a fire drill with time, assembly point and coordinator.',
    subject: 'Fire Drill Notice',
    fieldsTable: true,
    fields: [
      ['drillDate', 'Drill date', 'date'],
      ['drillTime', 'Time', 'text', '3:00 PM'],
      ['assemblyPoint', 'Assembly point', 'text', 'front car park'],
      ['coordinator', 'Coordinator', 'text', ''],
    ],
    body: `A fire drill will be conducted on {{drillDate}} at {{drillTime}}.

When the alarm sounds, stop work, leave personal belongings and use the nearest safe exit. Do not use lifts. Proceed to the assembly point at {{assemblyPoint}} and remain there until a roll call is completed.

Floor marshals will guide evacuation and check accessible routes. The coordinator, {{coordinator}}, will brief everyone after the drill and record any issues. The drill is mandatory for everyone on site.

Please familiarise yourself with the nearest exits and fire equipment before the drill.`,
  },

  {
    id: 'itMaintenance', label: 'IT Maintenance Notice', group: 'notices', layout: 'memo', icon: 'sliders', prefix: 'ITM',
    desc: 'Warn about a systems maintenance window and whom to contact.',
    subject: 'IT Maintenance Window',
    fieldsTable: true,
    fields: [
      ['windowStart', 'Starts', 'text', 'Saturday 10:00 PM'],
      ['windowEnd', 'Ends', 'text', 'Sunday 4:00 AM'],
      ['systems', 'Systems affected', 'text', ''],
      ['contact', 'IT contact', 'text', ''],
    ],
    body: `IT maintenance is scheduled from {{windowStart}} to {{windowEnd}}.

The following systems may be unavailable: {{systems}}. Please save your work and complete urgent tasks before the window begins. Devices that need updates should be left powered on and connected to the office network.

If you experience an issue after the window, restart your device and contact {{contact}} with a screenshot and the time of the problem. Emergency support arrangements are in place for critical business operations.

We will confirm completion once services are verified.`,
  },

  {
    id: 'securityAdvisory', label: 'Security Advisory', group: 'notices', layout: 'memo', icon: 'close', prefix: 'SEC',
    desc: 'Warn about a security risk and the practical measures to take.',
    subject: 'Security Advisory',
    fieldsTable: true,
    fields: [
      ['advisoryDate', 'Advisory date', 'date'],
      ['threat', 'Threat', 'text', ''],
      ['measures', 'Measures', 'text', ''],
      ['contact', 'Report to', 'text', ''],
    ],
    body: `This advisory is issued on {{advisoryDate}} regarding {{threat}}.

Please take the following measures: {{measures}}. Be cautious with unexpected messages, links and attachments, and verify requests for payments or credentials through a separate channel. Report anything suspicious immediately to {{contact}}.

Do not forward suspicious material to colleagues or post details publicly. If you have already acted on a suspicious request, tell us at once so that access can be reviewed. Early reporting is always better than silence.

We will issue a further update if the situation changes.`,
  },

  {
    id: 'healthAdvisory', label: 'Health Advisory', group: 'notices', layout: 'memo', icon: 'award', prefix: 'HAD',
    desc: 'Share symptoms, precautions and a helpline during a health concern.',
    subject: 'Health Advisory',
    fieldsTable: true,
    fields: [
      ['advisoryDate', 'Advisory date', 'date'],
      ['symptoms', 'Symptoms to watch', 'text', ''],
      ['precautions', 'Precautions', 'text', ''],
      ['helpline', 'Helpline', 'text', ''],
    ],
    body: `This advisory is issued on {{advisoryDate}} for the wellbeing of everyone in our workplace.

Please watch for these symptoms: {{symptoms}}. If you feel unwell, stay at home, inform your manager and seek medical advice. Do not attend the office while symptomatic.

Precautions: {{precautions}}. Common areas are being cleaned more frequently, and hand hygiene and ventilation remain important. Support is available at {{helpline}} for medical guidance or workplace concerns.

We will update this advisory as the situation develops. Please take care of yourself and those around you.`,
  },

  {
    id: 'lostFound', label: 'Lost & Found Notice', group: 'notices', layout: 'memo', icon: 'search', prefix: 'LNF',
    desc: 'Help return a found item with description, location and custodian.',
    subject: 'Lost and Found',
    fieldsTable: true,
    fields: [
      ['itemFound', 'Item found', 'text', ''],
      ['foundOn', 'Found on', 'date'],
      ['locationFound', 'Location found', 'text', ''],
      ['custodian', 'Custodian', 'text', 'Front desk'],
    ],
    body: `An item was found at our premises and is being held at the front desk.

Item: {{itemFound}}. Found on: {{foundOn}}. Location found: {{locationFound}}. Custodian: {{custodian}}.

If you believe the item is yours, visit the custodian with a description and any proof of ownership. Items will be held for thirty days, after which they may be donated or disposed of in line with company policy. Valuables will be logged and stored securely.

Please do not claim an item that is not yours. Thank you for helping return it to the owner.`,
  },
]);
