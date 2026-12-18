/* ============================================================
   QuickDoc tools — extra catalogue
   Twelve more everyday documents across hiring, payroll,
   finance, learning, immigration and insurance.
   ============================================================ */
'use strict';

QDCatalog.register([
  /* ---------------- hiring ---------------- */
  {
    id: 'internshipOffer',
    label: 'Internship Offer',
    group: 'hiring',
    layout: 'letter',
    icon: '✧',
    prefix: 'INT',
    desc: 'Offer of an internship with dates, stipend, mentor and reporting terms.',
    subject: 'Offer of Internship',
    fields: [
      ['startDate', 'Internship starts', 'date'],
      ['endDate', 'Internship ends', 'date'],
      ['stipend', 'Monthly stipend', 'text', '₹25,000'],
      ['mentor', 'Mentor', 'text', 'Avery Chen'],
      ['mode', 'Work mode', 'select', 'On site', '', ['On site', 'Hybrid', 'Remote']],
    ],
    body: `Dear {{name}},

We are pleased to offer you an internship as {{designation}} with the {{department}} team at {{company}}, from {{startDate}} to {{endDate}}. You will be mentored by {{mentor}} and will work in {{mode}} mode.

You will receive a stipend of {{stipend}} per month, paid on the last working day of each month against a brief report of the work completed. The internship is intended as a learning engagement and does not create an employment relationship.

Please confirm your acceptance by replying to this letter, and carry a valid identity proof on your first day.

We look forward to having you with us.`,
  },
  {
    id: 'offerAcceptance',
    label: 'Offer Acceptance',
    group: 'hiring',
    layout: 'letter',
    icon: '✓',
    prefix: 'OAC',
    desc: 'A candidate’s formal acceptance of an offer, with joining date and terms.',
    subject: 'Acceptance of Offer of Employment',
    fields: [
      ['offerDate', 'Offer dated', 'date'],
      ['roleAccepted', 'Designation accepted', 'text', 'Senior Product Designer'],
      ['ctc', 'Annual CTC', 'text', '₹18,00,000'],
      ['joiningDate', 'Joining date', 'date'],
    ],
    body: `Dear {{signatory}},

I am writing to formally accept the offer of employment as {{roleAccepted}} with {{company}}, extended to me by your letter dated {{offerDate}}, at an annual cost to company of {{ctc}}.

I confirm that I will join on {{joiningDate}} and that the terms set out in the offer letter, including the probation period and confidentiality obligations, are acceptable to me.

Please let me know if any further documents are required before my first day. I look forward to joining the team.`,
  },

  /* ---------------- employment letters ---------------- */
  {
    id: 'appointmentOrder',
    label: 'Appointment Order',
    group: 'letters',
    layout: 'letter',
    icon: '✉',
    prefix: 'APO',
    desc: 'Formal order appointing an employee to a post, grade and reporting line.',
    subject: 'Order of Appointment',
    fields: [
      ['orderDate', 'Order date', 'date'],
      ['post', 'Post appointed to', 'text', '{{designation}}'],
      ['grade', 'Grade / band', 'text', '{{band}}'],
      ['effectiveFrom', 'Effective from', 'date'],
    ],
    body: `In exercise of the powers delegated to the undersigned, {{name}} (employee code {{code}}) is hereby appointed to the post of {{post}} in the {{department}} department at {{company}}, in the grade {{grade}}, with effect from {{effectiveFrom}}.

{{name}} will report to {{reportingTo}} and will be based at {{location}}. The appointment is subject to the rules of the organisation in force from time to time, including those relating to conduct, confidentiality and leave.

This order is issued with the approval of the competent authority and takes effect on the date shown above.`,
  },
  {
    id: 'joiningReport',
    label: 'Joining Report',
    group: 'workplace',
    layout: 'memo',
    icon: '⇥',
    prefix: 'JRP',
    desc: 'Records that an employee has reported for duty, with seat and reporting details.',
    subject: 'Joining Report',
    fields: [
      ['reportDate', 'Date of reporting', 'date'],
      ['reportingManager', 'Reporting manager', 'text', '{{reportingTo}}'],
      ['seat', 'Seat / desk', 'text', 'Desk 14, second floor'],
      ['buddy', 'Onboarding buddy', 'text', 'Devika Iyer'],
      ['induction', 'Induction completed', 'select', 'Yes', '', ['Yes', 'Scheduled', 'Pending']],
    ],
    body: `This is to report that {{name}}, employee code {{code}}, has joined {{company}} as {{designation}} in the {{department}} department on {{reportDate}}.

The employee has been allotted {{seat}} and will report to {{reportingManager}}. Onboarding buddy for the first month is {{buddy}}.

Induction and policy briefing: {{induction}}. Documents collected: identity proof, PAN, bank details and educational certificates.

This report is submitted for the personnel record.`,
  },

  /* ---------------- certificates ---------------- */
  {
    id: 'employmentVerification',
    label: 'Employment Verification',
    group: 'certificates',
    layout: 'memo',
    icon: '❖',
    prefix: 'EVR',
    desc: 'Replies to a bank, landlord or embassy confirming employment and salary.',
    subject: 'Employment Verification',
    fields: [
      ['authority', 'Requesting authority', 'text', 'HDFC Bank, Satellite branch'],
      ['purpose', 'Purpose', 'text', 'a home loan application'],
      ['confirmedDesignation', 'Designation confirmed', 'text', '{{designation}}'],
      ['confirmedSince', 'Employed since', 'text', '{{doj}}'],
    ],
    body: `We refer to your request dated {{dateShort}} and confirm that {{name}}, employee code {{code}}, is employed with {{company}} as {{confirmedDesignation}} in the {{department}} department since {{confirmedSince}}.

The employee is currently on our rolls and draws a regular salary into the account maintained with {{bankName}}. This verification is issued for {{purpose}}.

This letter is provided in good faith on the basis of our records and does not constitute a guarantee of continued employment.`,
  },

  /* ---------------- pay & benefits ---------------- */
  {
    id: 'salaryAccountChange',
    label: 'Salary Account Change',
    group: 'benefits',
    layout: 'letter',
    icon: '⇄',
    prefix: 'SAC',
    desc: 'Requests that future salary be credited to a new bank account.',
    subject: 'Request to Change Salary Account',
    fields: [
      ['oldBank', 'Existing bank', 'text', '{{bankName}}'],
      ['oldAccount', 'Existing account', 'text', '{{bankAccount}}'],
      ['newBank', 'New bank', 'text', 'ICICI Bank'],
      ['newAccount', 'New account number', 'text', 'XXXXX9028'],
      ['newIfsc', 'New IFSC', 'text', 'ICIC0000456'],
      ['effectiveDate', 'Effective from', 'date'],
    ],
    body: `I request that my salary for {{effectiveDate}} onwards be credited to my new bank account, the details of which are given below.

Existing account: {{oldBank}} — {{oldAccount}}.
New account: {{newBank}} — {{newAccount}}, IFSC {{newIfsc}}.

I have attached a cancelled cheque for the new account for verification. I request that the payroll record be updated before the next salary run, and that this change be confirmed to me by email.`,
  },
  {
    id: 'leaveTravelConcession',
    label: 'Leave Travel Concession',
    group: 'benefits',
    layout: 'memo',
    icon: '✈',
    prefix: 'LTC',
    desc: 'Claim for travel fare on leave, with route, class and family details.',
    subject: 'Leave Travel Concession Claim',
    fields: [
      ['journeyFrom', 'Journey from', 'text', 'Ahmedabad'],
      ['journeyTo', 'Journey to', 'text', 'Mumbai'],
      ['travelDate', 'Date of travel', 'date'],
      ['returnDate', 'Date of return', 'date'],
      ['travelClass', 'Class of travel', 'select', 'Economy', '', ['Economy', 'Premium economy', 'Business']],
      ['fare', 'Fare claimed', 'text', '₹8,400'],
      ['familyMembers', 'Family members travelling', 'text', 'Self and one dependent'],
    ],
    body: `I request the leave travel concession for the journey set out below, undertaken during the current block year.

Route: {{journeyFrom}} to {{journeyTo}}. Travel dates: {{travelDate}} to {{returnDate}}. Class: {{travelClass}}. Passengers: {{familyMembers}}.

Fare claimed: {{fare}}. Original tickets and boarding passes are enclosed.

I request that the amount be verified against the entitled class and reimbursed with the next payroll.`,
  },

  /* ---------------- finance ---------------- */
  {
    id: 'rentReceipt',
    label: 'Rent Receipt',
    group: 'finance',
    layout: 'memo',
    icon: '⌂',
    prefix: 'RNT',
    desc: 'Monthly receipt for rent paid, for HRA and tax records.',
    subject: 'Receipt for Rent Paid',
    fields: [
      ['landlordName', 'Landlord / landlady', 'text', 'Rakesh Sharma'],
      ['tenant', 'Tenant', 'text', '{{name}}'],
      ['propertyAddress', 'Property address', 'text', '12, Palm Grove, Satellite, Ahmedabad - 380015'],
      ['rentPeriod', 'Rent period', 'text', 'October 2026'],
      ['monthlyRent', 'Rent received', 'text', '₹35,000'],
      ['paymentMode', 'Payment mode', 'select', 'Bank transfer', '', ['Bank transfer', 'UPI', 'Cheque', 'Cash']],
    ],
    body: `Received with thanks from {{tenant}} the sum of {{monthlyRent}} towards rent for the premises at {{propertyAddress}} for the period {{rentPeriod}}.

Payment was made by {{paymentMode}}. This receipt is issued for the tenant’s records and for claiming house rent allowance.

The premises are residential and the tenancy continues on the terms already agreed between the parties.`,
  },
  {
    id: 'paymentAdvice',
    label: 'Payment Advice',
    group: 'finance',
    layout: 'memo',
    icon: '₹',
    prefix: 'PAD',
    desc: 'Tells a vendor which invoice was paid, with deductions and reference.',
    subject: 'Payment Advice',
    fields: [
      ['vendorName', 'Vendor', 'text', 'Meridian Supply Co.'],
      ['invoiceRef', 'Invoice reference', 'text', 'INV/2026/108'],
      ['invoiceDate', 'Invoice date', 'date'],
      ['amountDue', 'Invoice amount', 'text', '₹1,18,000'],
      ['taxDeducted', 'TDS deducted', 'text', '₹1,42,000'],
      ['netPaid', 'Net amount paid', 'text', '₹1,03,858'],
      ['utr', 'UTR / transaction reference', 'text', 'HDFC2604118842'],
      ['paymentDate', 'Payment date', 'date'],
    ],
    body: `This advice confirms the payment made to {{vendorName}} against invoice {{invoiceRef}} dated {{invoiceDate}}.

Invoice amount: {{amountDue}}. Tax deducted at source: {{taxDeducted}}. Net amount paid: {{netPaid}} on {{paymentDate}} by bank transfer, UTR {{utr}}.

Please quote the UTR in any correspondence and reconcile the entry against your bank statement. If the amount does not match your records, write to our accounts desk within seven days.`,
  },

  /* ---------------- learning ---------------- */
  {
    id: 'trainingNomination',
    label: 'Training Nomination',
    group: 'learning',
    layout: 'letter',
    icon: '◎',
    prefix: 'TRN',
    desc: 'Nominates an employee for a course, with dates, fee and approval.',
    subject: 'Nomination for Training',
    fields: [
      ['trainingName', 'Programme', 'text', 'Design Systems in Practice'],
      ['provider', 'Provider', 'text', 'Interaction Design Foundation'],
      ['fromDate', 'Starts', 'date'],
      ['toDate', 'Ends', 'date'],
      ['venue', 'Venue / mode', 'text', 'Online, live sessions'],
      ['fee', 'Fee', 'text', '₹48,000'],
      ['approvedBy', 'Approved by', 'text', 'Avery Chen'],
    ],
    body: `You are nominated for {{trainingName}} conducted by {{provider}} from {{fromDate}} to {{toDate}}, at {{venue}}.

The programme fee of {{fee}} will be borne by {{company}} and has been approved by {{approvedBy}}. You are expected to attend all sessions, complete the assessment and share a short note on what you learned with the team within two weeks of finishing.

Please confirm your availability and block the dates in your calendar.`,
  },

  /* ---------------- immigration ---------------- */
  {
    id: 'visaAppointment',
    label: 'Visa Appointment Letter',
    group: 'immigration',
    layout: 'letter',
    icon: '✈',
    prefix: 'VAP',
    desc: 'Confirms an embassy or visa-centre appointment for an applicant.',
    subject: 'Confirmation of Visa Appointment',
    fields: [
      ['embassy', 'Embassy / visa centre', 'text', 'High Commission of Singapore, New Delhi'],
      ['appointmentDate', 'Appointment date', 'date'],
      ['appointmentTime', 'Appointment time', 'text', '10:30 hours'],
      ['applicationType', 'Application type', 'text', 'Employment visa'],
      ['referenceNumber', 'Application reference', 'text', 'PV/2026/10418'],
      ['purpose', 'Purpose of travel', 'text', 'attending client design workshops'],
    ],
    body: `This letter confirms that {{name}}, employee code {{code}}, has an appointment at {{embassy}} on {{appointmentDate}} at {{appointmentTime}}.

The appointment relates to a {{applicationType}} application under reference {{referenceNumber}}. {{name}} is travelling for {{purpose}} on behalf of {{company}} and will return to India at the end of the assignment.

We request the concerned authority to extend all necessary courtesies. Any verification may be directed to the signatory below.`,
  },

  /* ---------------- health ---------------- */
  {
    id: 'insuranceCoverNote',
    label: 'Insurance Cover Note',
    group: 'health',
    layout: 'memo',
    icon: '✚',
    prefix: 'ICN',
    desc: 'Summarises an employee’s group health cover for a hospital or clinic.',
    subject: 'Group Health Insurance Cover Note',
    fields: [
      ['insurer', 'Insurer', 'text', 'Northwind Secure Health'],
      ['policyNo', 'Policy number', 'text', 'HLT/2026/448219'],
      ['sumInsured', 'Sum insured', 'text', '₹5,00,000'],
      ['validFrom', 'Cover valid from', 'date'],
      ['validTo', 'Cover valid to', 'date'],
      ['members', 'Members covered', 'text', 'Self, spouse and two dependent children'],
      ['hospital', 'Hospital / provider', 'text', 'CIMS Hospital, Ahmedabad'],
    ],
    body: `This note confirms that {{name}}, employee code {{code}}, is covered under the group health policy {{policyNo}} issued by {{insurer}} for a sum insured of {{sumInsured}}.

The cover is valid from {{validFrom}} to {{validTo}} and extends to {{members}}. {{name}} is admitted at {{hospital}} for treatment.

Please verify the policy with the insurer before raising a pre-authorisation request. This note is issued for convenience and does not modify the terms of the policy.`,
  },
]);
