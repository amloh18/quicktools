/* ============================================================
   QuickDoc tools — catalogue engine
   Adds the extended document catalogue to DOC_TYPES without
   changing the core schemas. Category files call
   QDCatalog.register([...]) with compact definitions.
   ============================================================ */
'use strict';

(function () {
  const FIELD_TYPES = new Set(['text', 'date', 'number', 'select', 'textarea']);

  /* every token tokensFor() can resolve from the roster and brand */
  const BASE_TOKENS = new Set([
    'company', 'companyShort', 'tagline', 'address', 'city', 'phone', 'email', 'website',
    'cin', 'gstin', 'companyEmail', 'signatory', 'signatoryRole', 'name', 'firstName',
    'designation', 'department', 'code', 'doj', 'dol', 'pan', 'pfNo', 'pfUan', 'esiNo',
    'bankName', 'bankAccount', 'ifsc', 'location', 'band', 'reportingTo', 'employeeEmail',
    'employeePhone', 'guardian', 'date', 'dateShort', 'place', 'ref', 'period', 'year',
    'title', 'annualCTC', 'monthlyGross', 'monthlyNet', 'guardianLine',
    'employmentStatusLower', 'bonafideRole',
  ]);

  const CATALOGUE_GROUPS = [
    { id: 'hiring', label: 'Hiring & onboarding', note: 'From offer to first day — contracts, checks and starter paperwork.' },
    { id: 'workplace', label: 'Employee relations', note: 'Confirmation, performance, leave, transfers and exits.' },
    { id: 'benefits', label: 'Pay & benefits', note: 'Salary structures, statutory statements and reimbursements.' },
    { id: 'tax', label: 'Tax & filing', note: 'Returns, computations, disclosures and tax-authority correspondence.' },
    { id: 'finance', label: 'Finance & accounts', note: 'Quotations, purchase orders, receipts and no-objection letters.' },
    { id: 'legal', label: 'Legal & compliance', note: 'NDAs, policies, declarations and formal notices.' },
    { id: 'sales', label: 'Sales & customers', note: 'Proposals, order confirmations, warranties and renewals.' },
    { id: 'procurement', label: 'Procurement', note: 'Vendor onboarding, RFQs, inspections and rate contracts.' },
    { id: 'projects', label: 'Projects & operations', note: 'Charters, reports, sign-offs and operational registers.' },
    { id: 'learning', label: 'Academics & training', note: 'Transcripts, course awards and academic correspondence.' },
    { id: 'immigration', label: 'Immigration & travel', note: 'Visa support, secondments and travel authorisation.' },
    { id: 'health', label: 'Health & insurance', note: 'Medical certificates, claims and workplace health records.' },
    { id: 'personal', label: 'Personal & individual', note: 'Rent, affidavits, applications and personal correspondence.' },
    { id: 'notices', label: 'Notices & circulars', note: 'Office communications, holiday notices and advisories.' },
  ];

  const TICKER = ['payslip', 'offerLetter', 'employmentContract', 'promotionLetter', 'experience',
    'salaryCertificate', 'salaryStructure', 'rentAgreement', 'mutualNda', 'purchaseOrder',
    'businessProposal', 'meetingMinutes', 'visaCoverLetter', 'degree', 'trainingCertificate',
    'warningLetter', 'nocVehicle', 'relieving'];

  /* Sample values so every template reads as a finished document, not a
     form full of gaps. Category files can still set their own defaults. */
  const SAMPLE_DEFAULTS = {
    academicYear: '2025-26',
    acceptedBy: 'Devika Iyer, Finance',
    accommodation: 'The Grand Residency, East Avenue, Singapore',
    accountManager: 'Devika Iyer',
    accountNumber: '5012 8842 9931',
    achievement: 'leading the Northwind identity refresh for Acme Retail',
    action: 'replaced the faulty control board and recalibrated the machine',
    actionRequired: 'all team leads must brief their teams and update the roster by 20 November',
    actions: 'Mira to share the revised concept boards by 14 November; Jon to confirm vendor slots by 18 November',
    addressLine: '12, Palm Grove, Satellite',
    advanceAmount: '₹40,000',
    advocate: 'Adv. Priya Nair, Nair & Associates',
    affectedServices: 'email, the design file server and the shared print queue',
    agency: 'AuthBridge Checks Pvt. Ltd.',
    agendaItems: 'scope review, milestone plan, roles and dependencies, risks and open questions',
    allowances: '₹9,000',
    amount: '₹1,25,000',
    amountApproved: '₹18,600',
    amountClaimed: '₹18,600',
    amountDue: '₹1,18,000',
    amountPaid: '₹1,45,000',
    annualCtc: '₹18,00,000',
    apologyFor: 'the delayed delivery of your order',
    applicant: 'Mira Patel',
    applicantAddress: '12, Palm Grove, Satellite, Ahmedabad - 380015',
    applicationType: 'employment visa',
    approvedAmount: '₹24,500',
    approvedBy: 'Avery Chen',
    approver: 'Devika Iyer',
    arrearsAmount: '₹42,000',
    asset: 'MacBook Pro 14-inch',
    assetDetails: 'a leased Honda City, registration GJ-01-RK-4821',
    attendees: 'Mira Patel, Jon Bell, Devika Iyer, Sameer Kulkarni',
    attorney: 'Kavita Mehta',
    attorneyName: 'Kavita Mehta',
    authority: 'the Visa Officer, High Commission of Singapore',
    authorizedPerson: 'Jon Bell',
    awardName: "Director's Merit Award",
    bankBranch: 'Satellite',
    bankDetails: 'HDFC Bank, Satellite branch, account 5012 8842 9931, IFSC HDFC0000123',
    basic: '₹60,000',
    basicSalary: '₹42,000',
    batchNo: 'LOT-2026-0418',
    benefits: '17 days paid leave, group health cover of ₹5,00,000 and an annual learning allowance',
    billAmount: '₹32,400',
    blockers: 'final content sign-off from the client and access to the production image library',
    borrower: 'Jon Bell',
    branch: 'Communication Design',
    buddy: 'Devika Iyer',
    budget: '₹12,00,000',
    budgetUsed: '₹4,80,000 (40 per cent)',
    candidate: 'Rahul Menon',
    cardNumber: 'NW-104',
    category: 'Print and production',
    cause: 'a scheduled certificate renewal did not reach the load balancer',
    cgpa: '8.7 on a 10-point scale',
    chair: 'Avery Chen',
    change: 'add a mobile checkout flow to the release',
    chassisNo: 'MBJFC26G4RJA18452',
    claim: 'payment of ₹2,45,000 for design and production services delivered in March 2026',
    claimAmount: '₹86,000',
    claimRef: 'CLM/2026/037',
    claims: 'all claims, demands and causes of action arising from the project',
    class: 'Class 9, Section B',
    client: 'Acme Retail Pvt. Ltd.',
    commission: '₹36,000',
    companyHiring: 'Lumen Foods Pvt. Ltd.',
    compensation: 'a 15 per cent credit on your next order',
    complaintAbout: 'a damaged armchair delivered on 12 October',
    consentPurpose: 'a school excursion to the Gujarat Science City',
    consideration: '₹1,00,000 and the opportunity to work with the studio',
    consignee: 'Acme Retail Pvt. Ltd., Warehouse 4, Sanand',
    contact: 'the facilities desk at +91 79 4000 2090',
    contactPerson: 'Nikhil Joshi',
    contacts: 'Nikhil Joshi, operations - nik@meridiansupply.in; Kavita Mehta, accounts - kavita@northwind.design',
    contractValue: '₹8,40,000',
    contribution: 'the patient, rigorous rebuild of the design system',
    contributions: 'Northwind will contribute design and research; the partner will contribute field data and distribution',
    coordinator: 'Jon Bell',
    correctiveAction: 'added a monitored expiry alert and a monthly certificate audit',
    country: 'Singapore',
    course: 'Foundation in Interaction Design',
    courseName: 'Advanced Brand Systems',
    credits: '5 per cent of the monthly fee for each hour of missed availability',
    ctc: '₹18,00,000',
    currentAddress: '12, Palm Grove, Satellite, Ahmedabad - 380015',
    customer: 'Acme Retail Pvt. Ltd.',
    dataCategories: 'contact details, payroll information, attendance records and performance reviews',
    dataTypes: 'employee contact details, bank account information and attendance logs',
    decision: 'proceed with the modular identity system and retire the legacy wordmark',
    decisions: 'the modular identity system was approved; the launch moves to 12 December',
    deductions: '₹3,200',
    defectsOpen: '2 low-severity defects, both accepted with workarounds',
    deliverables: 'brand strategy, identity system, packaging artwork and a launch toolkit',
    deliverySite: 'Northwind Design Co., 14 Ashram Road, Ahmedabad - 380009',
    description: 'stationery, courier and meeting refreshments',
    destination: 'Singapore',
    destinationCountry: 'Singapore',
    diagnosis: 'acute viral pharyngitis',
    dispute: 'unpaid invoices for the March and April 2026 production runs',
    doctor: 'Dr. Neha Shah',
    donor: 'Rakesh Sharma',
    donorName: 'Rakesh Sharma',
    duration: '3 hours',
    emailId: 'mira.patel@northwind.design',
    emi: '₹9,450',
    employeeShare: '₹21,600',
    employerPf: '₹7,200',
    employerShare: '₹21,600',
    employerTan: 'AHMN12345C',
    engineer: 'Arjun Desai',
    equipment: 'a Ricoh IM C3000 multifunction printer',
    essentialContacts: 'Jon Bell (+91 99043 22840) and the facilities desk (+91 79 4000 2090)',
    estimatedCost: '₹1,85,000',
    event: 'the Northwind annual design review',
    eventName: 'Design Futures 2026',
    evidence: 'the load balancer logs, the deployment record and the incident timeline',
    examName: 'the final year design jury',
    exceptions: 'safety footwear is required in the production area regardless of dress',
    exemptions: 'standard deduction of ₹50,000 and House Rent Allowance exemption',
    facilitator: 'Avery Chen',
    facts: 'I have been a resident of Ahmedabad since 2019 and my name appears consistently in all official records',
    fare: '₹8,400',
    fee: '₹75,000 per month',
    feeAmount: '₹1,45,000',
    feedback: 'clearer handover notes and earlier visibility of workload peaks would help',
    fees: 'billed monthly in arrears against approved statements of work',
    fixedPay: '₹15,00,000',
    fromCity: 'Mumbai',
    fromDepartment: 'Design',
    fromOwner: 'Mira Patel',
    fromYear: '2024',
    giftDescription: 'a gold necklace and a silver tableware set',
    giftValue: '₹1,10,000',
    grade: 'A grade, 86 per cent',
    gratuity: '₹36,000',
    gratuityAmount: '₹1,21,154',
    grossEarnings: '₹18,00,000',
    grossSalary: '₹17,64,000',
    handoverItems: 'the project plan, decision log, client correspondence and open design files',
    handoverTo: 'Jon Bell',
    helpline: '+91 79 4000 2095',
    highlights: 'the identity system was approved in the first review and the packaging artwork is on schedule',
    holidayName: 'Diwali',
    homeLoanInterest: '₹1,65,000',
    hospital: 'CIMS Hospital, Ahmedabad',
    hostEntity: 'Northwind Design Singapore Pte. Ltd.',
    hra: '₹24,000',
    ifscCode: 'HDFC0000123',
    impact: 'two additional weeks of design effort and ₹80,000 in production cost',
    incidentLocation: 'the Ahmedabad studio reception',
    incidentRef: 'INC-2026-0412',
    injuredPerson: 'Jon Bell',
    injury: 'a minor sprain to the right wrist',
    inspectedBy: 'Sameer Kulkarni',
    inspector: 'Sameer Kulkarni',
    instructor: 'Avery Chen',
    interest: '₹4,860',
    interviewer: 'Avery Chen',
    investment: '₹4,80,000 excluding GST',
    invitee: 'Mira Patel',
    invoiceRef: 'INV/2026/108',
    issue: 'the checkout page failed to load on mobile',
    issuedBy: 'Avery Chen',
    item: 'ergonomic task chair, model Ergo 220',
    itemFound: 'a black leather wallet with a blue card holder',
    items: 'brand guideline folders, 500 units',
    jobRole: 'Senior Product Designer',
    justification: 'the current chair is beyond repair and the team is expanding by two designers',
    keyStrength: 'a strong record of turning research into clear, production-ready design systems',
    landlordName: 'Rakesh Sharma',
    leaveEncashment: '₹18,000',
    leaveReason: 'a family wedding in Jaipur',
    lessons: 'early content sign-off and a single asset owner prevent most production delays',
    lessorName: 'Rakesh Sharma',
    licenceFee: '₹28,000',
    licensor: 'Northwind Design Co.',
    licensorName: 'Rakesh Sharma',
    loanAccount: 'HL-2021-448219',
    locationFound: 'the second-floor meeting room',
    locationName: 'the Ahmedabad studio production area',
    lodging: '₹4,200',
    lostWages: '₹12,000',
    manager: 'Sameer Kulkarni',
    material: 'A4 folded brochures printed on 170 gsm matt art paper',
    measures: 'enable multi-factor authentication, verify unexpected payment requests by phone, and report suspicious messages',
    medicalCost: '₹48,000',
    meetingTitle: 'Weekly project review',
    members: 'Mira Patel, Jon Bell and two dependent children',
    mentor: 'Avery Chen',
    milestone: 'Phase 1: brand strategy and identity directions',
    minorName: 'Aarav Patel',
    mitigation: 'monthly vendor reviews and a dual-source agreement for critical print work',
    monthlyLease: '₹45,000',
    monthlyRent: '₹35,000',
    netPayable: '₹86,450',
    newAccount: '5012 8842 9931',
    newBank: 'HDFC Bank',
    newCtc: '₹21,50,000',
    nextSteps: 'finalise the packaging dielines by 22 November and schedule the launch review for 2 December',
    notes: 'All acceptance criteria were met; no open items.',
    noticeRecovery: '₹18,000',
    objective: 'launch a unified identity across retail, packaging and digital channels by March 2027',
    obligation: 'any breach of confidentiality or misuse of the disclosed materials',
    observations: 'the shop drawings match the approved layout and the electrical first fix is complete',
    oldName: 'Mira Desai',
    onboardingLink: 'https://northwind.design/welcome/acme',
    openIssues: 'the client approval for packaging copy is still pending',
    orderRef: 'PO/2026/0418',
    orderValue: '₹2,36,000',
    organization: 'Lumen Foods Pvt. Ltd.',
    originalBill: 'BILL/2026/092',
    originalInvoice: 'INV/2026/096',
    originalOrder: 'PO/2026/0388',
    otherExemptions: 'nil',
    outcome: 'the new identity launched across 42 retail stores and online channels',
    outstanding: 'two invoices totalling ₹1,18,000 remain unpaid; no open purchase orders',
    owner: 'Mira Patel',
    paidBy: 'Devika Iyer',
    panel: 'Avery Chen and Sameer Kulkarni',
    parties: 'Northwind Design Co. and Lumen Foods Pvt. Ltd.',
    partner: 'Lumen Foods Pvt. Ltd.',
    passportNumber: 'Z4821963',
    patientName: 'Aarav Patel',
    payee: 'Meridian Supply Co.',
    payout: '₹85,000',
    pension: '₹7,200',
    pin: '380015',
    planName: 'Northwind Secure Health',
    poRef: 'PO/2026/0418',
    policyName: 'Remote Working Policy',
    policyNo: 'HLT/2026/448219',
    portfolioLink: 'https://mira.studio/work',
    powersGranted: 'collecting documents, appearing before government offices and signing routine correspondence',
    precautions: 'wash hands frequently, ventilate meeting rooms and stay home while unwell',
    premium: '₹18,600',
    previousAddress: '7, Sunrise Residency, Maninagar, Ahmedabad - 380008',
    principal: '₹5,00,000',
    procedure: 'a laparoscopic cholecystectomy',
    processor: 'Meridian Data Services Pvt. Ltd.',
    product: 'a Northwind Studio 12 mechanical keyboard',
    productCategory: 'studio furniture and accessories',
    programme: 'Bachelor of Design',
    programmeName: 'Studio Internship Programme',
    progress: 'discovery and concept development are complete; detailed design is 60 per cent complete',
    project: 'Acme retail identity refresh',
    projectName: 'Acme retail identity refresh',
    propertyAddress: '12, Palm Grove, Satellite, Ahmedabad - 380015',
    purpose: 'a client workshop and project review',
    purposes: 'payroll, benefits administration, statutory compliance and performance management',
    rate: '₹3,000',
    rationale: 'the modular approach supports faster localisation and keeps a single visual system across formats',
    reason: 'a relocation to Bengaluru',
    receiptNumber: 'RCPT/2026/1042',
    receiptRef: 'RCPT/2026/1042',
    receivedFrom: 'Acme Retail Pvt. Ltd.',
    receivingParty: 'Lumen Foods Pvt. Ltd.',
    recipient: 'Meridian Supply Co.',
    recommendation: 'adopt a single content sign-off owner for every production release',
    recommendationDetail: 'Mira rebuilt the checkout flow in three days after mapping every failure point, then documented it so the team could maintain it without her',
    reference: 'GRV/2026/041',
    referenceNumber: 'PV/2026/10418',
    registrar: 'Dr. Meera Joshi',
    registrationNo: 'GJ-44821',
    relationship: 'a close family friend',
    release: 'v4.2',
    remarks: 'within specification; no deviations recorded',
    remedyOffered: 'a full replacement at no cost and a credit note for the inconvenience',
    remoteLocation: 'the Pune residence, with quarterly visits to the Ahmedabad studio',
    renewalFee: '₹9,600',
    replacement: 'Northwind Studio 14',
    reportPeriod: 'April to June 2026',
    reportingContact: 'Sameer Kulkarni, Lumen Foods Pvt. Ltd.',
    reportingManager: 'Avery Chen',
    requestDetail: 'the accounts team needs the updated GST certificate to process the October invoices',
    requestSubject: 'a copy of the updated GST registration certificate',
    requestedBy: 'Devika Iyer',
    residenceAddress: '12, Palm Grove, Satellite, Ahmedabad - 380015',
    resolution: 'we traced the fault to a damaged connector and replaced the full assembly',
    restrictions: 'the licence may not be used for competing products or shared with contractors',
    retention: 'the statutory retention period of eight years',
    revisedCtc: '₹21,50,000',
    risk: 'the print vendor may miss the packaging deadline',
    risks: 'a single-source print vendor and a pending client approval for packaging copy',
    role: 'Senior Product Designer',
    roleApplied: 'Senior Product Designer',
    rollNo: 'D24BD042',
    rollbackPlan: 'redeploy the previous release and restore the database snapshot from 02:00 IST',
    rootCause: 'the deployment script replaced the certificate without reloading the proxy',
    salary: '₹18,00,000',
    salaryDue: '₹1,20,000',
    salesValue: '₹24,00,000',
    scope: 'brand strategy, identity design and a launch toolkit',
    seat: 'desk 14, second floor',
    section80c: '₹1,50,000',
    section80d: '₹25,000',
    security: 'encryption at rest and in transit, role-based access and audit logging',
    securityDeposit: '₹1,05,000',
    serial: 'C02XK4M8JGH7',
    service: 'the customer portal',
    services: 'brand strategy, campaign design and monthly social media assets',
    settlementAmount: '₹1,50,000',
    siteName: 'Acme Retail, Prahladnagar store',
    skill: 'design systems and component libraries',
    skills: 'design systems, interaction design and front-end collaboration',
    society: 'Palm Grove Owners Association',
    software: 'Northwind Studio Suite 2026',
    specifications: '170 gsm matt art paper, four-colour print, matt lamination and folded to A4',
    sponsor: 'Devika Iyer',
    sponsorshipAmount: '₹75,000',
    stakeholders: 'the Acme brand team and the Northwind steering group',
    subscription: 'Northwind Studio Pro',
    sumInsured: '₹5,00,000',
    summary: 'the notice period is now 60 days and remote work requests must be approved a week in advance',
    supportDetails: 'employment confirmation, salary records, tax documents and a letter of sponsorship',
    supportPackage: 'two months of temporary accommodation, moving costs and school admission support',
    supportWindow: '72 hours after go-live',
    supportingDocs: 'the invoice copy, the delivery challan and the payment receipt',
    symptoms: 'fever, persistent cough and unusual fatigue',
    systems: 'email, the file server and the print queue',
    task: 'concept development, client reviews and production handover',
    taxAdjustment: '₹2,250',
    taxAmount: '₹18,000',
    taxDeducted: '₹1,42,000',
    taxId: '24AABCM4821N1Z4',
    taxPayable: '₹1,42,000',
    taxableIncome: '₹12,95,000',
    term: '12 months, renewed annually',
    terms: 'a 12-month secondment with the same grade, salary and benefits',
    tester: 'Farah Khan',
    threat: 'a rise in phishing emails that imitate the studio file-sharing notice',
    toCity: 'Pune',
    toDepartment: 'Operations',
    toInstitution: 'Gujarat Technical University',
    toLocation: 'the Pune studio',
    toOwner: 'Jon Bell',
    toYear: '2025',
    total: '₹2,40,000',
    totalClaim: '₹16,800',
    trainer: 'Avery Chen',
    trainingName: 'Design Systems in Practice',
    treatment: 'a short course of antibiotics and two days of rest',
    treatmentPeriod: '12 to 14 October 2026',
    tripFrom: 'Ahmedabad',
    tripTo: 'Mumbai',
    unitPrice: '₹2,360',
    value: '₹15,000',
    variablePay: '₹2,00,000',
    vehicleNo: 'GJ-01-RK-4821',
    vendor: 'Meridian Supply Co.',
    vendorCode: 'VEN-2026-041',
    vendorName: 'Meridian Supply Co.',
    venue: 'Northwind Design Co., 14 Ashram Road, Ahmedabad',
    venueName: 'The Courtyard, House 8, Bodakdev',
    visitor: 'Sameer Kulkarni',
    whatDidNot: 'late content approvals compressed the production window',
    whatWorked: 'weekly design reviews and a shared decision log kept the team aligned',
    workDescription: 'all brand identity artwork, packaging designs and related source files',
    workshopName: 'Packaging Design Fundamentals',
  };

  /* values that only make sense for one template, keyed by doc id */
  const DOC_DEFAULTS = {
    'affidavitGeneral.purpose': 'obtaining a duplicate share certificate',
    'authorizationLetter.purpose': 'collecting a parcel and signing delivery documents',
    'businessTravelLetter.purpose': 'a client workshop and regional office review',
    'dataProcessing.purpose': 'payroll, benefits and HR administration',
    'mou.purpose': 'co-developing a sustainability reporting toolkit',
    'nocProperty.purpose': 'residential use by the employee',
    'nocTravel.purpose': 'annual leave travel to Singapore',
    'oneWayNda.purpose': 'evaluating a potential design partnership',
    'siteVisitReport.purpose': 'a monthly progress review',
    'visaCoverLetter.purpose': 'attending a client design sprint',
    'visaInvitation.purpose': 'a two-week knowledge exchange and client workshops',

    'bonusLetter.amount': '₹85,000',
    'orderConfirmation.amount': '₹2,36,000',
    'legalNotice.claim': 'payment of ₹1,18,000 for design and production services delivered in March 2026',

    'nocProperty.owner': 'Mira Patel',
    'riskRegister.owner': 'Jon Bell',
    'actionItems.owner': 'Mira Patel',
    'decisionLog.owner': 'Avery Chen',
    'rootCause.owner': 'Jon Bell',
    'policyUpdate.owner': 'Avery Chen',

    'purchaseOrder.item': 'ergonomic task chair, model Ergo 220',
    'purchaseRequisition.item': 'a design workstation and 27-inch monitor',
    'goodsReturn.item': 'printed brochure stock, 500 units',
    'goodsRejection.item': 'printed brochure stock, 500 units',
    'deliveryChallan.items': 'brand guideline folders, 500 units',
    'salesOrder.items': 'brand guideline folders, 500 units',
    'goodsReceipt.items': 'brand guideline folders, 500 units',
    'rateContract.items': 'design, artwork and production services',
    'vendorRegistration.category': 'Print and production',
    'vendorApproval.category': 'Print and production',
    'empanelment.category': 'Design and digital services',

    'incidentReport.service': 'the customer portal',
    'slaAgreement.service': 'design and production services',
    'incidentReport.duration': '2 hours 15 minutes',
    'completionCertificate.duration': '12 weeks',
    'msaAgreement.term': '12 months, renewed annually',
    'secondmentLetter.terms': 'a 12-month secondment with the same grade, salary and benefits',
    'deputationLetter.terms': 'a 12-month deputation with the same grade, salary and benefits',

    'transcript.registrar': 'Dr. Meera Joshi',
    'conflictDeclaration.interest': 'a minor shareholding in a print supplier',
    'giftDeclaration.description': 'a gold necklace and a silver tableware set',
    'giftDeclaration.value': '₹15,000',

    'maintenanceNotice.contact': 'the facilities desk at +91 79 4000 2090',
    'itMaintenance.contact': 'the IT support desk at it-support@northwind.design',
    'securityAdvisory.contact': 'the IT security desk at security@northwind.design',
    'relocationSupport.contact': 'Ananya Rao, People team, +91 79 4000 2091',

    'exitInterview.reason': 'a relocation to Bengaluru',
    'goodsRejection.reason': 'a colour mismatch against the approved proof',
    'vendorDeactivation.reason': 'repeated delivery delays',
    'officeClosure.reason': 'the annual maintenance shutdown',

    'serviceReport.action': 'replaced the faulty control board and recalibrated the machine',
    'actionItems.action': 'send the revised concept boards to the client',
    'incidentReport.action': 'rolled back the release and restored the previous certificate',
    'conflictDeclaration.action': 'declared the interest and withdrew from the vendor selection',
    'accidentReport.action': 'administered first aid and arranged a medical review',

    'nonCompete.scope': 'providing design services to Acme Retail Pvt. Ltd. or its group companies',
    'powerOfAttorney.scope': 'signing lease documents and appearing before the registration office',
    'empanelment.scope': 'design and digital services for the 2026-27 financial year',
    'workOrder.scope': 'packaging artwork for the festive range',
    'contractorAgreement.scope': 'monthly retainer for social media design',
    'serviceAgreement.scope': 'brand and campaign design support',
    'consultancyContract.scope': 'brand strategy and design direction',

    'legalNotice.recipient': 'Meridian Supply Co.',
    'oneWayNda.receivingParty': 'Lumen Foods Pvt. Ltd.',
    'giftDeed.relationship': 'daughter',
    'personalPoa.relationship': 'sister',
    'conflictDeclaration.relationship': 'a sibling who is a supplier',
    'purchaseRequisition.justification': 'the current workstation is five years old and cannot run the new design software',
    'serviceReport.issue': 'the printer jams on double-sided jobs',
    'installationCertificate.serial': 'RIC-IMC3000-8842',
    'referenceCheckRequest.contactPerson': 'Ananya Rao, People team',
    'rateContract.items': 'printed brand collateral',
    'transferCertificateSchool.fromYear': '2025',
    'transferCertificateSchool.toYear': '2026',
    'requestLetter.supportingDocs': 'the application reference and a copy of the existing registration',
    'milestoneSignoff.notes': 'All acceptance criteria were met; no open items.',
    'resourceRequest.role': 'Senior Product Designer',
  };

  /* a placeholder is a hint, but a concrete one makes the best sample value */
  const usablePlaceholder = (ph) => !!ph && !/^e\.g\./i.test(ph) &&
    !/^candidate name$/i.test(ph) && !/@company\.com$/i.test(ph) && !/^registrar$/i.test(ph);

  const field = (spec, docId) => {
    if (!Array.isArray(spec)) return spec;
    const [k, label, type = 'text', def, ph, options] = spec;
    const out = { k, label, type: FIELD_TYPES.has(type) ? type : 'text' };
    if (def !== undefined && def !== null && def !== '') {
      out.def = def;
    } else if (out.type !== 'date') {
      const scoped = docId ? DOC_DEFAULTS[docId + '.' + k] : undefined;
      const sample = scoped !== undefined ? scoped
        : usablePlaceholder(ph) ? ph
        : SAMPLE_DEFAULTS[k];
      if (sample !== undefined) out.def = sample;
      else if (def !== undefined) out.def = def;
    } else if (def !== undefined) {
      out.def = def;
    }
    if (ph) out.ph = ph;
    if (options) out.options = options;
    return out;
  };

  const registered = [];
  const warnings = [];

  const QD = {
    register(list) {
      list.forEach((item) => {
        if (!item || !item.id) return;
        if (DOC_TYPES[item.id]) {
          warnings.push(`duplicate id "${item.id}" skipped`);
          return;
        }
        DOC_TYPES[item.id] = {
          label: item.label,
          group: item.group,
          layout: item.layout || 'letter',
          icon: item.icon || 'doc',
          prefix: item.prefix || String(item.id).slice(0, 3).toUpperCase(),
          desc: item.desc || '',
          subject: item.subject || item.label,
          fields: (item.fields || []).map((f) => field(f, item.id)),
          fieldsTable: !!item.fieldsTable,
          body: item.body || '',
        };
        TYPE_ICONS[item.id] = item.icon || 'doc';
        registered.push(item.id);
      });
    },

    finalize() {
      if (QD._done) return;
      QD._done = true;

      const isFlowLayout = (id) => DOC_TYPES[id] && (DOC_TYPES[id].layout === 'letter' || DOC_TYPES[id].layout === 'memo');

      // Exclude flow-based templates (letter/memo) from the Docs Generator template catalogue;
      // AI chat composes those dynamically using the modular flow composition engine.
      for (let i = TYPE_ORDER.length - 1; i >= 0; i--) {
        if (isFlowLayout(TYPE_ORDER[i])) TYPE_ORDER.splice(i, 1);
      }
      registered.forEach((id) => {
        if (!isFlowLayout(id) && !TYPE_ORDER.includes(id)) TYPE_ORDER.push(id);
      });

      const activeGroups = CATALOGUE_GROUPS.filter((g) => TYPE_ORDER.some((id) => DOC_TYPES[id] && DOC_TYPES[id].group === g.id));
      const at = GROUPS.findIndex((g) => g.id === 'tools');
      GROUPS.splice(at < 0 ? GROUPS.length : at, 0, ...activeGroups);

      // Remove empty non-tool template groups (e.g. 'letters') cleanly
      for (let i = GROUPS.length - 1; i >= 0; i--) {
        const g = GROUPS[i];
        if (g.id !== 'tools' && !TYPE_ORDER.some((id) => DOC_TYPES[id] && DOC_TYPES[id].group === g.id)) {
          GROUPS.splice(i, 1);
        }
      }

      /* keep reference prefixes stable and distinct */
      const used = new Set();
      TYPE_ORDER.forEach((id) => {
        const def = DOC_TYPES[id];
        if (!def) return;
        const base = String(def.prefix || 'DOC');
        let candidate = base;
        let n = 2;
        while (used.has(candidate)) candidate = base.slice(0, 2) + n++;
        used.add(candidate);
        def.prefix = candidate;
      });

      window.TICKER_TYPES = TICKER.filter((t) => TYPE_ORDER.includes(t));

      TYPE_ORDER.forEach((id) => {
        const t = DOC_TYPES[id];
        const fieldKeys = new Set((t.fields || []).map((f) => f.k));
        /* fields may intentionally override a roster token; that is supported */
        const tokens = String(t.body || '').match(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g) || [];
        tokens.forEach((raw) => {
          const key = raw.replace(/[{}\s]/g, '');
          if (!BASE_TOKENS.has(key) && !fieldKeys.has(key)) warnings.push(`${id}: unknown token "${key}"`);
        });
      });
      if (warnings.length) console.warn('QDCatalog warnings\n' + warnings.join('\n'));
    },
  };

  window.QDCatalog = QD;
})();
