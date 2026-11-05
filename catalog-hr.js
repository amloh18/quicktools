/* ============================================================
   QuickDoc tools — catalogue: hiring, workplace, benefits
   63 templates, each with fields, defaults and a body.
   ============================================================ */
'use strict';

window.QDCatalog.register([
  /* ============================================================
     Hiring & onboarding
     ============================================================ */
  {
    id: 'offerLetter', label: 'Offer Letter', group: 'hiring', layout: 'letter', icon: 'mail', prefix: 'OFR',
    desc: 'A warm, complete offer with role, reporting line, CTC, probation and an acceptance window.',
    subject: 'Offer of Employment',
    fields: [
      ['joiningDate', 'Joining date', 'date'],
      ['reportingManager', 'Reporting to', 'text', '', 'Head of Design'],
      ['workLocation', 'Work location', 'text', '{{location}}'],
      ['ctc', 'Annual CTC', 'text', '', '₹9,60,000'],
      ['probation', 'Probation', 'text', '6 months'],
      ['expiryDate', 'Offer valid until', 'date'],
    ],
    body: `Dear {{name}},

Following our conversations, we are delighted to offer you the position of {{designation}} in the {{department}} team at {{company}}. You will report to {{reportingManager}} and work from {{workLocation}}, with your first day on {{joiningDate}}.

Your annual cost to company will be {{ctc}}, paid monthly and subject to statutory deductions. You will serve a probation period of {{probation}}, after which your employment will be confirmed in writing subject to performance.

This offer is open for acceptance until {{expiryDate}}. To accept, sign and return the duplicate copy of this letter along with the documents listed in the onboarding checklist. We look forward to welcoming you aboard.`,
  },

  {
    id: 'offerIntern', label: 'Internship Offer', group: 'hiring', layout: 'letter', icon: 'sparkle', prefix: 'INT',
    desc: 'Internship offer with mentor, duration, stipend and working mode.',
    subject: 'Internship Offer',
    fields: [
      ['startDate', 'Start date', 'date'],
      ['duration', 'Duration', 'text', '3 months'],
      ['stipend', 'Monthly stipend', 'text', '₹25,000'],
      ['mentor', 'Mentor', 'text', '', 'Lead Designer'],
      ['workMode', 'Working mode', 'select', 'Hybrid', '', ['Onsite', 'Hybrid', 'Remote']],
      ['expiryDate', 'Offer valid until', 'date'],
    ],
    body: `Dear {{name}},

We are pleased to offer you an internship as {{designation}} with the {{department}} team at {{company}}. The internship begins on {{startDate}} and runs for {{duration}}, with a stipend of {{stipend}} per month.

You will work under the guidance of {{mentor}} in a {{workMode}} arrangement. During the internship you will contribute to live projects, receive structured feedback, and have access to the studio's learning resources.

Please confirm your acceptance by {{expiryDate}}. On your first day, bring a valid photo ID and your college authorisation letter, if applicable.`,
  },

  {
    id: 'employmentContract', label: 'Employment Contract', group: 'hiring', layout: 'memo', icon: 'docs', prefix: 'ECT',
    desc: 'A full employment agreement covering role, term, pay, notice and confidentiality.',
    subject: 'Employment Agreement',
    fieldsTable: true,
    fields: [
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date (if fixed term)', 'date'],
      ['workLocation', 'Work location', 'text', '{{location}}'],
      ['employmentType', 'Employment type', 'select', 'Full time', '', ['Full time', 'Part time', 'Fixed term', 'Contract']],
      ['annualCtc', 'Annual CTC', 'text', '', '₹9,60,000'],
      ['noticePeriod', 'Notice period', 'text', '60 days'],
      ['probation', 'Probation', 'text', '6 months'],
    ],
    body: `This employment agreement is made between {{company}} ("the Company") and {{name}} ("the Employee") and takes effect on {{startDate}}.

The Employee will serve as {{designation}} in the {{department}} department, based at {{workLocation}}, and will report to the person nominated by the Company from time to time. The engagement is {{employmentType}} and is expected to continue until {{endDate}}, unless terminated earlier in accordance with this agreement.

The Employee will receive an annual cost to company of {{annualCtc}}, subject to statutory deductions and the Company's policies. Either party may end this agreement by giving {{noticePeriod}} written notice. During probation, the notice period will be shorter as set out in the appointment letter.

The Employee agrees to protect confidential information, comply with the Company's code of conduct, and devote their working time to the Company's business. This agreement is governed by the laws of India.`,
  },

  {
    id: 'consultancyContract', label: 'Consultancy Contract', group: 'hiring', layout: 'memo', icon: 'person', prefix: 'CON',
    desc: 'Engage an independent consultant with scope, fee, term and tax responsibility.',
    subject: 'Consultancy Agreement',
    fieldsTable: true,
    fields: [
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['scope', 'Scope of services', 'text', '', 'Brand strategy and design direction'],
      ['fee', 'Fee', 'text', '', '₹75,000 per month'],
      ['paymentTerms', 'Payment terms', 'text', 'Invoice within 15 days of receipt'],
      ['workLocation', 'Base location', 'text', '{{location}}'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This consultancy agreement is made between {{company}} ("the Client") and {{name}} ("the Consultant") and takes effect on {{startDate}}.

The Consultant will provide the following services: {{scope}}. The engagement will run until {{endDate}} unless extended in writing by both parties. The Consultant will report progress to the Client's nominated representative and will work from {{workLocation}} or remotely as agreed.

The Client will pay a fee of {{fee}} on the following terms: {{paymentTerms}}. The Consultant is responsible for their own taxes, insurance and statutory registrations, and is not an employee of the Client.

Either party may terminate this agreement by giving thirty days written notice. Confidentiality obligations survive termination, and this agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'contractorAgreement', label: 'Contractor Agreement', group: 'hiring', layout: 'memo', icon: 'bolt', prefix: 'CTR',
    desc: 'Project-based contractor terms with value, retention, IP and acceptance.',
    subject: 'Contractor Agreement',
    fieldsTable: true,
    fields: [
      ['scope', 'Work scope', 'text', '', 'Website redesign and build'],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['contractValue', 'Contract value', 'text', '', '₹4,50,000'],
      ['paymentTerms', 'Payment terms', 'text', '30% advance, 40% on design, 30% on launch'],
      ['retention', 'Retention', 'text', '10%'],
    ],
    body: `This contractor agreement is entered into between {{company}} and {{name}} for work described as {{scope}}.

The engagement starts on {{startDate}} and ends on {{endDate}} unless extended in writing. The total contract value is {{contractValue}}, payable as follows: {{paymentTerms}}. The Company may retain {{retention}} of each invoice until the work is accepted.

The Contractor will supply their own tools, maintain insurance, and comply with all applicable safety and tax requirements. Work must meet the acceptance criteria in the attached statement of work. Either party may terminate for material breach with fourteen days written notice.

All intellectual property created under this agreement belongs to the Company on payment in full. This agreement is governed by the laws of India.`,
  },

  {
    id: 'employeeNda', label: 'Employee NDA', group: 'hiring', layout: 'memo', icon: 'close', prefix: 'ENA',
    desc: 'Confidentiality undertaking for new joiners, with survival and return clauses.',
    subject: 'Employee Non-Disclosure Agreement',
    fieldsTable: true,
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['purpose', 'Permitted purpose', 'text', 'carrying out assigned duties'],
      ['duration', 'Confidentiality period', 'text', '3 years after employment'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This non-disclosure agreement is made between {{company}} ("the Company") and {{name}} ("the Employee") and takes effect on {{effectiveDate}}.

The Employee may receive confidential information relating to the Company's products, customers, finances, designs and internal processes. The Employee agrees to use that information only for {{purpose}}, to protect it with reasonable care, and not to disclose it to any third party without written permission.

These obligations apply during employment and continue for {{duration}} after the relationship ends. They do not apply to information that is public through no fault of the Employee, or that must be disclosed by law after notice to the Company.

On request or at the end of employment, the Employee will return or destroy all confidential material in their possession. This agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'interviewInvite', label: 'Interview Invitation', group: 'hiring', layout: 'letter', icon: 'mail', prefix: 'IVI',
    desc: 'A polished interview call with date, panel, venue and what to expect.',
    subject: 'Interview Invitation',
    fields: [
      ['position', 'Position', 'text', '{{designation}}'],
      ['interviewDate', 'Interview date', 'date'],
      ['interviewTime', 'Interview time', 'text', '11:00 AM'],
      ['mode', 'Format', 'select', 'In person', '', ['In person', 'Video call', 'Phone']],
      ['venue', 'Venue / link', 'text', '', 'Studio, 14 Ashram Road'],
      ['panel', 'Panel', 'text', '', 'Design lead and people team'],
    ],
    body: `Dear {{name}},

Thank you for your interest in the {{position}} role at {{company}}. We would like to invite you for an interview on {{interviewDate}} at {{interviewTime}}.

The interview will be held in {{mode}} at {{venue}}. You will meet {{panel}}. Please allow about sixty minutes and carry a photo ID and a copy of your résumé.

If this time does not work, reply to this message and we will find an alternative. We look forward to speaking with you.`,
  },

  {
    id: 'interviewScorecard', label: 'Interview Scorecard', group: 'hiring', layout: 'memo', icon: 'check', prefix: 'ISC',
    desc: 'Structured evaluation form with evidence-based ratings and a clear recommendation.',
    subject: 'Interview Scorecard',
    fieldsTable: true,
    fields: [
      ['position', 'Position', 'text', '{{designation}}'],
      ['interviewDate', 'Interview date', 'date'],
      ['interviewer', 'Interviewer', 'text', ''],
      ['experienceYears', 'Experience (years)', 'number', 0],
      ['rating', 'Overall rating (1-5)', 'number', 0],
      ['recommendation', 'Recommendation', 'select', 'Hire', '', ['Strong hire', 'Hire', 'Hold', 'No hire']],
    ],
    body: `Candidate: {{name}}. Position: {{position}}. Interview date: {{interviewDate}}. Interviewer: {{interviewer}}.

Use this scorecard to record evidence against each competency. Rate from 1 (no evidence) to 5 (strong evidence), and give one concrete example for every rating above 3 or below 3. Avoid comments about age, gender, religion, caste, disability or family status.

Overall rating: {{rating}} out of 5. Experience considered: {{experienceYears}} years. Recommendation: {{recommendation}}. Record any follow-up questions or reference checks requested before a final decision.`,
  },

  {
    id: 'rejectionLetter', label: 'Candidate Rejection', group: 'hiring', layout: 'letter', icon: 'mail', prefix: 'REJ',
    desc: 'A respectful rejection that protects the candidate relationship and your brand.',
    subject: 'Update on Your Application',
    fields: [
      ['position', 'Position', 'text', '{{designation}}'],
      ['appliedOn', 'Application date', 'date'],
      ['decisionDate', 'Decision date', 'date'],
      ['retention', 'Keep details on file for', 'text', '12 months'],
    ],
    body: `Dear {{name}},

Thank you for applying for the {{position}} role at {{company}} and for the time you spent with us during the process.

After careful consideration, we have decided to move forward with another candidate whose experience more closely matches the current needs of the team. This decision relates to the role as it exists today and is not a reflection of your ability.

We appreciate your interest in {{company}} and would be glad to consider you for future openings. We will keep your details on file for {{retention}} unless you ask us not to. We wish you every success.`,
  },

  {
    id: 'offerWithdrawal', label: 'Offer Withdrawal', group: 'hiring', layout: 'letter', icon: 'minus', prefix: 'OWD',
    desc: 'Withdraw an offer cleanly, with reason, apology and document handling.',
    subject: 'Withdrawal of Offer',
    fields: [
      ['offerDate', 'Offer date', 'date'],
      ['withdrawnOn', 'Withdrawn on', 'date'],
      ['reason', 'Reason', 'text', 'a change in the role requirements'],
    ],
    body: `Dear {{name}},

We refer to our offer dated {{offerDate}} for the position of {{designation}} at {{company}}.

Following a change in our requirements, we must withdraw that offer with effect from {{withdrawnOn}}. The reason for this decision is {{reason}}. No employment relationship has commenced, and no salary or benefits are payable under the withdrawn offer.

We understand this is disappointing and we apologise for the inconvenience. Any documents you shared will be returned or deleted on request. We are happy to discuss the decision and to consider you for suitable future roles.`,
  },

  {
    id: 'probationConfirm', label: 'Probation Confirmation', group: 'hiring', layout: 'letter', icon: 'check', prefix: 'PBC',
    desc: 'Confirm a new joiner after probation with manager feedback recorded.',
    subject: 'Confirmation of Employment',
    fields: [
      ['probationEnd', 'Probation end date', 'date'],
      ['effectiveDate', 'Confirmation date', 'date'],
      ['manager', 'Manager', 'text', '{{reportingTo}}'],
      ['feedback', 'Manager feedback', 'text', 'consistent delivery and strong collaboration'],
    ],
    body: `Dear {{name}},

Following your probation review, we are pleased to confirm your appointment as {{designation}} in the {{department}} department at {{company}}, with effect from {{effectiveDate}}.

Your probation, which was due to end on {{probationEnd}}, is hereby completed. Your manager {{manager}} has recorded the following feedback: {{feedback}}.

All other terms of your appointment continue unchanged. We are glad to have you as a confirmed member of the team and look forward to your continued contribution.`,
  },

  {
    id: 'probationExtend', label: 'Probation Extension', group: 'hiring', layout: 'letter', icon: 'sessions', prefix: 'PBE',
    desc: 'Extend probation with a clear reason, new end date and review date.',
    subject: 'Extension of Probation',
    fields: [
      ['probationEnd', 'Current probation end', 'date'],
      ['extensionMonths', 'Extension (months)', 'number', 2],
      ['newEndDate', 'New probation end', 'date'],
      ['reason', 'Reason', 'text', 'additional time to demonstrate ownership of client work'],
      ['reviewDate', 'Next review', 'date'],
    ],
    body: `Dear {{name}},

We refer to your probation review for the role of {{designation}} at {{company}}. Your probation was due to end on {{probationEnd}}.

After considering your progress, we have decided to extend probation by {{extensionMonths}} months, until {{newEndDate}}. The reason for the extension is {{reason}}. This is an opportunity to close the gaps identified in review, and the same support will remain available to you.

A further review will take place on {{reviewDate}}. All other terms of your appointment remain unchanged.`,
  },

  {
    id: 'onboardingChecklist', label: 'Onboarding Checklist', group: 'hiring', layout: 'memo', icon: 'check', prefix: 'ONB',
    desc: 'A day-one and week-one checklist covering documents, access and introductions.',
    subject: 'New Joiner Onboarding Checklist',
    fields: [
      ['startDate', 'Start date', 'date'],
      ['buddy', 'Onboarding buddy', 'text', ''],
      ['seat', 'Seat / desk', 'text', '', 'Design floor, desk 12'],
      ['laptop', 'Laptop issued', 'text', 'MacBook Pro 14'],
      ['emailId', 'Work email', 'text', '', 'firstname@company.com'],
    ],
    body: `Welcome to {{company}}, {{name}}. This checklist keeps your first day and first week on track. Your start date is {{startDate}} and your onboarding buddy is {{buddy}}.

Before day one: return the signed offer and contract, complete the background verification form, share bank and tax details, and upload a photo for your ID card. On day one: collect your access card, meet your buddy at {{seat}}, and complete the induction session. In week one: set up your laptop ({{laptop}}), sign in to your work account ({{emailId}}), read the code of conduct, and agree on goals with your manager.

Tick each item with the people team. Anything unclear can go to the onboarding desk at {{companyEmail}}.`,
  },

  {
    id: 'assetHandoverNew', label: 'Asset Issue Form', group: 'hiring', layout: 'memo', icon: 'brand', prefix: 'AST',
    desc: 'Record company assets issued to an employee, with serial, condition and value.',
    subject: 'Asset Issue Record',
    fieldsTable: true,
    fields: [
      ['asset', 'Asset', 'text', '', 'MacBook Pro 14-inch'],
      ['serial', 'Serial number', 'text', ''],
      ['condition', 'Condition at issue', 'select', 'Good', '', ['New', 'Good', 'Fair', 'Needs repair']],
      ['issuedOn', 'Date issued', 'date'],
      ['value', 'Approximate value', 'text', '₹1,65,000'],
    ],
    body: `This record confirms the company assets issued to {{name}} on joining. Each item remains the property of {{company}} and must be returned in working condition at the end of employment or on request.

Asset: {{asset}}. Serial number: {{serial}}. Condition at issue: {{condition}}. Date issued: {{issuedOn}}. Approximate value: {{value}}.

The employee is responsible for reasonable care, must report loss or damage promptly, and may not lend or transfer the asset without written approval. This record is signed by both parties and filed with the people team.`,
  },

  {
    id: 'idCardLetter', label: 'ID Card Issue Letter', group: 'hiring', layout: 'letter', icon: 'award', prefix: 'IDC',
    desc: 'Issue an employee identity card with validity and access guidance.',
    subject: 'Employee Identity Card',
    fields: [
      ['cardNumber', 'Card number', 'text', ''],
      ['issuedOn', 'Date issued', 'date'],
      ['validTill', 'Valid until', 'date'],
      ['accessAreas', 'Access areas', 'text', 'main entrance, studio floors and parking'],
    ],
    body: `Dear {{name}},

Your employee identity card has been issued. Card number: {{cardNumber}}. Date of issue: {{issuedOn}}. Valid until: {{validTill}}.

The card must be worn visibly while on company premises and presented on request to security. It provides access to {{accessAreas}}. Do not lend your card to anyone or use it to admit visitors.

If the card is lost or damaged, report it immediately to security and the people team. A replacement may attract a fee. Please return the card when your employment ends.`,
  },

  {
    id: 'relocationLetter', label: 'Relocation Letter', group: 'hiring', layout: 'letter', icon: 'swap', prefix: 'RLN',
    desc: 'Confirm a relocation with city, date, allowance and reimbursement terms.',
    subject: 'Relocation Support',
    fields: [
      ['fromCity', 'Moving from', 'text', ''],
      ['toCity', 'Moving to', 'text', '{{city}}'],
      ['relocationDate', 'Relocation date', 'date'],
      ['allowance', 'Relocation allowance', 'text', '₹75,000'],
      ['reimbursement', 'Reimbursable expenses', 'text', 'travel and 15 days temporary accommodation'],
    ],
    body: `Dear {{name}},

In connection with your role at {{company}}, we are pleased to support your relocation from {{fromCity}} to {{toCity}} on {{relocationDate}}.

You will receive a relocation allowance of {{allowance}}, payable with the payroll after your move. Eligible expenses described in the relocation policy will be reimbursed on submission of receipts, up to the approved limit.

Please coordinate travel and temporary accommodation with the people team. Your reporting location after the move will be {{toCity}}, and your other terms of employment remain unchanged. We wish you a smooth move.`,
  },

  {
    id: 'remoteWorkAgreement', label: 'Remote Work Agreement', group: 'hiring', layout: 'memo', icon: 'home', prefix: 'RWA',
    desc: 'Set remote days, location, equipment, security and review terms.',
    subject: 'Remote Work Agreement',
    fieldsTable: true,
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['workDays', 'Remote days', 'text', 'Tuesday to Thursday'],
      ['remoteLocation', 'Remote location', 'text', '', 'Home office, Ahmedabad'],
      ['equipment', 'Equipment provided', 'text', 'laptop, monitor and headset'],
      ['reviewDate', 'Review date', 'date'],
    ],
    body: `This remote work agreement is between {{company}} and {{name}} and takes effect on {{effectiveDate}}.

The employee may work remotely on {{workDays}} from {{remoteLocation}}, subject to business needs and manager approval. The employee will remain reachable during agreed core hours and attend onsite meetings when required.

The company will provide {{equipment}}. The employee will maintain a safe, private workspace, protect company data, use approved connections, and report any security incident promptly.

This arrangement will be reviewed on {{reviewDate}}. Either party may change or end it with reasonable notice. All other terms of employment remain unchanged.`,
  },

  {
    id: 'welcomeLetter', label: 'Welcome Letter', group: 'hiring', layout: 'letter', icon: 'sparkle', prefix: 'WLC',
    desc: 'A first-day welcome with time, buddy, what to bring and who to ask.',
    subject: 'Welcome to the Team',
    fields: [
      ['joiningDate', 'Joining date', 'date'],
      ['firstDayTime', 'First day arrival', 'text', '9:30 AM'],
      ['buddy', 'Buddy', 'text', ''],
      ['team', 'Team', 'text', '{{department}}'],
    ],
    body: `Dear {{name}},

Welcome to {{company}}. We are delighted that you are joining the {{team}} team as {{designation}} on {{joiningDate}}.

Please arrive at {{firstDayTime}} and ask for {{buddy}}, who will meet you and show you around. Your first week includes induction, a team lunch, and time with your manager to set goals. Bring a photo ID and the documents listed in your onboarding checklist.

If you have any questions before you start, write to {{companyEmail}}. We cannot wait to see what you build with us.`,
  },

  {
    id: 'backgroundCheckConsent', label: 'Background Check Consent', group: 'hiring', layout: 'memo', icon: 'search', prefix: 'BGC',
    desc: 'Candidate authorisation for identity, education and employment verification.',
    subject: 'Consent for Background Verification',
    fields: [
      ['agency', 'Verification agency', 'text', '', 'VerifyPro Services'],
      ['consentDate', 'Consent date', 'date'],
      ['scope', 'Checks requested', 'text', 'identity, address, education and previous employment'],
      ['checkType', 'Check type', 'select', 'Pre-employment', '', ['Pre-employment', 'Periodic', 'Promotion']],
    ],
    body: `I, {{name}}, consent to {{company}} and its nominated agency {{agency}} conducting a background verification in connection with my employment.

The checks may include identity, address, education, previous employment, criminal record and reference checks, as permitted by law. I authorise the agency to contact the institutions and employers I have named and to verify the documents I provide. Consent date: {{consentDate}}. Scope: {{scope}}.

I understand that I may withdraw consent in writing, though this may affect the employment decision. I confirm that the information I have supplied is true to the best of my knowledge.`,
  },

  {
    id: 'referenceCheckRequest', label: 'Reference Check Request', group: 'hiring', layout: 'memo', icon: 'mail', prefix: 'RCR',
    desc: 'A concise, privacy-aware reference request to a previous employer.',
    subject: 'Reference Check Request',
    fields: [
      ['candidate', 'Candidate', 'text', '', 'Candidate name'],
      ['position', 'Position', 'text', '{{designation}}'],
      ['organization', 'Organisation', 'text', ''],
      ['contactPerson', 'Contact person', 'text', ''],
      ['deadline', 'Reply by', 'date'],
    ],
    body: `{{company}} is considering {{candidate}} for the position of {{position}}.

We would be grateful if {{organization}} could confirm the candidate's dates of employment, designation and, if permitted by your policy, a brief comment on performance and conduct. Please do not share any information that your policy treats as confidential.

A short reply to {{contactPerson}} by {{deadline}} is enough. We have attached the candidate's signed authorisation. Thank you for helping us make a fair and informed decision.`,
  },

  /* ============================================================
     Employee relations
     ============================================================ */
  {
    id: 'warningLetter', label: 'Warning Letter', group: 'workplace', layout: 'letter', icon: 'minus', prefix: 'WRN',
    desc: 'A formal first warning with the incident, policy reference and review date.',
    subject: 'Formal Warning',
    fields: [
      ['incidentDate', 'Incident date', 'date'],
      ['incident', 'Incident', 'text', 'repeated late submission of client work'],
      ['policyRef', 'Policy reference', 'text', 'Code of Conduct, clause 4.2'],
      ['improvementBy', 'Improvement review', 'date'],
    ],
    body: `Dear {{name}},

This letter is a formal warning regarding {{incident}}, which took place on {{incidentDate}}. The behaviour did not meet the standards set out in {{policyRef}} and in your terms of employment.

You are required to correct the issue immediately and to maintain the expected standard going forward. Your manager will review your conduct on {{improvementBy}}. Continued or repeated lapses may lead to further disciplinary action, up to and including termination.

We are willing to support you in meeting these expectations. Please acknowledge this letter and feel free to discuss any difficulty you are facing.`,
  },

  {
    id: 'showCause', label: 'Show Cause Notice', group: 'workplace', layout: 'letter', icon: 'doc', prefix: 'SCN',
    desc: 'A neutral show-cause notice with allegation, response deadline and authority.',
    subject: 'Show Cause Notice',
    fields: [
      ['incidentDate', 'Incident date', 'date'],
      ['allegation', 'Allegation', 'text', 'unauthorised disclosure of client information'],
      ['responseBy', 'Respond by', 'date'],
      ['authority', 'Authority', 'text', 'Head of People'],
    ],
    body: `Dear {{name}},

It has been reported that on {{incidentDate}} you were involved in {{allegation}}. This conduct, if established, may amount to a breach of company policy.

You are hereby called upon to show cause why disciplinary action should not be taken against you. Submit your written explanation to {{authority}} by {{responseBy}}, together with any documents or witnesses you wish us to consider.

You may request a meeting to present your side. Failure to respond by the deadline may lead to a decision being taken on the available information. This notice is not a finding of guilt.`,
  },

  {
    id: 'pipLetter', label: 'Performance Improvement Plan', group: 'workplace', layout: 'letter', icon: 'sessions', prefix: 'PIP',
    desc: 'A fair PIP with concerns, goals, review dates and support offered.',
    subject: 'Performance Improvement Plan',
    fields: [
      ['concern', 'Performance concern', 'text', 'missed delivery dates and incomplete handovers'],
      ['startDate', 'Plan start', 'date'],
      ['endDate', 'Plan end', 'date'],
      ['goals', 'Goals', 'text', 'on-time delivery, documented handovers and weekly client updates'],
      ['reviewDates', 'Review dates', 'text', 'fortnightly on Fridays'],
      ['support', 'Support offered', 'text', 'weekly coaching and a reduced project load'],
    ],
    body: `Dear {{name}},

This letter sets out a performance improvement plan for your role as {{designation}}. The concerns identified are: {{concern}}.

The plan runs from {{startDate}} to {{endDate}}. During this period you will work towards these goals: {{goals}}. We will meet on {{reviewDates}} to review progress, and {{support}} will be available to help you succeed.

If the expected improvement is not sustained by the end of the plan, further action may be taken in line with policy. We are committed to giving you a fair opportunity to improve and to hearing your views at each review.`,
  },

  {
    id: 'suspensionLetter', label: 'Suspension Letter', group: 'workplace', layout: 'letter', icon: 'sessions', prefix: 'SUS',
    desc: 'Suspend pending investigation with duration, pay status and contact terms.',
    subject: 'Suspension Pending Investigation',
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['suspensionDuration', 'Duration', 'text', '14 days or until the investigation concludes'],
      ['reason', 'Reason', 'text', 'an ongoing investigation into a policy breach'],
      ['payStatus', 'Pay status', 'text', 'full pay during suspension'],
      ['contact', 'Contact during suspension', 'text', 'people@company.com'],
    ],
    body: `Dear {{name}},

Pending the outcome of an investigation, you are suspended from duty with effect from {{effectiveDate}}. The suspension is a neutral step and is not a finding of misconduct. The investigation concerns {{reason}}.

The suspension will last for {{suspensionDuration}}, or until the investigation concludes, whichever is earlier. During this period you must not visit company premises or contact customers or colleagues about the matter without permission. Your pay status is: {{payStatus}}. You should remain reachable at {{contact}}.

You will be invited to respond to any allegations in writing. Please return any company property requested by the investigating officer. Confidentiality about the investigation must be maintained.`,
  },

  {
    id: 'disciplinaryMemo', label: 'Disciplinary Memo', group: 'workplace', layout: 'memo', icon: 'doc', prefix: 'DSC',
    desc: 'Record a disciplinary finding, the action taken and the right of appeal.',
    subject: 'Disciplinary Decision',
    fieldsTable: true,
    fields: [
      ['incidentDate', 'Review date', 'date'],
      ['category', 'Category', 'text', 'attendance and reliability'],
      ['finding', 'Finding', 'text', 'three unapproved absences in one month'],
      ['action', 'Action', 'text', 'written warning and attendance monitoring for 90 days'],
      ['appealBy', 'Appeal to', 'text', 'Head of People'],
    ],
    body: `A disciplinary review was held on {{incidentDate}} concerning {{category}}. The findings recorded by the panel are: {{finding}}.

After considering the employee's explanation and the available evidence, the company has decided on the following action: {{action}}. This decision takes effect from the date of this memo and will remain on file in accordance with the record-retention policy.

The employee may appeal in writing to {{appealBy}} within seven days of receiving this memo. The appeal will be heard by a person not involved in the original decision.`,
  },

  {
    id: 'absenteeismNotice', label: 'Absenteeism Notice', group: 'workplace', layout: 'letter', icon: 'sessions', prefix: 'ABN',
    desc: 'Ask for an explanation of unexplained absence with a response deadline.',
    subject: 'Unexplained Absence',
    fields: [
      ['absentFrom', 'Absent from', 'date'],
      ['absentTo', 'Absent to', 'date'],
      ['days', 'Working days', 'number', 3],
      ['explanationBy', 'Explain by', 'date'],
    ],
    body: `Dear {{name}},

Our records show that you were absent from work from {{absentFrom}} to {{absentTo}}, a total of {{days}} working days, without approved leave or prior intimation.

Unexplained absence disrupts the team and may be treated as a disciplinary matter under company policy. Please submit a written explanation to your manager by {{explanationBy}}, along with any supporting documents such as a medical certificate.

If there is a personal or medical reason for the absence, tell us so that we can discuss support and leave options. We would prefer to resolve this promptly and fairly.`,
  },

  {
    id: 'leaveApproval', label: 'Leave Approval', group: 'workplace', layout: 'letter', icon: 'check', prefix: 'LVA',
    desc: 'Approve leave with dates, days, approver and handover guidance.',
    subject: 'Leave Approval',
    fields: [
      ['leaveType', 'Leave type', 'select', 'Annual leave', '', ['Annual leave', 'Sick leave', 'Casual leave', 'Unpaid leave', 'Compensatory off']],
      ['fromDate', 'From', 'date'],
      ['toDate', 'To', 'date'],
      ['days', 'Working days', 'number', 3],
      ['approver', 'Approver', 'text', '{{reportingTo}}'],
    ],
    body: `Dear {{name}},

Your request for {{leaveType}} from {{fromDate}} to {{toDate}}, covering {{days}} working days, has been approved by {{approver}}.

Please complete a handover of your current work before you leave and set an out-of-office message with an alternate contact. Leave will be recorded against your balance in the HR system.

If your plans change, inform your manager as early as possible so the approval can be revised. We hope you have a restful break.`,
  },

  {
    id: 'leaveRejection', label: 'Leave Rejection', group: 'workplace', layout: 'letter', icon: 'minus', prefix: 'LVR',
    desc: 'Decline leave with a clear business reason and a path to resubmit.',
    subject: 'Leave Request Update',
    fields: [
      ['leaveType', 'Leave type', 'select', 'Annual leave', '', ['Annual leave', 'Sick leave', 'Casual leave', 'Unpaid leave', 'Compensatory off']],
      ['fromDate', 'From', 'date'],
      ['toDate', 'To', 'date'],
      ['reason', 'Reason', 'text', 'critical client delivery during the requested week'],
      ['resubmitBy', 'Resubmit by', 'date'],
    ],
    body: `Dear {{name}},

Thank you for your request for {{leaveType}} from {{fromDate}} to {{toDate}}. Unfortunately we are unable to approve it at this time.

The reason is {{reason}}. This decision reflects the staffing and delivery needs of the team during that period and is not a comment on your entitlement.

You are welcome to discuss alternative dates with your manager and resubmit by {{resubmitBy}}. If the request relates to an emergency or medical need, please speak to the people team so we can find a workable solution.`,
  },

  {
    id: 'leaveEncashment', label: 'Leave Encashment', group: 'workplace', layout: 'letter', icon: 'rupee', prefix: 'LVE',
    desc: 'Confirm leave encashment with days, rate, amount and pay period.',
    subject: 'Leave Encashment',
    fields: [
      ['leaveType', 'Leave type', 'select', 'Annual leave', '', ['Annual leave', 'Casual leave', 'Compensatory off']],
      ['days', 'Days encashed', 'number', 5],
      ['rate', 'Rate per day', 'text', '', '₹4,800'],
      ['amount', 'Gross amount', 'text', '', '₹24,000'],
      ['payPeriod', 'Pay period', 'text', 'this month'],
    ],
    body: `Dear {{name}},

This letter confirms the encashment of {{days}} days of accrued {{leaveType}}, at a rate of {{rate}} per day. The gross amount is {{amount}}.

The amount will be paid with the payroll for {{payPeriod}}, subject to applicable tax and deductions. Your remaining leave balance will be updated in the HR system.

Please keep this letter for your records. If you believe the balance or rate is incorrect, contact the people team within fourteen days so we can review it.`,
  },

  {
    id: 'maternityApproval', label: 'Maternity Leave Approval', group: 'workplace', layout: 'letter', icon: 'check', prefix: 'MTL',
    desc: 'Confirm maternity leave with dates, pay basis and return support.',
    subject: 'Maternity Leave Approval',
    fields: [
      ['fromDate', 'Leave from', 'date'],
      ['toDate', 'Leave to', 'date'],
      ['weeks', 'Weeks', 'number', 26],
      ['payBasis', 'Pay basis', 'text', 'full pay in line with the maternity policy'],
      ['contact', 'HR contact', 'text', '{{companyEmail}}'],
    ],
    body: `Dear {{name}},

We are pleased to confirm your maternity leave from {{fromDate}} to {{toDate}}, a period of {{weeks}} weeks.

Your pay during leave will be calculated as: {{payBasis}}. Your statutory benefits and continuity of service will be protected in line with applicable law and company policy.

Please coordinate a handover with your manager before you leave. We will stay in touch about your return date and any flexible arrangements you may wish to discuss. Contact {{contact}} for any questions. Congratulations from all of us.`,
  },

  {
    id: 'paternityApproval', label: 'Paternity Leave Approval', group: 'workplace', layout: 'letter', icon: 'check', prefix: 'PTL',
    desc: 'Confirm paternity leave with dates, days and pay basis.',
    subject: 'Paternity Leave Approval',
    fields: [
      ['fromDate', 'Leave from', 'date'],
      ['toDate', 'Leave to', 'date'],
      ['days', 'Working days', 'number', 10],
      ['payBasis', 'Pay basis', 'text', 'full pay in line with the paternity policy'],
    ],
    body: `Dear {{name}},

We are pleased to confirm your paternity leave from {{fromDate}} to {{toDate}}, a total of {{days}} working days.

Your pay during leave will be calculated as: {{payBasis}}. Your service continuity and benefits remain protected under company policy.

Please complete a brief handover with your manager and nominate a colleague for urgent matters. If you need to adjust the dates, let the people team know as soon as you can. Warm wishes to you and your family.`,
  },

  {
    id: 'transferLetter', label: 'Transfer Letter', group: 'workplace', layout: 'letter', icon: 'swap', prefix: 'TRF',
    desc: 'Move an employee between locations with reporting and allowance terms.',
    subject: 'Transfer of Employment',
    fieldsTable: true,
    fields: [
      ['fromLocation', 'From location', 'text', '{{location}}'],
      ['toLocation', 'To location', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
      ['reportingManager', 'New reporting manager', 'text', ''],
      ['allowance', 'Transfer allowance', 'text', '₹40,000'],
    ],
    body: `Dear {{name}},

In recognition of your experience and the needs of the business, we are transferring you from {{fromLocation}} to {{toLocation}} with effect from {{effectiveDate}}.

You will report to {{reportingManager}} at the new location. Your designation, grade and core terms of employment remain unchanged. Any relocation or transfer allowance payable under policy is described below and will be processed by payroll.

Please coordinate the handover of your current responsibilities and return local assets before the effective date. We appreciate your flexibility and look forward to your contribution in the new role.`,
  },

  {
    id: 'promotionLetter', label: 'Promotion Letter', group: 'workplace', layout: 'letter', icon: 'star', prefix: 'PRM',
    desc: 'Announce a promotion with new title, grade, CTC and effective date.',
    subject: 'Promotion',
    fields: [
      ['newDesignation', 'New designation', 'text', 'Senior Designer'],
      ['effectiveDate', 'Effective date', 'date'],
      ['newCtc', 'Revised CTC', 'text', '', '₹12,00,000'],
      ['grade', 'New grade', 'text', 'L3'],
      ['reportingManager', 'Reporting to', 'text', '{{reportingTo}}'],
    ],
    body: `Dear {{name}},

We are delighted to confirm your promotion to {{newDesignation}} with effect from {{effectiveDate}}.

Your revised annual cost to company will be {{newCtc}}, and your grade will be {{grade}}. You will continue to report to {{reportingManager}}. The promotion recognises your performance, judgment and the trust your colleagues place in you.

All other terms of your employment remain unchanged. Your manager will discuss the priorities for the new role and the goals for the coming year. Congratulations on this well-deserved step.`,
  },

  {
    id: 'salaryRevision', label: 'Salary Revision Letter', group: 'workplace', layout: 'letter', icon: 'rupee', prefix: 'SRL',
    desc: 'Communicate an annual revision with percentage, CTC and effective date.',
    subject: 'Salary Revision',
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['revisedCtc', 'Revised annual CTC', 'text', '', '₹11,00,000'],
      ['revisionPercent', 'Increase', 'text', '12%'],
      ['revisionNote', 'Notes', 'text', 'in line with the annual review and market benchmark'],
    ],
    body: `Dear {{name}},

Following our annual review, we are pleased to inform you that your salary has been revised with effect from {{effectiveDate}}.

Your revised annual cost to company will be {{revisedCtc}}, an increase of {{revisionPercent}}. The revision reflects your contribution and the market benchmark for your role. Your monthly salary components will be updated in the payroll system for the relevant month.

Specific notes: {{revisionNote}}. All other terms of employment remain unchanged. Thank you for your continued commitment to {{company}}.`,
  },

  {
    id: 'bonusLetter', label: 'Bonus Letter', group: 'workplace', layout: 'letter', icon: 'award', prefix: 'BNS',
    desc: 'Confirm an annual bonus with period, amount, payout date and basis.',
    subject: 'Annual Bonus',
    fields: [
      ['bonusPeriod', 'Bonus period', 'text', 'FY 2025-26'],
      ['amount', 'Bonus amount', 'text', '', '₹85,000'],
      ['payoutDate', 'Payout date', 'date'],
      ['basis', 'Basis', 'text', 'team performance and individual contribution'],
    ],
    body: `Dear {{name}},

We are pleased to confirm an annual bonus of {{amount}} for the period {{bonusPeriod}}.

The bonus recognises your contribution to the team's results and will be paid on {{payoutDate}}, subject to statutory deductions. The basis for the award is {{basis}}.

Bonuses are discretionary and do not form part of your fixed salary or create an expectation of future awards. Please keep this letter for your records. Thank you for your hard work this year.`,
  },

  {
    id: 'incentiveLetter', label: 'Incentive Letter', group: 'workplace', layout: 'letter', icon: 'bolt', prefix: 'INC',
    desc: 'Confirm an incentive payout with plan, achievement and payout date.',
    subject: 'Incentive Payout',
    fields: [
      ['planName', 'Plan name', 'text', 'Growth Incentive Plan'],
      ['incentivePeriod', 'Period', 'text', 'Q3 FY 2025-26'],
      ['achievement', 'Achievement', 'text', '118% of target'],
      ['payout', 'Incentive amount', 'text', '', '₹60,000'],
      ['payoutDate', 'Payout date', 'date'],
    ],
    body: `Dear {{name}},

This letter confirms your incentive payout under the {{planName}} for {{incentivePeriod}}.

You achieved {{achievement}} against the plan target, resulting in an incentive of {{payout}}. The amount will be paid on {{payoutDate}}, subject to tax and any adjustments under the plan rules.

Incentives are earned only when the plan conditions are met and are not part of fixed compensation. Your manager can share the detailed calculation on request. Congratulations on the result.`,
  },

  {
    id: 'appreciationLetter', label: 'Appreciation Letter', group: 'workplace', layout: 'letter', icon: 'star', prefix: 'APR',
    desc: 'Recognise a contribution with specifics, impact and genuine gratitude.',
    subject: 'Letter of Appreciation',
    fields: [
      ['project', 'Project', 'text', 'the Meridian rebrand'],
      ['contribution', 'Contribution', 'text', 'calm client leadership and a meticulous design system'],
      ['client', 'Client / stakeholder', 'text', 'Meridian'],
    ],
    body: `Dear {{name}},

I want to recognise the exceptional work you delivered on {{project}}. Your {{contribution}} made a real difference to the team and to {{client}}.

Colleagues have noticed not only the quality of the output but the care and calm you brought to the work. This is exactly the standard we want to be known for.

Thank you for going the extra mile. Please accept this note of appreciation and share it with your file; we are lucky to have you with us.`,
  },

  {
    id: 'resignationAcceptance', label: 'Resignation Acceptance', group: 'workplace', layout: 'letter', icon: 'check', prefix: 'RSA',
    desc: 'Accept a resignation, confirm the last day and set the exit process.',
    subject: 'Acceptance of Resignation',
    fields: [
      ['resignationDate', 'Resignation date', 'date'],
      ['lastWorkingDay', 'Last working day', 'date'],
      ['noticeServed', 'Notice served', 'text', '60 days'],
      ['settlementDate', 'Settlement by', 'date'],
    ],
    body: `Dear {{name}},

We acknowledge your resignation dated {{resignationDate}} and confirm that your last working day with {{company}} will be {{lastWorkingDay}}.

Your notice period of {{noticeServed}} is recorded as served. Please complete a full handover of documents, projects and assets with your manager, and return your access card and any company property before you leave.

Your full and final settlement will be processed by {{settlementDate}}, subject to clearance and applicable deductions. We thank you for your contribution and wish you success in your next chapter.`,
  },

  {
    id: 'noticeWaiver', label: 'Notice Period Waiver', group: 'workplace', layout: 'letter', icon: 'sessions', prefix: 'NPW',
    desc: 'Approve an early release with the waived period and revised last day.',
    subject: 'Notice Period Waiver',
    fields: [
      ['resignationDate', 'Resignation date', 'date'],
      ['waivedNotice', 'Notice waived', 'text', '30 days'],
      ['lastWorkingDay', 'Revised last working day', 'date'],
      ['approvalDate', 'Approval date', 'date'],
    ],
    body: `Dear {{name}},

We refer to your resignation dated {{resignationDate}} and your request to be released early from the notice period.

After reviewing the handover arrangements, we agree to waive {{waivedNotice}} of notice and confirm {{lastWorkingDay}} as your last working day. This approval is dated {{approvalDate}}.

Your full and final settlement will be calculated on the revised date. Please ensure all handover items are completed before you leave. We wish you well in your next role.`,
  },

  {
    id: 'exitInterview', label: 'Exit Interview Form', group: 'workplace', layout: 'memo', icon: 'people', prefix: 'EXI',
    desc: 'Capture reasons, candid feedback and rehire eligibility at exit.',
    subject: 'Exit Interview Record',
    fieldsTable: true,
    fields: [
      ['lastWorkingDay', 'Last working day', 'date'],
      ['interviewer', 'Interviewer', 'text', ''],
      ['reason', 'Reason for leaving', 'text', ''],
      ['rehireEligible', 'Rehire eligible', 'select', 'Yes', '', ['Yes', 'No', 'Review']],
      ['feedback', 'Key feedback', 'text', ''],
    ],
    body: `Employee: {{name}}. Last working day: {{lastWorkingDay}}. Interviewer: {{interviewer}}.

Reason for leaving: {{reason}}. The employee described what worked well, what could improve, and any concerns about workload, management, growth or culture. Rehire eligibility recorded: {{rehireEligible}}.

Key feedback: {{feedback}}. Actions agreed: acknowledge the feedback in the exit summary, share relevant points with the department head without attributing them to the individual, and close any outstanding handover items before the final settlement.`,
  },

  {
    id: 'fullFinalSettlement', label: 'Full & Final Settlement', group: 'workplace', layout: 'memo', icon: 'rupee', prefix: 'FFS',
    desc: 'A clear settlement statement with dues, recoveries and net payable.',
    subject: 'Full and Final Settlement',
    fieldsTable: true,
    fields: [
      ['lastWorkingDay', 'Last working day', 'date'],
      ['salaryDue', 'Salary due', 'text', '', '₹42,000'],
      ['leaveEncashment', 'Leave encashment', 'text', '', '₹18,000'],
      ['noticeRecovery', 'Notice recovery', 'text', '', '₹0'],
      ['netPayable', 'Net payable', 'text', '', '₹60,000'],
    ],
    body: `This statement sets out the full and final settlement for {{name}}, whose last working day with {{company}} was {{lastWorkingDay}}.

The calculation includes salary due to the last working day, encashment of eligible leave, and any approved reimbursements, less notice recovery, loans, advances, asset recovery and statutory deductions. The net amount payable is shown below and will be credited to the employee's registered bank account.

Acceptance of this settlement is subject to completion of the no-dues clearance. Any dispute must be raised within thirty days of receipt. This statement is issued without prejudice to either party's rights.`,
  },

  {
    id: 'noDues', label: 'No Dues Certificate', group: 'workplace', layout: 'letter', icon: 'check', prefix: 'NDC',
    desc: 'Certify completed clearance across departments before final settlement.',
    subject: 'No Dues Certificate',
    fields: [
      ['clearanceDate', 'Clearance date', 'date'],
      ['departments', 'Departments cleared', 'text', 'IT, finance, design and administration'],
      ['amountDue', 'Outstanding amount', 'text', 'nil'],
    ],
    body: `Dear {{name}},

This is to certify that you have completed the no-dues clearance process with {{company}} as of {{clearanceDate}}.

The following departments have confirmed that no dues remain: {{departments}}. Any outstanding amount recorded is {{amountDue}}, which has been adjusted in the full and final settlement.

Please keep this certificate with your relieving documents. If any department later identifies a pending item, we will contact you at the details on file. Thank you for completing the process promptly.`,
  },

  {
    id: 'addressConfirmation', label: 'Address Confirmation', group: 'workplace', layout: 'letter', icon: 'home', prefix: 'ADC',
    desc: 'Confirm the residential address on file and ask for corrections.',
    subject: 'Confirmation of Residential Address',
    fields: [
      ['addressLine', 'Address', 'text', '', '14 Ashram Road'],
      ['cityName', 'City', 'text', '{{city}}'],
      ['state', 'State', 'text', 'Gujarat'],
      ['pin', 'PIN code', 'text', ''],
      ['confirmedOn', 'Confirmed on', 'date'],
    ],
    body: `Dear {{name}},

This letter confirms the residential address recorded in your employee file as {{addressLine}}, {{cityName}}, {{state}} — {{pin}}.

Please review the details and inform the people team of any correction within seven days. The address is used for statutory correspondence, insurance and tax documents, so it is important that it is current.

You confirmed these details on {{confirmedOn}}. Changes after this date should be submitted in writing with supporting proof.`,
  },

  {
    id: 'grievanceAck', label: 'Grievance Acknowledgement', group: 'workplace', layout: 'letter', icon: 'people', prefix: 'GRV',
    desc: 'Acknowledge a grievance, name the officer and set a hearing date.',
    subject: 'Acknowledgement of Grievance',
    fields: [
      ['grievanceType', 'Grievance type', 'text', 'workplace behaviour'],
      ['submittedOn', 'Submitted on', 'date'],
      ['reference', 'Reference', 'text', '', 'GRV/2026/014'],
      ['officer', 'Grievance officer', 'text', 'Head of People'],
      ['hearingDate', 'Discussion date', 'date'],
    ],
    body: `Dear {{name}},

We acknowledge receipt of your grievance regarding {{grievanceType}}, submitted on {{submittedOn}} and recorded under reference {{reference}}.

{{officer}} has been appointed to review the matter. You will be invited to a discussion on {{hearingDate}}, and you may bring a colleague or representative if you wish. All information will be handled confidentially and without retaliation.

Please share any documents or names of witnesses before the meeting. We aim to communicate the outcome within ten working days of the discussion. Thank you for raising the matter with us.`,
  },

  {
    id: 'wfhApproval', label: 'Work From Home Approval', group: 'workplace', layout: 'letter', icon: 'home', prefix: 'WFH',
    desc: 'Approve a work-from-home window with location, days and expectations.',
    subject: 'Work From Home Approval',
    fields: [
      ['fromDate', 'From', 'date'],
      ['toDate', 'To', 'date'],
      ['days', 'Working days', 'number', 5],
      ['remoteLocation', 'Work location', 'text', '', 'Home office'],
    ],
    body: `Dear {{name}},

Your request to work from home from {{fromDate}} to {{toDate}}, for {{days}} working days, has been approved.

You will work from {{remoteLocation}} and remain available during core hours. Please attend any onsite meetings or client commitments as usual, and keep your manager informed of your schedule.

You are responsible for a safe workspace and for protecting company data. This approval does not change your terms of employment. If your circumstances change, speak to your manager so the arrangement can be reviewed.`,
  },

  /* ============================================================
     Pay & benefits
     ============================================================ */
  {
    id: 'salaryStructure', label: 'Salary Structure Letter', group: 'benefits', layout: 'letter', icon: 'rupee', prefix: 'SST',
    desc: 'Explain annual CTC, basic, HRA, allowances and monthly deductions.',
    subject: 'Salary Structure',
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['annualCtc', 'Annual CTC', 'text', '', '₹9,60,000'],
      ['basic', 'Basic salary (monthly)', 'text', '', '₹40,000'],
      ['hra', 'HRA (monthly)', 'text', '', '₹16,000'],
      ['allowances', 'Other allowances (monthly)', 'text', '', '₹14,000'],
      ['deductions', 'Deductions (monthly)', 'text', '', '₹4,200'],
    ],
    body: `Dear {{name}},

This letter sets out your salary structure with effect from {{effectiveDate}}.

Your annual cost to company is {{annualCtc}}, comprising basic salary of {{basic}}, house rent allowance of {{hra}}, and other allowances of {{allowances}}. Statutory and voluntary deductions currently total {{deductions}} per month.

The detailed components appear in your payslip each month. This structure may be revised in line with company policy and applicable law. All other terms of your employment remain unchanged. Please keep this letter with your employment records.`,
  },

  {
    id: 'ctcBreakup', label: 'CTC Breakup Statement', group: 'benefits', layout: 'memo', icon: 'docs', prefix: 'CTC',
    desc: 'Show fixed pay, variable pay, benefits and employer contributions.',
    subject: 'Annual CTC Breakup',
    fieldsTable: true,
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['annualCtc', 'Annual CTC', 'text', '', '₹9,60,000'],
      ['fixedPay', 'Fixed pay', 'text', '', '₹7,80,000'],
      ['variablePay', 'Variable pay', 'text', '', '₹90,000'],
      ['benefits', 'Insured benefits', 'text', '', '₹30,000'],
      ['employerPf', 'Employer PF', 'text', '', '₹46,800'],
      ['gratuity', 'Gratuity provision', 'text', '', '₹18,000'],
    ],
    body: `This statement explains the annual cost to company for {{name}} as of {{effectiveDate}}.

Fixed pay includes salary and allowances. Variable pay is eligible only when the plan conditions are met. Benefits include employer contributions and insured benefits. The total CTC of {{annualCtc}} is an annual figure and is not a promise of a particular monthly amount in every case.

Employer provident fund of {{employerPf}} and gratuity provision of {{gratuity}} are included in the CTC but are not paid monthly in hand. Please refer to your salary structure letter for the monthly breakdown.`,
  },

  {
    id: 'arrearsLetter', label: 'Arrears Letter', group: 'benefits', layout: 'letter', icon: 'rupee', prefix: 'ARR',
    desc: 'Explain arrears for a period, the reason and the payout date.',
    subject: 'Salary Arrears',
    fields: [
      ['periodFrom', 'Period from', 'date'],
      ['periodTo', 'Period to', 'date'],
      ['arrearsAmount', 'Gross arrears', 'text', '', '₹28,000'],
      ['reason', 'Reason', 'text', 'salary revision applied retrospectively'],
      ['payoutDate', 'Payout date', 'date'],
    ],
    body: `Dear {{name}},

Following the revision of your salary, arrears are payable for the period {{periodFrom}} to {{periodTo}}.

The gross arrears amount is {{arrearsAmount}}, calculated as the difference between the revised and previous salary for the period. The reason recorded for the revision is {{reason}}.

The arrears will be paid with the payroll on {{payoutDate}}, subject to tax and other deductions. Please review the payslip and contact payroll if any component does not match your records.`,
  },

  {
    id: 'gratuityStatement', label: 'Gratuity Statement', group: 'benefits', layout: 'memo', icon: 'award', prefix: 'GRT',
    desc: 'Record gratuity payable with service years, wage basis and formula.',
    subject: 'Gratuity Statement',
    fieldsTable: true,
    fields: [
      ['lastWorkingDay', 'Last working day', 'date'],
      ['yearsService', 'Years of service', 'number', 5],
      ['basicSalary', 'Last drawn basic', 'text', '', '₹40,000'],
      ['gratuityAmount', 'Gratuity amount', 'text', '', '₹1,15,385'],
      ['formula', 'Formula', 'text', '15 days wages per completed year of service'],
    ],
    body: `This statement records the gratuity payable to {{name}} in connection with the end of employment on {{lastWorkingDay}}.

Date of joining: {{doj}}. Years of service considered: {{yearsService}}. Last drawn basic salary: {{basicSalary}}. Gratuity amount: {{gratuityAmount}}.

The amount has been calculated using {{formula}} and is subject to the statutory ceiling and the company's gratuity policy. It will be paid with the full and final settlement after no-dues clearance.

This statement is for information and does not create an entitlement beyond applicable law. Please retain it with your exit documents.`,
  },

  {
    id: 'pfStatement', label: 'Provident Fund Statement', group: 'benefits', layout: 'memo', icon: 'docs', prefix: 'PFS',
    desc: 'Summarise PF contributions, pension share and interest for a period.',
    subject: 'Provident Fund Contribution Statement',
    fieldsTable: true,
    fields: [
      ['periodFrom', 'Period from', 'date'],
      ['periodTo', 'Period to', 'date'],
      ['employeeShare', 'Employee contribution', 'text', '', '₹57,600'],
      ['employerShare', 'Employer contribution', 'text', '', '₹57,600'],
      ['pension', 'Pension fund share', 'text', '', '₹20,640'],
      ['interest', 'Interest credited', 'text', '', '₹9,840'],
    ],
    body: `This statement summarises the provident fund contributions for {{name}} (UAN {{pfUan}}) for the period {{periodFrom}} to {{periodTo}}.

Employee contribution: {{employeeShare}}. Employer contribution: {{employerShare}}, including the pension fund share of {{pension}}. Interest credited: {{interest}}.

The balances shown are as recorded by the provident fund office and may be updated after the annual reconciliation. For withdrawals, transfers or corrections, use the official EPFO portal or contact payroll with your UAN and member ID.`,
  },

  {
    id: 'taxStatement', label: 'TDS Statement', group: 'benefits', layout: 'memo', icon: 'docs', prefix: 'TDS',
    desc: 'Summarise gross earnings, exemptions, taxable income and TDS.',
    subject: 'Tax Deducted at Source Statement',
    fieldsTable: true,
    fields: [
      ['financialYear', 'Financial year', 'text', '2025-26'],
      ['employerTan', 'Employer TAN', 'text', ''],
      ['grossEarnings', 'Gross earnings', 'text', '', '₹9,60,000'],
      ['exemptions', 'Exemptions and deductions', 'text', '', '₹2,10,000'],
      ['taxableIncome', 'Taxable income', 'text', '', '₹7,50,000'],
      ['taxDeducted', 'Tax deducted', 'text', '', '₹52,500'],
    ],
    body: `This statement summarises the tax deducted at source for {{name}} for the financial year {{financialYear}}.

Gross earnings: {{grossEarnings}}. Exemptions and deductions considered: {{exemptions}}. Taxable income: {{taxableIncome}}. Tax deducted: {{taxDeducted}}.

The figures are based on the declarations and proofs submitted up to the date of this statement. A final reconciliation will be made at year end, and any shortfall or excess will be adjusted in the last payroll or refunded through the tax return.

This is a summary, not a substitute for Form 16 or official tax records.`,
  },

  {
    id: 'form16Summary', label: 'Form 16 Summary', group: 'benefits', layout: 'memo', icon: 'docs', prefix: 'F16',
    desc: 'Accompany Form 16 with employer TAN, salary and tax figures.',
    subject: 'Form 16 Summary',
    fieldsTable: true,
    fields: [
      ['financialYear', 'Financial year', 'text', '2025-26'],
      ['employerTan', 'Employer TAN', 'text', ''],
      ['grossSalary', 'Gross salary', 'text', '', '₹9,60,000'],
      ['deductions', 'Deductions claimed', 'text', '', '₹2,10,000'],
      ['taxPayable', 'Tax payable', 'text', '', '₹52,500'],
    ],
    body: `This summary accompanies Form 16 for {{name}} for the financial year {{financialYear}}.

Employer TAN: {{employerTan}}. Gross salary: {{grossSalary}}. Deductions claimed: {{deductions}}. Tax payable: {{taxPayable}}.

Form 16 Part A contains the tax deducted and deposited by {{company}}, while Part B contains the salary and deduction computation. Please verify the figures against your own records and your income tax return.

If you believe any figure is incorrect, contact payroll before filing your return so the certificate can be corrected centrally.`,
  },

  {
    id: 'investmentDeclaration', label: 'Investment Declaration', group: 'benefits', layout: 'memo', icon: 'doc', prefix: 'IVD',
    desc: 'Collect tax-saving declarations for provisional TDS computation.',
    subject: 'Investment and Exemption Declaration',
    fieldsTable: true,
    fields: [
      ['financialYear', 'Financial year', 'text', '2025-26'],
      ['section80c', 'Section 80C', 'text', '', '₹1,50,000'],
      ['section80d', 'Section 80D', 'text', '', '₹25,000'],
      ['homeLoanInterest', 'Home loan interest', 'text', '', '₹2,00,000'],
      ['otherExemptions', 'Other exemptions', 'text', ''],
      ['total', 'Total declared', 'text', '', '₹3,75,000'],
    ],
    body: `I, {{name}}, declare my tax-saving investments and expenses for the financial year {{financialYear}} for the purpose of estimating tax deducted at source.

Section 80C investments: {{section80c}}. Medical insurance under Section 80D: {{section80d}}. Home loan interest: {{homeLoanInterest}}. Other exemptions: {{otherExemptions}}. Total declared: {{total}}.

I understand that the tax will be deducted provisionally on the basis of this declaration and that I must submit proof by the deadline announced by payroll. If proofs are not submitted or are insufficient, tax will be recomputed without the benefit of the declaration.`,
  },

  {
    id: 'salaryAdvance', label: 'Salary Advance Letter', group: 'benefits', layout: 'letter', icon: 'rupee', prefix: 'SAD',
    desc: 'Approve a salary advance with recovery instalments and start month.',
    subject: 'Salary Advance Approval',
    fields: [
      ['advanceAmount', 'Advance amount', 'text', '', '₹30,000'],
      ['reason', 'Reason', 'text', 'medical expenses'],
      ['installments', 'Instalments', 'number', 3],
      ['firstDeduction', 'First recovery', 'text', 'next payroll'],
    ],
    body: `Dear {{name}},

Your request for a salary advance of {{advanceAmount}} has been approved for the reason recorded as {{reason}}.

The advance will be recovered in {{installments}} equal instalments, starting with the payroll for {{firstDeduction}}. The recovery will appear as a separate line on your payslip until the amount is fully repaid.

If your employment ends before full recovery, the balance may be adjusted against your final settlement. Please keep a copy of this approval. Contact payroll if you need to change the recovery schedule.`,
  },

  {
    id: 'advanceSanction', label: 'Advance Sanction Memo', group: 'benefits', layout: 'memo', icon: 'check', prefix: 'ADS',
    desc: 'Formal sanction of an advance with approver and recovery schedule.',
    subject: 'Sanction of Salary Advance',
    fieldsTable: true,
    fields: [
      ['advanceAmount', 'Advance amount', 'text', '', '₹30,000'],
      ['approver', 'Approver', 'text', ''],
      ['approvedOn', 'Approved on', 'date'],
      ['recoveryStart', 'Recovery starts', 'date'],
      ['installments', 'Instalments', 'number', 3],
    ],
    body: `This letter sanctions a salary advance for {{name}} (employee code {{code}}) on the terms below.

The advance is approved by {{approver}} on {{approvedOn}}. Recovery begins with the payroll for {{recoveryStart}} and continues for {{installments}} months. No interest is charged unless the advance remains unpaid after the agreed period or employment ends.

The employee authorises the company to recover the outstanding balance from salary or final settlement. This sanction is subject to the advance policy and does not create a recurring entitlement.`,
  },

  {
    id: 'expenseReimbursement', label: 'Expense Reimbursement', group: 'benefits', layout: 'memo', icon: 'invoice', prefix: 'EXP',
    desc: 'Claim business expenses with category, amount, receipts and approval.',
    subject: 'Expense Reimbursement Claim',
    fieldsTable: true,
    fields: [
      ['claimPeriod', 'Claim period', 'text', 'October 2026'],
      ['category', 'Category', 'select', 'Travel', '', ['Travel', 'Meals', 'Office supplies', 'Client entertainment', 'Other']],
      ['amountClaimed', 'Amount claimed', 'text', '', '₹8,400'],
      ['receiptsAttached', 'Receipts attached', 'text', '4 bills'],
      ['approver', 'Approver', 'text', '{{reportingTo}}'],
    ],
    body: `This claim records business expenses incurred by {{name}} for the period {{claimPeriod}}.

Category: {{category}}. Amount claimed: {{amountClaimed}}. Receipts attached: {{receiptsAttached}}. Approval is requested from {{approver}}.

The claimant confirms that the expenses were incurred for company business, are not duplicated in another claim, and comply with the travel and expense policy. Original bills must be retained for audit. Payment will be made through payroll or accounts once approved, and any personal or ineligible items will be excluded.`,
  },

  {
    id: 'reimbursementApproval', label: 'Reimbursement Approval', group: 'benefits', layout: 'letter', icon: 'check', prefix: 'RBA',
    desc: 'Approve a reimbursement claim with amount, payout date and exclusions.',
    subject: 'Reimbursement Approval',
    fields: [
      ['claimRef', 'Claim reference', 'text', '', 'EXP/2026/041'],
      ['amountApproved', 'Amount approved', 'text', '', '₹7,900'],
      ['payoutDate', 'Payout date', 'date'],
      ['deduction', 'Amount excluded', 'text', '₹500'],
    ],
    body: `Dear {{name}},

Your reimbursement claim {{claimRef}} has been approved for {{amountApproved}}.

The approved amount will be paid on {{payoutDate}}. Items not approved or any amount deducted are recorded as {{deduction}}. Reimbursements are paid against valid receipts and are exempt from tax only where the applicable rules allow.

Please retain the original bills for your records. If you believe an item was excluded in error, contact accounts within fourteen days with the supporting document.`,
  },

  {
    id: 'travelClaim', label: 'Travel Claim Form', group: 'benefits', layout: 'memo', icon: 'swap', prefix: 'TRV',
    desc: 'Claim trip fare, lodging and expenses with route and bills.',
    subject: 'Travel Expense Claim',
    fieldsTable: true,
    fields: [
      ['tripFrom', 'From', 'text', ''],
      ['tripTo', 'To', 'text', ''],
      ['travelDates', 'Travel dates', 'text', '12 to 15 October 2026'],
      ['fare', 'Fare', 'text', '', '₹12,400'],
      ['lodging', 'Lodging', 'text', '', '₹9,000'],
      ['totalClaim', 'Total claim', 'text', '', '₹23,800'],
    ],
    body: `This travel claim covers the business trip by {{name}} from {{tripFrom}} to {{tripTo}} during {{travelDates}}.

Fare: {{fare}}. Lodging: {{lodging}}. Other eligible expenses are included in the total claim of {{totalClaim}}. Bills for each item are attached.

The claimant confirms that the travel was approved, the expenses are actual and necessary, and no amount has been claimed twice. Reimbursement is subject to the travel policy and approval by the reporting manager. Any personal portion has been excluded.`,
  },

  {
    id: 'medicalReimbursement', label: 'Medical Reimbursement', group: 'benefits', layout: 'memo', icon: 'award', prefix: 'MDR',
    desc: 'Claim treatment costs with hospital, bills and approved amount.',
    subject: 'Medical Reimbursement Claim',
    fieldsTable: true,
    fields: [
      ['patientName', 'Patient', 'text', '{{name}}'],
      ['treatment', 'Treatment', 'text', ''],
      ['hospital', 'Hospital / clinic', 'text', ''],
      ['treatmentPeriod', 'Treatment period', 'text', ''],
      ['billAmount', 'Bill amount', 'text', '', '₹48,000'],
      ['approvedAmount', 'Approved amount', 'text', '', '₹40,000'],
    ],
    body: `This medical reimbursement claim is submitted by {{name}} for {{patientName}}.

Treatment: {{treatment}}. Hospital or clinic: {{hospital}}. Period: {{treatmentPeriod}}. Bill amount: {{billAmount}}. Amount approved: {{approvedAmount}}.

The claim is supported by prescriptions, bills and discharge documents where applicable. Reimbursement is subject to the group health policy, eligible limits and the insurer's decision. Amounts covered directly by insurance must not be claimed here. Payment will be made to the employee's registered bank account.`,
  },

  {
    id: 'commissionStatement', label: 'Commission Statement', group: 'benefits', layout: 'memo', icon: 'rupee', prefix: 'CMS',
    desc: 'Show sales value, rate, commission earned and payout date.',
    subject: 'Sales Commission Statement',
    fieldsTable: true,
    fields: [
      ['commissionPeriod', 'Period', 'text', 'Q2 FY 2025-26'],
      ['salesValue', 'Sales value', 'text', '', '₹24,00,000'],
      ['rate', 'Commission rate', 'text', '2.5%'],
      ['commission', 'Commission earned', 'text', '', '₹60,000'],
      ['payoutDate', 'Payout date', 'date'],
    ],
    body: `This statement records the sales commission earned by {{name}} for {{commissionPeriod}}.

Sales value attributable: {{salesValue}}. Commission rate: {{rate}}. Commission earned: {{commission}}.

The calculation follows the commission plan in force for the period and excludes cancelled, returned or unpaid sales where the plan requires. Any advance or adjustment is shown separately. Payment will be made on {{payoutDate}}, subject to tax and the terms of the plan.`,
  },

  {
    id: 'salaryHold', label: 'Salary Hold Notice', group: 'benefits', layout: 'letter', icon: 'sessions', prefix: 'SLH',
    desc: 'Notify a temporary salary hold with reason, release date and contact.',
    subject: 'Temporary Hold on Salary Disbursement',
    fields: [
      ['holdFrom', 'Hold from', 'date'],
      ['holdReason', 'Reason', 'text', 'pending verification of bank details'],
      ['releaseDate', 'Expected release', 'date'],
      ['contactOfficer', 'Contact', 'text', 'Payroll team'],
    ],
    body: `Dear {{name}},

We regret to inform you that your salary payment has been placed on hold with effect from {{holdFrom}}.

The reason recorded is {{holdReason}}. The hold is a temporary administrative measure and does not by itself change your employment terms. Payroll will release the payment on {{releaseDate}} once the matter is resolved.

Please contact {{contactOfficer}} as soon as possible so we can complete the review. If the hold causes hardship, tell us and we will consider an interim arrangement while the issue is resolved.`,
  },

  {
    id: 'bankUpdate', label: 'Bank Account Update', group: 'benefits', layout: 'letter', icon: 'check', prefix: 'BNK',
    desc: 'Confirm a change of salary account with verification requirements.',
    subject: 'Change of Salary Bank Account',
    fields: [
      ['effectiveDate', 'Effective date', 'date'],
      ['accountHolder', 'Account holder', 'text', '{{name}}'],
      ['newBank', 'Bank', 'text', ''],
      ['newAccount', 'Account number', 'text', ''],
      ['ifscCode', 'IFSC', 'text', ''],
    ],
    body: `Dear {{name}},

This letter confirms the change of your salary bank account with effect from {{effectiveDate}}.

Account holder: {{accountHolder}}. New bank: {{newBank}}. Account number: {{newAccount}}. IFSC: {{ifscCode}}.

Please attach a cancelled cheque or bank statement showing the account details. Payroll will update the record after verification. Until the change is effective, salary will continue to be paid to the existing account.

You are responsible for ensuring the details are correct. The company is not liable for delays caused by incorrect information supplied by the employee.`,
  },

  {
    id: 'insuranceEnrollment', label: 'Group Health Enrolment', group: 'benefits', layout: 'memo', icon: 'award', prefix: 'GHE',
    desc: 'Enrol an employee and dependants in group health cover.',
    subject: 'Group Health Insurance Enrolment',
    fieldsTable: true,
    fields: [
      ['planName', 'Plan', 'select', 'Family floater', '', ['Individual', 'Family floater', 'Parent cover']],
      ['sumInsured', 'Sum insured', 'text', '', '₹5,00,000'],
      ['dependants', 'Dependants covered', 'text', 'spouse and one child'],
      ['premium', 'Annual premium', 'text', '', '₹14,500'],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This form enrols {{name}} in the group health insurance plan offered by {{company}}.

Plan: {{planName}}. Sum insured: {{sumInsured}}. Dependants covered: {{dependants}}. Annual premium: {{premium}}, of which the employee share will be recovered through payroll where applicable. Effective date: {{effectiveDate}}.

The employee confirms that the details of dependants are accurate and agrees to the policy terms and claim process. Coverage is subject to the insurer's acceptance, waiting periods and exclusions. Changes in dependants or coverage must be reported within thirty days.`,
  },
]);
