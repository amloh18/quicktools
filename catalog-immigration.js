/* ============================================================
   QuickDoc tools — catalogue: immigration & travel
   Student, work, visitor, family, business and passport support
   letters. All of them use the memo layout so the fields print
   as a reference block above the body.
   ============================================================ */
'use strict';

(function () {
  const D = 'immigration';
  const F = (k, label, type = 'text', def = '') => [k, label, type, def];
  const DATE = (k, label) => [k, label, 'date'];
  const APPLICANT = (def = '{{name}}') => F('applicant', 'Applicant', 'text', def);
  const DESTINATION = (def = 'Singapore') => F('destination', 'Destination country', 'text', def);
  /* destinations supported by the immigration sets; the region list itself
     lives in the regions table on the VPS */
  const MAJOR_TARGETS = [
    'US', 'GB', 'CA', 'AU', 'NZ', 'IE', 'DE', 'NL', 'FR', 'EU',
    'SG', 'AE', 'JP', 'CH', 'ES', 'IT', 'PT', 'SE', 'SA', 'QA',
    'MY', 'TH', 'CN', 'PL', 'AT', 'BE', 'ZA', 'KR', 'BR', 'MX',
  ];

  QDCatalog.register([

    /* ============================================================
       Student visa
       ============================================================ */
    {
      id: 'studentVisaCover', label: 'Student Visa Covering Letter', group: D,
      layout: 'memo', icon: 'mail', prefix: 'SVC',
      desc: 'Introduce a student applicant, the course, intake and sponsor to the visa officer.',
      subject: 'Student Visa Covering Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('institution', 'Institution', 'text', 'Northfield University'),
        F('program', 'Programme', 'text', 'MSc Design Informatics'),
        DATE('intakeDate', 'Intake date'), F('courseDuration', 'Course duration', 'text', '18 months'),
        F('sponsor', 'Sponsor', 'text', '{{company}}'),
        F('fundingSource', 'Funding source', 'text', 'education loan and family savings'),
      ],
      body: `To the Visa Officer,

This letter supports the student visa application of {{applicant}} for study at {{institution}} in {{destination}}.

The applicant has been admitted to the {{program}} programme for the intake beginning {{intakeDate}}. The course runs for {{courseDuration}}. Tuition and living costs will be met through {{fundingSource}}, supported by {{sponsor}} as set out in the attached financial documents.

The applicant intends to return to India at the end of the programme and to use the qualification in their current field. We respectfully request that the application be considered for the period of study.`,
    },
    {
      id: 'statementOfPurpose', label: 'Statement of Purpose', group: D,
      layout: 'memo', icon: 'doc', prefix: 'SOP',
      desc: 'A structured statement covering motivation, course fit and plans after study.',
      subject: 'Statement of Purpose', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('institution', 'Institution', 'text', 'Northfield University'),
        F('program', 'Programme', 'text', 'MSc Design Informatics'),
        F('motivation', 'Why this course', 'text', 'the programme joins service design with applied data practice'),
        F('careerGoal', 'Career goal', 'text', 'lead a public-service design practice in India'),
        F('returnIntent', 'Return plan', 'text', 'return to Ahmedabad and work with civic technology teams'),
      ],
      body: `My name is {{applicant}} and I am applying for the {{program}} at {{institution}} in {{destination}}.

I chose this programme because {{motivation}}. My academic and professional work has prepared me for its mix of studio practice, research methods and technical coursework, and I have attached transcripts, references and a portfolio for review.

After completing the programme I intend to {{returnIntent}}. The qualification supports my goal to {{careerGoal}}. The attached financial documents show that the costs of study and living have been planned for the full duration of the course.`,
    },
    {
      id: 'admissionConfirmation', label: 'Admission Confirmation Support', group: D,
      layout: 'memo', icon: 'award', prefix: 'ADS',
      desc: 'Confirm an offer, programme and intake for a student visa file.',
      subject: 'Admission Confirmation Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('institution', 'Institution', 'text', 'Northfield University'),
        F('program', 'Programme', 'text', 'MSc Design Informatics'),
        F('admissionRef', 'Admission reference', 'text', 'NFU/2026/PG/1042'),
        DATE('intakeDate', 'Intake date'), F('tuitionFee', 'Tuition fee', 'text', '£24,500 for the full programme'),
      ],
      body: `To Whom It May Concern,

This letter confirms that {{applicant}} has been offered a place on the {{program}} at {{institution}} in {{destination}}, for the intake beginning {{intakeDate}}.

The offer reference is {{admissionRef}}. Tuition for the full programme is {{tuitionFee}}. The offer is conditional only on the conditions stated in the admission letter, which is attached for the visa file.

The institution will confirm enrolment after registration. Please contact the admissions office if any further verification is required.`,
    },
    {
      id: 'financialSponsorship', label: 'Financial Sponsorship Letter', group: D,
      layout: 'memo', icon: 'rupee', prefix: 'FSP',
      desc: 'A sponsor confirms the funds, relationship and costs they will cover.',
      subject: 'Financial Sponsorship Letter', fieldsTable: true,
      fields: [
        APPLICANT(), F('sponsorName', 'Sponsor', 'text', 'Rakesh Patel'),
        F('relationship', 'Relationship to applicant', 'text', 'father'),
        DESTINATION('United Kingdom'),
        F('sponsorshipAmount', 'Amount committed', 'text', '₹42,00,000'),
        F('sponsorBank', 'Bank', 'text', 'HDFC Bank'),
        F('coverage', 'Costs covered', 'text', 'tuition, accommodation, travel and living expenses'),
      ],
      body: `To the Visa Officer,

I, {{sponsorName}}, confirm that I am the {{relationship}} of {{applicant}} and that I will sponsor their studies in {{destination}}.

I have committed {{sponsorshipAmount}} towards {{coverage}} for the duration of the programme. The funds are held with {{sponsorBank}} and are supported by the statements, income records and ownership documents attached to this application.

I undertake that the funds are genuinely available and are not borrowed for the purpose of the application. I understand that this commitment is made in support of the student visa application of {{applicant}}.`,
    },
    {
      id: 'educationLoanSupport', label: 'Education Loan Support Letter', group: D,
      layout: 'memo', icon: 'rupee', prefix: 'ELS',
      desc: 'Confirm a sanctioned education loan and the disbursement schedule.',
      subject: 'Education Loan Support Letter', fieldsTable: true,
      fields: [
        APPLICANT(), F('lender', 'Lender', 'text', 'State Bank of India'),
        F('institution', 'Institution', 'text', 'Northfield University'),
        DESTINATION('United Kingdom'),
        F('program', 'Programme', 'text', 'MSc Design Informatics'),
        F('loanAmount', 'Sanctioned amount', 'text', '₹45,00,000'),
        F('sanctionRef', 'Sanction reference', 'text', 'SBI/EDU/2026/88421'),
      ],
      body: `To Whom It May Concern,

This letter confirms that {{lender}} has sanctioned an education loan of {{loanAmount}} in favour of {{applicant}} for the {{program}} at {{institution}} in {{destination}}.

The sanction reference is {{sanctionRef}}. Disbursement will be made directly to the institution against the fee schedule, with living expenses released to the student account in accordance with the loan agreement.

The loan is repayable after the moratorium period stated in the sanction letter. A copy of the sanction and the repayment schedule are attached for the visa file.`,
    },
    {
      id: 'accommodationProof', label: 'Accommodation Proof Letter', group: D,
      layout: 'memo', icon: 'home', prefix: 'ACP',
      desc: 'Show where a student or traveller will stay, with dates and rent.',
      subject: 'Accommodation Proof Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('institution', 'Institution / host', 'text', 'Northfield University'),
        F('accommodationAddress', 'Accommodation address', 'text', 'Flat 4, 18 Wellington Road, Manchester M14 6AX'),
        DATE('stayFrom', 'Stay from'), DATE('stayTo', 'Stay to'),
        F('monthlyRent', 'Monthly rent', 'text', '£720'),
      ],
      body: `To Whom It May Concern,

This letter confirms that accommodation has been arranged for {{applicant}} at {{accommodationAddress}}, in connection with their study or stay at {{institution}} in {{destination}}.

The tenancy runs from {{stayFrom}} to {{stayTo}} at a monthly rent of {{monthlyRent}}. The booking confirmation, tenancy agreement and payment receipt are attached.

The accommodation is within reach of the institution and meets the requirements stated in the visa guidance. Please contact the accommodation office if verification is needed.`,
    },
    {
      id: 'tuitionFeeDeclaration', label: 'Tuition Fee Payment Declaration', group: D,
      layout: 'memo', icon: 'rupee', prefix: 'TFD',
      desc: 'Record tuition paid, the receipt and the remaining balance.',
      subject: 'Tuition Fee Payment Declaration', fieldsTable: true,
      fields: [
        APPLICANT(), F('institution', 'Institution', 'text', 'Northfield University'),
        F('program', 'Programme', 'text', 'MSc Design Informatics'),
        F('amountPaid', 'Amount paid', 'text', '£12,250'),
        DATE('paymentDate', 'Payment date'),
        F('receiptRef', 'Receipt / transaction reference', 'text', 'NFU-FEE-2026-10418'),
        F('balanceDue', 'Balance due', 'text', '£12,250 payable at registration'),
      ],
      body: `To Whom It May Concern,

This declaration confirms that {{applicant}} has paid {{amountPaid}} towards the {{program}} at {{institution}} on {{paymentDate}}.

The payment reference is {{receiptRef}}. The remaining balance of {{balanceDue}} is scheduled in accordance with the institution's fee policy. The receipt and bank confirmation are attached.

The institution confirms that the payment has been applied to the applicant's student account.`,
    },
    {
      id: 'gapYearExplanation', label: 'Study Gap Explanation', group: D,
      layout: 'memo', icon: 'sessions', prefix: 'SGE',
      desc: 'Explain a break between qualifications or before a new course.',
      subject: 'Explanation of Study Gap', fieldsTable: true,
      fields: [
        APPLICANT(), DATE('gapFrom', 'Gap from'), DATE('gapTo', 'Gap to'),
        F('explanation', 'Reason for the gap', 'text', 'full-time employment and preparation for postgraduate study'),
        F('activity', 'Activity during the gap', 'text', 'worked as a designer while completing online courses in research methods'),
        F('evidence', 'Evidence attached', 'text', 'employment letters, payslips and course certificates'),
      ],
      body: `To Whom It May Concern,

I, {{applicant}}, wish to explain the period from {{gapFrom}} to {{gapTo}} in my academic record.

The gap arose because {{explanation}}. During this period I {{activity}}. The experience strengthened my practical understanding and clarified the direction of my further study.

Supporting evidence is attached: {{evidence}}. I confirm that this explanation is accurate and complete.`,
    },
    {
      id: 'guardianConsentStudy', label: 'Guardian Consent for Study', group: D,
      layout: 'memo', icon: 'people', prefix: 'GCS',
      desc: 'A parent or guardian consents to a minor studying abroad.',
      subject: 'Guardian Consent for Study Abroad', fieldsTable: true,
      fields: [
        F('minorName', 'Student', 'text', 'Aarav Patel'),
        F('guardianName', 'Parent / guardian', 'text', 'Rakesh Patel'),
        F('relationship', 'Relationship', 'text', 'father'),
        DESTINATION('United Kingdom'),
        F('institution', 'Institution', 'text', 'Northfield University'),
        F('program', 'Programme', 'text', 'Foundation in Design'),
        F('consentScope', 'Consent covers', 'text', 'travel, enrolment, accommodation and routine medical care'),
      ],
      body: `To Whom It May Concern,

I, {{guardianName}}, am the {{relationship}} and legal guardian of {{minorName}}. I consent to my child studying at {{institution}} in {{destination}} on the {{program}} programme.

This consent covers {{consentScope}} for the duration of the programme. I confirm that the arrangements for accommodation, guardianship and travel have been made and that the attached documents are true.

I may be contacted at the details on file for any matter concerning the welfare of {{minorName}}.`,
    },
    {
      id: 'studentVisaChecklist', label: 'Student Visa Document Checklist', group: D,
      layout: 'memo', icon: 'check', prefix: 'SVK',
      desc: 'List the documents in a student visa file and confirm they are enclosed.',
      subject: 'Student Visa Document Checklist', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('institution', 'Institution', 'text', 'Northfield University'),
        DATE('intakeDate', 'Intake date'),
        F('checklistItems', 'Documents enclosed', 'text', 'passport, admission letter, tuition receipt, financial evidence, accommodation proof, insurance and academic transcripts'),
        F('missingItems', 'Still outstanding', 'text', 'none'),
      ],
      body: `To the Visa Officer,

This checklist accompanies the student visa application of {{applicant}} for study at {{institution}} in {{destination}}, intake {{intakeDate}}.

The following documents are enclosed: {{checklistItems}}. Items still outstanding: {{missingItems}}.

Each document is numbered and corresponds to the covering schedule. Please contact the applicant or the institution if any item needs clarification.`,
    },

    /* ============================================================
       Work visa and permits
       ============================================================ */
    {
      id: 'jobOfferOverseas', label: 'Overseas Job Offer Letter', group: D,
      layout: 'memo', icon: 'brand', prefix: 'OJO',
      desc: 'Offer an overseas role with salary, start date and reporting line.',
      subject: 'Overseas Offer of Employment', fieldsTable: true,
      fields: [
        APPLICANT(), F('employer', 'Employer', 'text', 'Northwind Design Singapore Pte. Ltd.'),
        DESTINATION('Singapore'), F('jobRole', 'Role', 'text', 'Senior Product Designer'),
        DATE('startDate', 'Start date'), F('salary', 'Annual salary', 'text', 'SGD 96,000'),
        F('duration', 'Contract duration', 'text', '24 months, renewable'),
        F('reportsTo', 'Reporting to', 'text', 'Director of Design'),
      ],
      body: `Dear {{applicant}},

We are pleased to offer you the position of {{jobRole}} with {{employer}} in {{destination}}, commencing {{startDate}}.

The role reports to {{reportsTo}} and carries an annual salary of {{salary}}. The appointment is for {{duration}} and is subject to the employment pass and any other work authorisation required by local law.

Your duties, benefits and notice terms are set out in the attached employment terms. Please sign and return the acceptance copy so that the work authorisation application can proceed.`,
    },
    {
      id: 'employmentVerificationVisa', label: 'Employment Verification for Visa', group: D,
      layout: 'memo', icon: 'check', prefix: 'EVV',
      desc: 'Verify an employee’s role, tenure and standing for a visa file.',
      subject: 'Employment Verification Letter', fieldsTable: true,
      fields: [
        APPLICANT(), F('employer', 'Employer', 'text', '{{company}}'),
        F('jobRole', 'Role', 'text', 'Senior Designer'),
        F('employmentSince', 'Employed since', 'date'),
        DESTINATION('Singapore'),
        F('purpose', 'Purpose', 'text', 'support of a work visa application'),
        F('verificationContact', 'Verification contact', 'text', 'people@northwind.design'),
      ],
      body: `To Whom It May Concern,

This letter verifies that {{applicant}} has been employed by {{employer}} as {{jobRole}} since {{employmentSince}}.

The employee is in good standing and remains employed at the date of this letter. This verification is issued for {{purpose}} in relation to {{destination}}.

Please direct any verification request to {{verificationContact}}. We will confirm the details of employment directly with the authorised authority.`,
    },
    {
      id: 'workPermitSupport', label: 'Work Permit Support Letter', group: D,
      layout: 'memo', icon: 'brand', prefix: 'WPS',
      desc: 'Support a work permit with role, employer, dates and compliance.',
      subject: 'Work Permit Support Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Singapore'),
        F('jobRole', 'Role', 'text', 'Senior Product Designer'),
        F('employer', 'Employer', 'text', 'Northwind Design Singapore Pte. Ltd.'),
        F('permitType', 'Permit type', 'text', 'Employment Pass'),
        DATE('startDate', 'Start date'), F('duration', 'Duration', 'text', '24 months'),
        F('compliance', 'Compliance commitment', 'text', 'salary thresholds, local labour law and tax registration'),
      ],
      body: `To the Work Pass Division,

{{employer}} supports the work permit application of {{applicant}} for the role of {{jobRole}} in {{destination}}.

The appointment begins on {{startDate}} for {{duration}} under the {{permitType}} route. The employer commits to {{compliance}} and will maintain the records required by the authorities.

The employment terms, salary evidence and company documents are attached. We request that the permit be considered for the stated role and period.`,
    },
    {
      id: 'labourMarketClearance', label: 'Labour Market Clearance Letter', group: D,
      layout: 'memo', icon: 'people', prefix: 'LMC',
      desc: 'Explain the recruitment search and why an overseas hire is needed.',
      subject: 'Labour Market Clearance Letter', fieldsTable: true,
      fields: [
        F('employer', 'Employer', 'text', 'Northwind Design Singapore Pte. Ltd.'),
        DESTINATION('Singapore'), F('jobRole', 'Role', 'text', 'Senior Product Designer'),
        APPLICANT(), F('recruitmentSummary', 'Recruitment summary', 'text', 'the role was advertised for six weeks through two local channels'),
        F('localSearch', 'Local candidates considered', 'text', 'eleven applications were reviewed and four were interviewed'),
        F('reason', 'Reason for overseas hire', 'text', 'the role requires specialised design-systems experience not available in the local shortlist'),
      ],
      body: `To the Relevant Authority,

This letter supports the labour market clearance requirement for the {{jobRole}} position at {{employer}} in {{destination}}.

Recruitment summary: {{recruitmentSummary}}. Local candidates considered: {{localSearch}}. The reason for the overseas hire is that {{reason}}.

The employer has retained the advertisement records, shortlisting notes and interview assessments, which are available on request. The nominated candidate is {{applicant}}.`,
    },
    {
      id: 'qualificationEquivalence', label: 'Qualification Equivalence Statement', group: D,
      layout: 'memo', icon: 'award', prefix: 'QES',
      desc: 'Describe a qualification and its equivalence for a visa assessment.',
      subject: 'Qualification Equivalence Statement', fieldsTable: true,
      fields: [
        APPLICANT(), F('qualification', 'Qualification', 'text', 'Bachelor of Design'),
        F('institution', 'Awarding institution', 'text', 'Gujarat Technical University'),
        F('awardedYear', 'Year awarded', 'text', '2022'),
        DESTINATION('Singapore'),
        F('equivalenceBasis', 'Equivalence basis', 'text', 'a four-year full-time degree at level 6 of the national framework'),
        F('authority', 'Assessing authority', 'text', 'the designated equivalency service'),
      ],
      body: `To Whom It May Concern,

This statement describes the qualification held by {{applicant}} for the purpose of the visa assessment for {{destination}}.

The applicant holds a {{qualification}} from {{institution}}, awarded in {{awardedYear}}. The qualification is equivalent to {{equivalenceBasis}}, as assessed by {{authority}}.

Transcripts, the award certificate and the assessment report are attached. Please contact the awarding institution if further verification is required.`,
    },
    {
      id: 'professionalExperienceStatement', label: 'Professional Experience Statement', group: D,
      layout: 'memo', icon: 'star', prefix: 'PES',
      desc: 'Summarise relevant roles, dates and responsibilities for a skilled visa.',
      subject: 'Professional Experience Statement', fieldsTable: true,
      fields: [
        APPLICANT(), F('jobRole', 'Current role', 'text', 'Senior Product Designer'),
        F('employer', 'Employer', 'text', '{{company}}'),
        DATE('experienceFrom', 'From'), DATE('experienceTo', 'To'),
        F('responsibilities', 'Responsibilities', 'text', 'leading design systems, mentoring two designers and running client research'),
        F('skills', 'Skills demonstrated', 'text', 'service design, research synthesis and design-system architecture'),
      ],
      body: `To Whom It May Concern,

This statement sets out the professional experience of {{applicant}} for the period {{experienceFrom}} to {{experienceTo}}.

The applicant worked as {{jobRole}} at {{employer}}. Responsibilities included {{responsibilities}}. The role demonstrated skills in {{skills}}.

The experience is supported by the employment letters, performance records and sample work attached. The information is provided to assist the skills assessment for the visa application.`,
    },
    {
      id: 'policeClearanceRequest', label: 'Police Clearance Request', group: D,
      layout: 'memo', icon: 'check', prefix: 'PCR',
      desc: 'Request a police clearance certificate with address history and purpose.',
      subject: 'Request for Police Clearance Certificate', fieldsTable: true,
      fields: [
        APPLICANT(), F('authority', 'Authority', 'text', 'the Passport Seva Kendra, Ahmedabad'),
        DESTINATION('Singapore'),
        F('purpose', 'Purpose', 'text', 'the work visa application'),
        F('addressSince', 'Resident at current address since', 'date'),
        F('requestRef', 'Application reference', 'text', 'PSK/AHD/2026/44821'),
      ],
      body: `To {{authority}},

I, {{applicant}}, request the issue of a police clearance certificate in connection with {{purpose}} for {{destination}}.

I have resided at my current address since {{addressSince}}. My application reference is {{requestRef}}. Identity proof, address proof and the required photographs are attached.

I confirm that the information provided is true and request that the certificate be issued to the address on record.`,
    },
    {
      id: 'medicalFitnessVisa', label: 'Medical Fitness Declaration', group: D,
      layout: 'memo', icon: 'award', prefix: 'MFV',
      desc: 'Record a medical examination and fitness for travel or work.',
      subject: 'Medical Fitness Declaration', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Singapore'), DATE('examinationDate', 'Examination date'),
        F('doctor', 'Examining doctor', 'text', 'Dr. Neha Shah'),
        F('fitnessStatus', 'Fitness status', 'text', 'fit for travel and employment'),
        F('remarks', 'Remarks', 'text', 'no communicable disease or condition that would restrict the stated purpose'),
        F('clinic', 'Clinic / hospital', 'text', 'CIMS Hospital, Ahmedabad'),
      ],
      body: `To Whom It May Concern,

This declaration records the medical examination of {{applicant}} on {{examinationDate}} at {{clinic}}, in connection with travel or employment in {{destination}}.

The examining doctor, {{doctor}}, records the fitness status as {{fitnessStatus}}. Remarks: {{remarks}}.

The examination followed the approved screening protocol. The full report and laboratory results are attached for the visa file.`,
    },
    {
      id: 'sponsorUndertakingWork', label: 'Employer Sponsorship Undertaking', group: D,
      layout: 'memo', icon: 'brand', prefix: 'ESU',
      desc: 'An employer undertakes sponsorship duties for a work visa.',
      subject: 'Employer Sponsorship Undertaking', fieldsTable: true,
      fields: [
        F('sponsor', 'Sponsor', 'text', 'Northwind Design Singapore Pte. Ltd.'),
        APPLICANT(), DESTINATION('Singapore'),
        F('jobRole', 'Role', 'text', 'Senior Product Designer'),
        DATE('startDate', 'Start date'),
        F('commitment', 'Commitments', 'text', 'salary payment, statutory contributions, accommodation support and return travel if required'),
      ],
      body: `To the Visa Authority,

{{sponsor}} undertakes to sponsor {{applicant}} for the role of {{jobRole}} in {{destination}}, with effect from {{startDate}}.

As sponsor we commit to {{commitment}}. We will keep the records required by the immigration rules and will notify the authority of any change in the employment or circumstances of the sponsored person.

This undertaking is given in support of the work visa application and remains in force for the duration of the sponsored employment.`,
    },

    /* ============================================================
       Visitor, family and host documents
       ============================================================ */
    {
      id: 'visitorCoverLetter', label: 'Visitor Visa Covering Letter', group: D,
      layout: 'memo', icon: 'mail', prefix: 'VVC',
      desc: 'Introduce a visitor, the dates, host and funding of a trip.',
      subject: 'Visitor Visa Covering Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        DATE('visitFrom', 'Visit from'), DATE('visitTo', 'Visit to'),
        F('purpose', 'Purpose of visit', 'text', 'tourism and visiting family'),
        F('host', 'Host', 'text', 'Rakesh Patel, 18 Wellington Road, Manchester'),
        F('funding', 'Funding', 'text', 'personal savings and host support'),
      ],
      body: `To the Visa Officer,

I, {{applicant}}, apply for a visitor visa for {{destination}} from {{visitFrom}} to {{visitTo}}.

The purpose of the visit is {{purpose}}. I will stay with {{host}}. The trip will be funded through {{funding}}, supported by the bank statements, itinerary and host documents attached.

I have strong ties to India through my employment and family, and I will return at the end of the visit. I respectfully request that the application be considered for the stated dates.`,
    },
    {
      id: 'familyInvitation', label: 'Family Invitation Letter', group: D,
      layout: 'memo', icon: 'people', prefix: 'FIV',
      desc: 'Invite a family member with relationship, dates and accommodation.',
      subject: 'Family Invitation Letter', fieldsTable: true,
      fields: [
        F('host', 'Host', 'text', 'Rakesh Patel'),
        F('invitee', 'Invitee', 'text', 'Mira Patel'),
        F('relationship', 'Relationship', 'text', 'daughter'),
        DESTINATION('United Kingdom'),
        DATE('visitFrom', 'Visit from'), DATE('visitTo', 'Visit to'),
        F('accommodation', 'Accommodation', 'text', '18 Wellington Road, Manchester'),
      ],
      body: `To the Visa Officer,

I, {{host}}, invite {{invitee}} to visit me in {{destination}} from {{visitFrom}} to {{visitTo}}.

{{invitee}} is my {{relationship}}. During the visit they will stay at {{accommodation}}. I will provide accommodation and day-to-day support, and the attached documents confirm my residence and financial position.

The visit is temporary and {{invitee}} will return to India at the end of the period. Please consider the application for the dates stated.`,
    },
    {
      id: 'spouseRelationshipDeclaration', label: 'Spouse Relationship Declaration', group: D,
      layout: 'memo', icon: 'people', prefix: 'SRD',
      desc: 'Declare a marriage or partnership with dates and supporting evidence.',
      subject: 'Declaration of Spousal Relationship', fieldsTable: true,
      fields: [
        APPLICANT(), F('spouse', 'Spouse / partner', 'text', 'Jon Bell'),
        DATE('marriageDate', 'Date of marriage'), F('marriagePlace', 'Place of marriage', 'text', 'Ahmedabad, Gujarat'),
        DESTINATION('United Kingdom'),
        F('evidence', 'Evidence attached', 'text', 'marriage certificate, joint tenancy, photographs and correspondence'),
        F('livingTogether', 'Living together since', 'date'),
      ],
      body: `To Whom It May Concern,

I, {{applicant}}, declare that I am married to {{spouse}}. We married on {{marriageDate}} at {{marriagePlace}} and have lived together since {{livingTogether}}.

This declaration supports the visa application for {{destination}}. The following evidence is attached: {{evidence}}.

I confirm that the relationship is genuine and subsisting, and that the information provided is true.`,
    },
    {
      id: 'dependentVisaSupport', label: 'Dependent Visa Support Letter', group: D,
      layout: 'memo', icon: 'people', prefix: 'DVS',
      desc: 'Support a spouse or child joining a primary visa holder.',
      subject: 'Dependent Visa Support Letter', fieldsTable: true,
      fields: [
        APPLICANT(), F('dependent', 'Dependent', 'text', 'Aarav Patel'),
        F('relationship', 'Relationship', 'text', 'son'),
        DESTINATION('Singapore'),
        F('sponsor', 'Primary visa holder', 'text', '{{name}}'),
        F('supportDetails', 'Support provided', 'text', 'accommodation, school fees, medical cover and living costs'),
        F('validUntil', 'Primary visa valid until', 'date'),
      ],
      body: `To the Visa Authority,

This letter supports the dependent visa application of {{dependent}}, the {{relationship}} of {{applicant}}, for {{destination}}.

The primary visa holder is {{sponsor}}, whose pass is valid until {{validUntil}}. The family will be supported through {{supportDetails}}.

The relationship documents, the primary holder's pass and the financial evidence are attached. We request that the dependent be granted a pass for the same period as the primary holder.`,
    },
    {
      id: 'hostGuarantee', label: 'Host Guarantee Letter', group: D,
      layout: 'memo', icon: 'home', prefix: 'HGL',
      desc: 'A host guarantees accommodation and support for a guest.',
      subject: 'Host Guarantee Letter', fieldsTable: true,
      fields: [
        F('host', 'Host', 'text', 'Rakesh Patel'),
        F('guest', 'Guest', 'text', 'Mira Patel'),
        F('relationship', 'Relationship', 'text', 'family friend'),
        DESTINATION('United Kingdom'),
        DATE('stayFrom', 'Stay from'), DATE('stayTo', 'Stay to'),
        F('guarantee', 'Guarantee', 'text', 'accommodation, meals and local transport during the stay'),
      ],
      body: `To the Visa Officer,

I, {{host}}, guarantee that {{guest}} will stay with me at my residence in {{destination}} from {{stayFrom}} to {{stayTo}}.

I will provide {{guarantee}}. My proof of residence, identity and financial position are attached. I accept responsibility for notifying the authorities if the guest does not arrive or leaves earlier than planned.

This guarantee covers the stated period only and does not create any employment or financial obligation beyond the support described.`,
    },
    {
      id: 'proofOfFunds', label: 'Proof of Funds Declaration', group: D,
      layout: 'memo', icon: 'rupee', prefix: 'POF',
      desc: 'Declare available funds, their source and the account history.',
      subject: 'Declaration of Proof of Funds', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('fundsAvailable', 'Funds available', 'text', '₹28,50,000'),
        F('sourceOfFunds', 'Source', 'text', 'salary savings and the sale of a residential plot'),
        F('fundsBank', 'Bank', 'text', 'HDFC Bank'),
        DATE('accountSince', 'Account held since'),
        F('supportingDocs', 'Documents attached', 'text', 'bank statements for six months, salary slips and the sale deed'),
      ],
      body: `To Whom It May Concern,

I, {{applicant}}, declare that I have funds of {{fundsAvailable}} available for my application to {{destination}}.

The funds come from {{sourceOfFunds}} and are held with {{fundsBank}}, where the account has been maintained since {{accountSince}}. Supporting documents attached: {{supportingDocs}}.

I confirm that the funds are genuinely available, are not borrowed for the application and may be verified with the bank.`,
    },
    {
      id: 'travelItineraryLetter', label: 'Travel Itinerary Letter', group: D,
      layout: 'memo', icon: 'arrowRight', prefix: 'TIL',
      desc: 'Set out a travel plan with dates, route and bookings.',
      subject: 'Travel Itinerary', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        DATE('departureDate', 'Departure'), DATE('returnDate', 'Return'),
        F('itinerarySummary', 'Itinerary summary', 'text', 'Ahmedabad to Manchester, with a two-day stop in Dubai on the return leg'),
        F('bookingRef', 'Booking reference', 'text', 'AI-2026-448219'),
        F('purpose', 'Purpose', 'text', 'tourism and visiting family'),
      ],
      body: `To the Visa Officer,

This itinerary sets out the planned travel of {{applicant}} to {{destination}}, departing {{departureDate}} and returning {{returnDate}}.

Itinerary: {{itinerarySummary}}. The booking reference is {{bookingRef}}. The purpose of the trip is {{purpose}}.

Flight reservations, accommodation bookings and the return ticket are attached. The itinerary may change only for reasons outside the traveller's control, and any change will be notified.`,
    },
    {
      id: 'hotelBookingConfirmation', label: 'Hotel Booking Confirmation', group: D,
      layout: 'memo', icon: 'home', prefix: 'HBC',
      desc: 'Confirm a hotel stay for a visa or travel file.',
      subject: 'Hotel Booking Confirmation', fieldsTable: true,
      fields: [
        F('guest', 'Guest', 'text', 'Mira Patel'),
        F('hotel', 'Hotel', 'text', 'The Midland Hotel'),
        DESTINATION('United Kingdom'),
        DATE('checkIn', 'Check-in'), DATE('checkOut', 'Check-out'),
        F('confirmationNo', 'Confirmation number', 'text', 'MID-2026-10418'),
        F('roomType', 'Room', 'text', 'deluxe double, bed and breakfast'),
      ],
      body: `To Whom It May Concern,

This confirms the reservation of {{guest}} at {{hotel}} in {{destination}}.

Check-in: {{checkIn}}. Check-out: {{checkOut}}. Room: {{roomType}}. Confirmation number: {{confirmationNo}}.

The booking is guaranteed to the card on file and is cancellable under the rate conditions. Please contact the hotel if verification is required.`,
    },
    {
      id: 'travelInsuranceDeclaration', label: 'Travel Insurance Declaration', group: D,
      layout: 'memo', icon: 'check', prefix: 'TID',
      desc: 'Declare travel medical cover for the dates of a trip.',
      subject: 'Travel Insurance Declaration', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('insurer', 'Insurer', 'text', 'Northwind Secure Insurance'),
        F('policyNo', 'Policy number', 'text', 'TI/2026/448219'),
        F('coverAmount', 'Cover amount', 'text', '£100,000'),
        DATE('coverFrom', 'Cover from'), DATE('coverTo', 'Cover to'),
      ],
      body: `To Whom It May Concern,

I, {{applicant}}, declare that I hold travel insurance with {{insurer}} for my visit to {{destination}}.

The policy number is {{policyNo}}, with cover of {{coverAmount}} for medical treatment, repatriation and emergency assistance. The policy is valid from {{coverFrom}} to {{coverTo}}.

A copy of the policy schedule is attached. The cover includes the full period of the visa requested.`,
    },
    {
      id: 'emergencyContactLetter', label: 'Emergency Contact Letter', group: D,
      layout: 'memo', icon: 'phone', prefix: 'ECL',
      desc: 'Give an emergency contact for a traveller or student abroad.',
      subject: 'Emergency Contact Details', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('contactName', 'Emergency contact', 'text', 'Rakesh Patel'),
        F('contactRelationship', 'Relationship', 'text', 'father'),
        F('contactPhone', 'Phone', 'text', '+91 98250 44117'),
        F('contactAddress', 'Address', 'text', '12, Palm Grove, Satellite, Ahmedabad - 380015'),
        F('alternateContact', 'Alternate contact', 'text', 'Devika Iyer, +91 79 4000 2090'),
      ],
      body: `To Whom It May Concern,

This letter gives the emergency contact details for {{applicant}} during their stay in {{destination}}.

Primary contact: {{contactName}}, {{contactRelationship}}, telephone {{contactPhone}}, address {{contactAddress}}.
Alternate contact: {{alternateContact}}.

The contacts may be reached at any time if an emergency arises. {{applicant}} has consented to these details being shared with the institution, insurer and local authorities as needed.`,
    },

    /* ============================================================
       Business travel
       ============================================================ */
    {
      id: 'conferenceInvitation', label: 'Conference Invitation Letter', group: D,
      layout: 'memo', icon: 'mail', prefix: 'CFI',
      desc: 'Invite a delegate to a conference with dates, venue and purpose.',
      subject: 'Conference Invitation', fieldsTable: true,
      fields: [
        F('conference', 'Conference', 'text', 'Design Futures 2026'),
        F('organizer', 'Organiser', 'text', 'Northwind Design Co.'),
        F('invitee', 'Invitee', 'text', 'Mira Patel'),
        DESTINATION('Singapore'), DATE('eventFrom', 'Event from'), DATE('eventTo', 'Event to'),
        F('venue', 'Venue', 'text', 'Marina Bay Convention Centre'),
        F('role', 'Role at the event', 'text', 'keynote speaker and panel member'),
      ],
      body: `Dear {{invitee}},

On behalf of {{organizer}}, we are delighted to invite you to {{conference}} in {{destination}} from {{eventFrom}} to {{eventTo}}.

The event takes place at {{venue}}. You are invited in the capacity of {{role}}. The programme, travel guidance and accommodation options are attached.

We would be grateful for your confirmation so that the delegate pass and local arrangements can be completed.`,
    },
    {
      id: 'companyCoverBusinessVisa', label: 'Company Cover for Business Visa', group: D,
      layout: 'memo', icon: 'brand', prefix: 'CBV',
      desc: 'Cover a business visa with traveller, purpose, host and funding.',
      subject: 'Company Cover Letter for Business Visa', fieldsTable: true,
      fields: [
        F('traveller', 'Traveller', 'text', '{{name}}'),
        DESTINATION('Singapore'),
        F('purpose', 'Purpose', 'text', 'client workshops and a regional office review'),
        DATE('travelFrom', 'Travel from'), DATE('travelTo', 'Travel to'),
        F('hostCompany', 'Host company', 'text', 'Northwind Design Singapore Pte. Ltd.'),
        F('funding', 'Funding', 'text', 'the company business travel budget'),
      ],
      body: `To the Visa Officer,

{{company}} confirms that {{traveller}} is travelling to {{destination}} on company business from {{travelFrom}} to {{travelTo}}.

The purpose is {{purpose}}. The host is {{hostCompany}}. Travel, accommodation and living costs will be met through {{funding}}.

{{traveller}} remains employed by {{company}} throughout the trip and will resume duties on return. Please extend any assistance required for immigration or official verification.`,
    },
    {
      id: 'businessHotelConfirmation', label: 'Business Hotel Confirmation', group: D,
      layout: 'memo', icon: 'home', prefix: 'BHC',
      desc: 'Confirm business travel accommodation and the corporate booking.',
      subject: 'Business Hotel Confirmation', fieldsTable: true,
      fields: [
        F('guest', 'Guest', 'text', '{{name}}'),
        F('hotel', 'Hotel', 'text', 'The Fullerton Hotel'),
        DESTINATION('Singapore'), DATE('checkIn', 'Check-in'), DATE('checkOut', 'Check-out'),
        F('confirmationNo', 'Confirmation number', 'text', 'FUL-2026-8821'),
        F('purpose', 'Business purpose', 'text', 'client workshops and a regional office review'),
      ],
      body: `To Whom It May Concern,

This confirms the corporate reservation of {{guest}} at {{hotel}} in {{destination}}.

Check-in: {{checkIn}}. Check-out: {{checkOut}}. Confirmation number: {{confirmationNo}}. The stay is for {{purpose}}.

The booking is held against the company account and the invoice will be settled directly. Please contact the hotel's corporate desk for verification.`,
    },
    {
      id: 'expenseUndertakingBusiness', label: 'Business Expense Undertaking', group: D,
      layout: 'memo', icon: 'rupee', prefix: 'BEU',
      desc: 'Undertake to meet the costs of an employee’s business trip.',
      subject: 'Business Travel Expense Undertaking', fieldsTable: true,
      fields: [
        F('traveller', 'Traveller', 'text', '{{name}}'),
        DESTINATION('Singapore'), DATE('travelFrom', 'Travel from'), DATE('travelTo', 'Travel to'),
        F('estimatedCost', 'Estimated cost', 'text', '₹3,40,000'),
        F('fundingSource', 'Funding source', 'text', 'the company travel and entertainment budget'),
        F('costHeads', 'Cost heads', 'text', 'airfare, accommodation, local transport, meals and visa fees'),
      ],
      body: `To the Visa Officer,

{{company}} undertakes to meet the costs of {{traveller}} for the business trip to {{destination}} from {{travelFrom}} to {{travelTo}}.

The estimated cost is {{estimatedCost}}, covering {{costHeads}}. The expense will be funded from {{fundingSource}} and settled in accordance with the company travel policy.

The traveller remains an employee of {{company}} during the trip. This undertaking is given to support the visa application.`,
    },
    {
      id: 'tradeFairInvitation', label: 'Trade Fair Invitation', group: D,
      layout: 'memo', icon: 'mail', prefix: 'TFI',
      desc: 'Invite a business visitor to a trade fair with stand and dates.',
      subject: 'Trade Fair Invitation', fieldsTable: true,
      fields: [
        F('fairName', 'Trade fair', 'text', 'Design Expo 2026'),
        F('organizer', 'Organiser', 'text', 'Singapore Design Council'),
        F('invitee', 'Invitee', 'text', '{{name}}'),
        DESTINATION('Singapore'), DATE('eventFrom', 'Event from'), DATE('eventTo', 'Event to'),
        F('booth', 'Stand / booth', 'text', 'Hall 3, Stand 214'),
      ],
      body: `Dear {{invitee}},

On behalf of {{organizer}}, we invite you to attend {{fairName}} in {{destination}} from {{eventFrom}} to {{eventTo}}.

Your stand is {{booth}}. The event brings together manufacturers, studios and buyers from across the region. The exhibitor guide, floor plan and travel information are attached.

Please confirm your participation so that the exhibitor pass and local arrangements can be completed.`,
    },
    {
      id: 'branchOfficeSupport', label: 'Branch Office Establishment Support', group: D,
      layout: 'memo', icon: 'brand', prefix: 'BOS',
      desc: 'Support a branch or representative office application abroad.',
      subject: 'Branch Office Establishment Support', fieldsTable: true,
      fields: [
        DESTINATION('Singapore'),
        F('officeAddress', 'Proposed office address', 'text', '8 Marina View, Singapore 018960'),
        F('manager', 'Manager', 'text', '{{name}}'),
        DATE('startDate', 'Commencement date'),
        F('purpose', 'Purpose', 'text', 'regional design and client services'),
        F('investment', 'Planned investment', 'text', 'SGD 250,000'),
      ],
      body: `To the Relevant Authority,

{{company}} is establishing a branch office in {{destination}} at {{officeAddress}}, commencing {{startDate}}.

The office will carry out {{purpose}} under the management of {{manager}}. The planned investment is {{investment}}. The parent company's incorporation documents, audited accounts and board resolution are attached.

We request that the establishment of the branch and the employment pass for the manager be considered together.`,
    },

    /* ============================================================
       Passport and civil documents
       ============================================================ */
    {
      id: 'passportApplicationCover', label: 'Passport Application Cover', group: D,
      layout: 'memo', icon: 'doc', prefix: 'PAC',
      desc: 'Cover a passport application with identity and address proof.',
      subject: 'Passport Application Cover Letter', fieldsTable: true,
      fields: [
        APPLICANT(), F('passportType', 'Passport type', 'text', 'ordinary, 36 pages'),
        F('addressProof', 'Address proof', 'text', 'electricity bill and rental agreement'),
        F('birthProof', 'Date and place of birth proof', 'text', 'birth certificate and school leaving certificate'),
        F('purpose', 'Purpose', 'text', 'first passport for forthcoming travel'),
        DATE('appointmentDate', 'Appointment date'),
      ],
      body: `To the Passport Officer,

I, {{applicant}}, apply for an {{passportType}} passport for the purpose of {{purpose}}.

My appointment is on {{appointmentDate}}. As address proof I enclose {{addressProof}}, and as proof of date and place of birth I enclose {{birthProof}}. The remaining identity and civil documents are listed in the application schedule.

I confirm that the information in the application is true and request that the passport be processed in the normal course.`,
    },
    {
      id: 'passportNameChange', label: 'Passport Name Change Affidavit', group: D,
      layout: 'memo', icon: 'doc', prefix: 'PNC',
      desc: 'Declare a change of name for passport or visa records.',
      subject: 'Affidavit for Change of Name', fieldsTable: true,
      fields: [
        APPLICANT(), F('oldName', 'Former name', 'text', 'Mira Desai'),
        F('newName', 'Present name', 'text', 'Mira Patel'),
        F('reason', 'Reason for change', 'text', 'marriage'),
        DATE('changeDate', 'Date of change'),
        F('documentsAttached', 'Documents attached', 'text', 'marriage certificate, gazette notification and identity proof'),
      ],
      body: `I, {{newName}}, formerly known as {{oldName}}, declare that my name changed on {{changeDate}} on account of {{reason}}.

I now use the name {{newName}} consistently in all records. The documents attached are {{documentsAttached}}.

I make this affidavit for the purpose of updating my passport and visa records and confirm that the information is true to the best of my knowledge.`,
    },
    {
      id: 'birthCertificateRequest', label: 'Birth Certificate Request', group: D,
      layout: 'memo', icon: 'award', prefix: 'BCR',
      desc: 'Request a birth certificate with birth and parent details.',
      subject: 'Request for Birth Certificate', fieldsTable: true,
      fields: [
        APPLICANT(), F('childName', 'Child', 'text', 'Aarav Patel'),
        DATE('birthDate', 'Date of birth'), F('birthPlace', 'Place of birth', 'text', 'Ahmedabad, Gujarat'),
        F('hospital', 'Hospital', 'text', 'CIMS Hospital, Ahmedabad'),
        F('parentNames', 'Parents', 'text', 'Mira Patel and Jon Bell'),
        F('purpose', 'Purpose', 'text', 'school admission and passport application'),
      ],
      body: `To the Registrar of Births and Deaths,

I, {{applicant}}, request a birth certificate for {{childName}}, born on {{birthDate}} at {{birthPlace}}.

The birth took place at {{hospital}}. Parents: {{parentNames}}. The hospital record, identity proof and address proof are attached.

The certificate is required for {{purpose}}. Please issue the certificate in the prescribed form to the address on record.`,
    },
    {
      id: 'marriageCertificateRequest', label: 'Marriage Certificate Request', group: D,
      layout: 'memo', icon: 'award', prefix: 'MCR',
      desc: 'Request a marriage certificate with registration details.',
      subject: 'Request for Marriage Certificate', fieldsTable: true,
      fields: [
        APPLICANT(), F('spouse', 'Spouse', 'text', 'Jon Bell'),
        DATE('marriageDate', 'Date of marriage'), F('marriagePlace', 'Place of marriage', 'text', 'Ahmedabad, Gujarat'),
        F('registrarOffice', 'Registrar office', 'text', 'Ahmedabad Municipal Corporation, Zone 4'),
        F('purpose', 'Purpose', 'text', 'spouse visa and name change'),
        F('registrationNo', 'Registration number', 'text', 'AMD/MAR/2024/4482'),
      ],
      body: `To the Registrar of Marriages,

I, {{applicant}}, request a certified copy of my marriage certificate.

I married {{spouse}} on {{marriageDate}} at {{marriagePlace}}. The marriage is registered under number {{registrationNo}} at {{registrarOffice}}.

The certificate is required for {{purpose}}. Identity proof, the registration receipt and the application form are attached.`,
    },
    {
      id: 'characterCertificateRequest', label: 'Character Certificate Request', group: D,
      layout: 'memo', icon: 'check', prefix: 'CCR',
      desc: 'Request a character certificate with the period covered and referee.',
      subject: 'Request for Character Certificate', fieldsTable: true,
      fields: [
        APPLICANT(), F('authority', 'Authority', 'text', 'the Superintendent of Police, Ahmedabad'),
        F('purpose', 'Purpose', 'text', 'a visa application and overseas employment'),
        DATE('periodFrom', 'Period from'), DATE('periodTo', 'Period to'),
        F('referee', 'Referee', 'text', 'Avery Chen, Studio lead, +91 79 4000 2090'),
      ],
      body: `To {{authority}},

I, {{applicant}}, request a character certificate for the period {{periodFrom}} to {{periodTo}}.

The certificate is required for {{purpose}}. I have resided in this jurisdiction for the period stated and have no criminal proceedings pending.

My referee is {{referee}}, who can confirm my conduct and standing. Identity and address proof are attached.`,
    },
    {
      id: 'travelHistoryDeclaration', label: 'Travel History Declaration', group: D,
      layout: 'memo', icon: 'arrowRight', prefix: 'THD',
      desc: 'Declare previous travel, visas and compliance for a visa file.',
      subject: 'Travel History Declaration', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('historySummary', 'Previous travel', 'text', 'visits to Singapore (2023), the United Arab Emirates (2024) and Thailand (2025)'),
        F('lastVisit', 'Most recent visa / visit', 'text', 'Thailand, tourist visa, returned within the permitted stay'),
        F('purpose', 'Purpose of current trip', 'text', 'tourism and visiting family'),
        F('visaRef', 'Previous visa references', 'text', 'SG/2023/44821 and TH/2025/10418'),
      ],
      body: `To the Visa Officer,

I, {{applicant}}, declare my travel history in support of my application to {{destination}}.

Previous travel: {{historySummary}}. Most recent visa or visit: {{lastVisit}}. Previous visa references: {{visaRef}}.

I have complied with the conditions of every visa granted to me and have not overstayed or worked without permission. The purpose of the current trip is {{purpose}}. Passport pages and previous visas are attached.`,
    },
    {
      id: 'consentMinorTravel', label: 'Consent for Minor Travel', group: D,
      layout: 'memo', icon: 'people', prefix: 'CMT',
      desc: 'Consent to a minor travelling with an accompanying adult.',
      subject: 'Consent for Minor Travel', fieldsTable: true,
      fields: [
        F('minorName', 'Minor', 'text', 'Aarav Patel'),
        F('guardianName', 'Parent / guardian', 'text', 'Mira Patel'),
        F('relationship', 'Relationship', 'text', 'mother'),
        DESTINATION('United Kingdom'),
        DATE('travelFrom', 'Travel from'), DATE('travelTo', 'Travel to'),
        F('accompanyingAdult', 'Accompanying adult', 'text', 'Rakesh Patel, passport Z4821963'),
      ],
      body: `To Whom It May Concern,

I, {{guardianName}}, am the {{relationship}} and legal guardian of {{minorName}}. I consent to my child travelling to {{destination}} from {{travelFrom}} to {{travelTo}}.

The child will travel with {{accompanyingAdult}}. This consent covers the period stated and the return journey to India.

The child's birth certificate, my identity proof and the accompanying adult's passport are attached. I may be contacted at the details on file for any matter concerning this travel.`,
    },
    {
      id: 'lostPassportReport', label: 'Lost Passport Report', group: D,
      layout: 'memo', icon: 'doc', prefix: 'LPR',
      desc: 'Report a lost passport with the place, date and circumstances.',
      subject: 'Report of Lost Passport', fieldsTable: true,
      fields: [
        APPLICANT(), F('passportNumber', 'Passport number', 'text', 'Z4821963'),
        DATE('lossDate', 'Date of loss'), F('lossPlace', 'Place of loss', 'text', 'Madrid, Spain'),
        F('description', 'Circumstances', 'text', 'the passport was lost from a bag during a train journey'),
        F('policeStation', 'Police station', 'text', 'Comisaría de Chamartín, Madrid'),
        F('policeRef', 'Police report reference', 'text', 'MAD/2026/10418'),
      ],
      body: `To the Passport Authority,

I, {{applicant}}, report the loss of my passport number {{passportNumber}} on {{lossDate}} at {{lossPlace}}.

Circumstances: {{description}}. A report was made at {{policeStation}} under reference {{policeRef}}.

I request the issue of a replacement passport or emergency travel document. Copies of the police report, identity proof and the previous passport record are attached.`,
    },
    {
      id: 'prCoverLetter', label: 'Permanent Residency Cover Letter', group: D,
      layout: 'memo', icon: 'award', prefix: 'PRC',
      desc: 'Open a permanent residency file with residence, work and family facts.',
      subject: 'Permanent Residency Cover Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Canada'),
        F('program', 'Programme / stream', 'text', 'skilled worker stream'),
        F('yearsResident', 'Years in the destination', 'text', 'four years on temporary permits'),
        F('contribution', 'Contribution', 'text', 'design leadership on public-service digital projects'),
        F('familyMembers', 'Family included', 'text', 'spouse and one dependent child'),
        F('settlementPlan', 'Settlement plan', 'text', 'continue in the same occupation and settle in the city where the family already lives'),
      ],
      body: `To the Immigration Officer,

I, {{applicant}}, apply for permanent residency in {{destination}} under the {{program}}.

I have lived in {{destination}} for {{yearsResident}}. My work has focused on {{contribution}}. The application includes {{familyMembers}}.

Our settlement plan is to {{settlementPlan}}. The supporting documents cover identity, employment, qualifications, language ability and funds. I confirm that the information in the application is complete and true.`,
    },
    {
      id: 'relocationPlanLetter', label: 'Relocation Plan Letter', group: D,
      layout: 'memo', icon: 'home', prefix: 'RPL',
      desc: 'Set out housing, timing and family arrangements for a move.',
      subject: 'Relocation Plan', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Singapore'), DATE('moveDate', 'Move date'),
        F('housingPlan', 'Housing plan', 'text', 'a two-bedroom flat near the office, tenancy starting a week before the move'),
        F('familyMembers', 'Moving with', 'text'),
        F('support', 'Support arranged', 'text', 'temporary accommodation, shipping and school admission support'),
        F('contact', 'Relocation contact', 'text', 'Ananya Rao, People team, +91 79 4000 2091'),
      ],
      body: `To Whom It May Concern,

This letter sets out the relocation plan for {{applicant}} to {{destination}} on {{moveDate}}.

Housing: {{housingPlan}}. Moving with: {{familyMembers}}. Support arranged: {{support}}.

The practical arrangements are coordinated by {{contact}}. The plan is shared with the visa file so that the authorities can see where the applicant and family will live and how the move is supported.`,
    },
    {
      id: 'householdGoodsTransfer', label: 'Household Goods Transfer', group: D,
      layout: 'memo', icon: 'home', prefix: 'HGT',
      desc: 'List household goods moving abroad with carrier and value.',
      subject: 'Household Goods Transfer Letter', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Singapore'), DATE('moveDate', 'Move date'),
        F('goodsSummary', 'Goods', 'text', 'household furniture, kitchenware, clothing, books and two bicycles'),
        F('carrier', 'Carrier', 'text', 'Meridian Movers Pvt. Ltd.'),
        F('value', 'Declared value', 'text', '₹6,40,000'),
        F('customsRef', 'Customs reference', 'text', 'EXP/2026/44821'),
      ],
      body: `To the Customs Authority,

I, {{applicant}}, am relocating to {{destination}} on {{moveDate}} and will transfer the following household goods: {{goodsSummary}}.

The goods are being shipped by {{carrier}} and have a declared value of {{value}}. The customs reference is {{customsRef}}.

The items are for personal and household use and are not intended for sale. The packing list and carrier documents are attached for verification.`,
    },
    {
      id: 'customsDeclaration', label: 'Customs Declaration Letter', group: D,
      layout: 'memo', icon: 'check', prefix: 'CDL',
      desc: 'Declare goods carried across a border and their purpose.',
      subject: 'Customs Declaration', fieldsTable: true,
      fields: [
        F('traveller', 'Traveller', 'text', '{{name}}'),
        DESTINATION('Singapore'),
        F('items', 'Items declared', 'text', 'one laptop, one camera, personal jewellery and gifts worth SGD 400'),
        F('value', 'Declared value', 'text', 'SGD 2,100'),
        F('purpose', 'Purpose', 'text', 'personal use and family gifts'),
        DATE('returnDate', 'Return date'),
      ],
      body: `To the Customs Officer,

I, {{traveller}}, declare the goods I am carrying into {{destination}}.

Items: {{items}}. Declared value: {{value}}. Purpose: {{purpose}}.

I will return to India on {{returnDate}} and the declared items remain my personal property. Receipts and ownership records are available if required. I confirm that this declaration is accurate and complete.`,
    },
    {
      id: 'visaExtensionRequest', label: 'Visa Extension Request', group: D,
      layout: 'memo', icon: 'sessions', prefix: 'VER',
      desc: 'Request more time on a visa with the reason and supporting facts.',
      subject: 'Request for Visa Extension', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Singapore'),
        F('currentVisa', 'Current visa / pass', 'text', 'Employment Pass'),
        DATE('expiryDate', 'Current expiry'), DATE('extensionTo', 'Extension requested to'),
        F('reason', 'Reason', 'text', 'a project handover that runs three months past the current expiry'),
        F('support', 'Support attached', 'text', 'employer letter, contract extension and updated salary records'),
      ],
      body: `To the Visa Authority,

I, {{applicant}}, request an extension of my {{currentVisa}} in {{destination}}, currently valid until {{expiryDate}}, to {{extensionTo}}.

The reason for the request is {{reason}}. Supporting documents attached: {{support}}.

I have complied with the conditions of my current visa and remain in the same employment. Please consider the extension for the period stated.`,
    },
    {
      id: 'changeOfStatusRequest', label: 'Change of Status Request', group: D,
      layout: 'memo', icon: 'swap', prefix: 'CSR',
      desc: 'Request a change from one visa status to another.',
      subject: 'Request for Change of Status', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('Singapore'),
        F('currentStatus', 'Current status', 'text', 'student pass'),
        F('requestedStatus', 'Requested status', 'text', 'employment pass'),
        DATE('effectiveDate', 'Requested effective date'),
        F('employer', 'Sponsoring employer', 'text', 'Northwind Design Singapore Pte. Ltd.'),
        F('reason', 'Reason', 'text', 'the applicant has completed the programme and accepted a full-time role'),
      ],
      body: `To the Visa Authority,

I, {{applicant}}, request a change of status in {{destination}} from {{currentStatus}} to {{requestedStatus}} with effect from {{effectiveDate}}.

The sponsoring employer is {{employer}}. The reason for the change is {{reason}}. The employer's letter, the qualification evidence and the new employment terms are attached.

I have not breached the conditions of my current status. Please consider the change so that the employment can begin on the stated date.`,
    },
    {
      id: 'returnUndertaking', label: 'Return Undertaking', group: D,
      layout: 'memo', icon: 'arrowRight', prefix: 'RUN',
      desc: 'Undertake to return by a stated date after a visit or assignment.',
      subject: 'Undertaking to Return', fieldsTable: true,
      fields: [
        APPLICANT(), DESTINATION('United Kingdom'),
        F('purpose', 'Purpose of visit', 'text', 'tourism and visiting family'),
        DATE('travelFrom', 'Travel from'), DATE('travelTo', 'Travel to'),
        F('returnDate', 'Return date'),
        F('ties', 'Ties to India', 'text', 'employment, a rented home and dependent family'),
      ],
      body: `To the Visa Officer,

I, {{applicant}}, undertake to return to India by {{returnDate}} after my visit to {{destination}} from {{travelFrom}} to {{travelTo}}.

The purpose of the visit is {{purpose}}. My ties to India are {{ties}}, and I have no intention of settling abroad on this visit.

I understand that overstaying would breach the conditions of the visa. The return ticket and the documents supporting my ties are attached.`,
    }
  ]);

  /* ============================================================
     Guided sets
     A set is an ordered checklist of template ids with a
     plain-language note. The guide screen reads this list.
     ============================================================ */
  window.QD_GUIDES = [
    {
      id: 'immigration', label: 'Immigration', icon: 'award',
      note: 'Visas, permits and the proof that goes with them.',
      journeys: [
        {
          id: 'student-visa', label: 'Student visa', template: 'studentVisaCover', targets: MAJOR_TARGETS,
          note: 'Study abroad — admission, money, accommodation and the visa letter.',
          docs: [
            ['studentVisaCover', 'Covering letter to the visa officer'],
            ['statementOfPurpose', 'Why this course, why now'],
            ['gapYearExplanation', 'Explain a break in study'],
            ['admissionConfirmation', 'Institution confirms the place'],
            ['tuitionFeeDeclaration', 'Fees paid and balance due'],
            ['financialSponsorship', 'Who is paying and how much'],
            ['educationLoanSupport', 'Sanctioned education loan'],
            ['proofOfFunds', 'Bank funds and their source'],
            ['accommodationProof', 'Where the student will stay'],
            ['guardianConsentStudy', 'Consent when the student is a minor'],
            ['studentVisaChecklist', 'Everything enclosed, in order'],
          ],
        },
        {
          id: 'work-visa', label: 'Work visa or permit', template: 'workVisaSupport', targets: MAJOR_TARGETS,
          note: 'An overseas role, the employer undertaking and the proof around it.',
          docs: [
            ['workVisaSupport', 'Core work visa support letter'],
            ['jobOfferOverseas', 'Offer, salary and reporting line'],
            ['sponsorUndertakingWork', 'Employer takes on sponsorship duties'],
            ['employmentVerificationVisa', 'Current employment verified'],
            ['professionalExperienceStatement', 'Skills and experience summary'],
            ['qualificationEquivalence', 'How the degree maps to the destination'],
            ['policeClearanceRequest', 'Police clearance request'],
            ['medicalFitnessVisa', 'Medical fitness declaration'],
            ['proofOfFunds', 'Funds available for the move'],
            ['workPermitSupport', 'Permit application support'],
            ['labourMarketClearance', 'Labour market clearance'],
            ['secondmentLetter', 'Temporary posting to the host'],
            ['deputationLetter', 'Deputation to a client site'],
            ['internationalAssignment', 'Long-term assignment terms'],
          ],
        },
        {
          id: 'business-visa', label: 'Business visa', template: 'companyCoverBusinessVisa', targets: MAJOR_TARGETS,
          note: 'A short business trip with a host, a hotel and a funding letter.',
          docs: [
            ['companyCoverBusinessVisa', 'Company covers the traveller'],
            ['visaCoverLetter', 'Letter addressed to the visa officer'],
            ['businessTravelLetter', 'Internal travel authorisation'],
            ['nocTravel', 'Employer no-objection certificate'],
            ['businessHotelConfirmation', 'Corporate hotel booking'],
            ['expenseUndertakingBusiness', 'Company meets the costs'],
            ['tradeFairInvitation', 'Invitation or stand confirmation'],
            ['conferenceInvitation', 'Conference or summit invitation'],
            ['branchOfficeSupport', 'Set up a branch or representative office'],
            ['travelItineraryLetter', 'Route, dates and bookings'],
          ],
        },
        {
          id: 'family-visa', label: 'Family or dependent visa', template: 'dependentVisaSupport', targets: MAJOR_TARGETS,
          note: 'A spouse, child or parent joining the primary visa holder.',
          docs: [
            ['dependentVisaSupport', 'Dependent joins the primary holder'],
            ['spouseRelationshipDeclaration', 'Relationship is genuine'],
            ['familyInvitation', 'Host invites the family member'],
            ['visaInvitation', 'Formal invitation from the host'],
            ['hostGuarantee', 'Accommodation and support guaranteed'],
            ['proofOfFunds', 'Money available for the family'],
            ['travelInsuranceDeclaration', 'Medical cover for the stay'],
          ],
        },
        {
          id: 'pr', label: 'Permanent residency', template: 'prCoverLetter', targets: MAJOR_TARGETS,
          note: 'The long application: residence, work, family and the cover letter.',
          docs: [
            ['prCoverLetter', 'Main permanent residency cover letter'],
            ['employmentVerificationVisa', 'Employment confirmed'],
            ['professionalExperienceStatement', 'Experience in the skilled occupation'],
            ['qualificationEquivalence', 'Qualification equivalence'],
            ['policeClearanceRequest', 'Police clearances'],
            ['medicalFitnessVisa', 'Medical fitness'],
            ['proofOfFunds', 'Funds and settlement capacity'],
            ['travelHistoryDeclaration', 'Previous travel and compliance'],
          ],
        },
        {
          id: 'extensions', label: 'Extensions & changes', template: 'visaExtensionRequest', targets: MAJOR_TARGETS,
          note: 'Stay longer, change status or document a return home.',
          docs: [
            ['visaExtensionRequest', 'Ask to extend the current visa'],
            ['changeOfStatusRequest', 'Switch to another visa category'],
            ['returnUndertaking', 'Promise to return at the end of the stay'],
            ['immigrationSupport', 'Employer supports the application'],
            ['travelHistoryDeclaration', 'Previous travel and compliance'],
          ],
        },
        {
          id: 'digital-nomad', label: 'Digital nomad & remote work', template: 'workVisaSupport', targets: MAJOR_TARGETS,
          note: 'Remote work, digital nomad residency, recurring income and remote employment proof.',
          docs: [
            ['workVisaSupport', 'Remote work declaration to immigration'],
            ['employmentVerificationVisa', 'Remote employment confirmation letter'],
            ['proofOfFunds', 'Proof of recurring income & banking statements'],
            ['travelInsuranceDeclaration', 'Comprehensive international health coverage'],
            ['accommodationProof', 'Proof of accommodation in host country'],
          ],
        },
        {
          id: 'tourist-visa', label: 'Tourist & visitor visa', template: 'visitorCoverLetter', targets: MAJOR_TARGETS,
          note: 'Holiday, tourism, family visits and general short-stay visitor entry.',
          docs: [
            ['visitorCoverLetter', 'Covering letter to the visa officer'],
            ['travelItineraryLetter', 'Day-by-day travel itinerary & bookings'],
            ['proofOfFunds', 'Bank statements and source of travel funds'],
            ['nocTravel', 'Employer leave approval & no-objection certificate'],
            ['returnUndertaking', 'Ties to home country & commitment to return'],
          ],
        },
        {
          id: 'passport', label: 'Passport & civil papers', template: 'passportApplicationCover',
          note: 'Passport, name changes, birth and marriage records across official registries.',
          docs: [
            ['passportApplicationCover', 'Passport application covering letter'],
            ['passportNameChange', 'Affidavit for a name change'],
            ['birthCertificateRequest', 'Birth certificate request'],
            ['marriageCertificateRequest', 'Marriage certificate request'],
            ['characterCertificateRequest', 'Character certificate request'],
            ['lostPassportReport', 'Report a lost passport'],
          ],
        },
      ],
    },
    {
      id: 'travel', label: 'Travel', icon: 'arrowRight',
      note: 'Trips for work, family or the first week abroad.',
      journeys: [
        {
          id: 'leisure', label: 'Leisure trip', template: 'visitorCoverLetter',
          note: 'A holiday visa file with itinerary, insurance and funds.',
          docs: [
            ['visitorCoverLetter', 'Covering letter for the visitor visa'],
            ['travelItineraryLetter', 'Route, dates and bookings'],
            ['hotelBookingConfirmation', 'Where you are staying'],
            ['travelInsuranceDeclaration', 'Medical cover for the trip'],
            ['proofOfFunds', 'Money available for the trip'],
            ['travelHistoryDeclaration', 'Where you have travelled before'],
            ['emergencyContactLetter', 'Who to call if something happens'],
          ],
        },
        {
          id: 'family-visit', label: 'Visiting family', template: 'familyInvitation',
          note: 'An invitation, host guarantee and the supporting evidence.',
          docs: [
            ['familyInvitation', 'Your family invites you'],
            ['hostGuarantee', 'Your host guarantees the stay'],
            ['visitorCoverLetter', 'Your own covering letter'],
            ['travelItineraryLetter', 'Flight and return plans'],
            ['travelInsuranceDeclaration', 'Medical cover'],
            ['emergencyContactLetter', 'Emergency contacts'],
          ],
        },
        {
          id: 'first-week', label: 'First week abroad', template: 'relocationPlanLetter',
          note: 'Arrival, housing, insurance and the papers for a new posting.',
          docs: [
            ['relocationPlanLetter', 'Where you will live and when'],
            ['accommodationProof', 'Housing confirmed'],
            ['travelInsuranceDeclaration', 'Cover from the day you land'],
            ['emergencyContactLetter', 'Contacts while settling in'],
            ['medicalFitnessVisa', 'Medical record for the move'],
            ['proofOfFunds', 'Money for the first month'],
          ],
        },
        {
          id: 'minor-travel', label: 'A minor travelling alone', template: 'consentMinorTravel',
          note: 'Consent, guardianship and the adult who travels with them.',
          docs: [
            ['consentMinorTravel', 'Parent or guardian consent'],
            ['travelItineraryLetter', 'The route and the return'],
            ['emergencyContactLetter', 'Who to reach on the way'],
            ['travelInsuranceDeclaration', 'Cover for the minor'],
          ],
        },
        {
          id: 'relocation', label: 'Relocation abroad', template: 'relocationSupport',
          note: 'Job relocation, household goods and the family that moves too.',
          docs: [
            ['relocationSupport', 'Employer relocation support'],
            ['relocationPlanLetter', 'Housing and timing'],
            ['householdGoodsTransfer', 'Household goods transfer'],
            ['customsDeclaration', 'What is being carried'],
            ['dependentVisaSupport', 'Family joining the move'],
            ['travelInsuranceDeclaration', 'Cover for the journey'],
          ],
        },
      ],
    },
    {
      id: 'tax', label: 'Tax', icon: 'rupee',
      note: 'Returns, deductions and filing papers for the country you work in.',
      journeys: [
        {
          id: 'in-itr', label: 'Income tax return (ITR)', template: 'taxFilingCover', countries: ['IN'],
          note: 'Salary, house property and deductions — the schedule an Indian ITR usually needs.',
          docs: [
            ['taxFilingCover', 'Covering letter for the return'],
            ['incomeTaxSummary', 'Income, deductions and tax computed'],
            ['taxPaymentDeclaration', 'Advance tax and self-assessment payments'],
            ['rentalIncomeStatement', 'Rent received and property expenses'],
            ['foreignIncomeDisclosure', 'Foreign income or assets, if any'],
            ['taxDocumentChecklist', 'Form 16, AIS and proofs enclosed'],
          ],
        },
        {
          id: 'in-tds', label: 'TDS & Form 16', template: 'taxStatement', countries: ['IN'],
          note: 'Reconcile tax deducted by the employer and claim the deductions behind it.',
          docs: [
            ['taxStatement', 'TDS summary for the year'],
            ['form16Summary', 'Form 16 Part A and Part B summary'],
            ['investmentDeclaration', 'Tax-saving investments declared'],
            ['taxPaymentDeclaration', 'Tax already paid and the balance'],
          ],
        },
        {
          id: 'in-gst', label: 'GST return', template: 'businessExpenseSummary', countries: ['IN'],
          note: 'Turnover, input credit and the working papers behind a GST return.',
          docs: [
            ['businessExpenseSummary', 'Turnover, expenses and net profit'],
            ['incomeTaxSummary', 'Income and tax computation'],
            ['taxFilingCover', 'Covering note to the tax officer'],
            ['taxDocumentChecklist', 'Invoices and returns enclosed'],
          ],
        },
        {
          id: 'us-federal', label: 'Federal income tax return', template: 'taxFilingCover', countries: ['US'],
          note: 'Wages, deductions, estimated payments and the schedules filed with the IRS.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, deductions and tax'],
            ['taxPaymentDeclaration', 'Estimated tax and withholding'],
            ['rentalIncomeStatement', 'Rental income schedule'],
            ['foreignIncomeDisclosure', 'Foreign accounts and income'],
            ['taxDocumentChecklist', 'W-2, 1099 and receipts enclosed'],
          ],
        },
        {
          id: 'us-freelance', label: 'Freelance & 1099 taxes', template: 'businessExpenseSummary', countries: ['US'],
          note: 'Self-employment income, business expenses and quarterly estimates.',
          docs: [
            ['businessExpenseSummary', 'Income and deductible expenses'],
            ['incomeTaxSummary', 'Net profit and tax computed'],
            ['taxPaymentDeclaration', 'Quarterly estimates paid'],
            ['taxAgentAuthorization', 'Authorise a preparer, if used'],
            ['taxDocumentChecklist', '1099s and expense receipts'],
          ],
        },
        {
          id: 'gb-self-assessment', label: 'Self Assessment', template: 'taxFilingCover', countries: ['GB'],
          note: 'Employment, self-employment and rental income for a UK Self Assessment.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, allowances and tax'],
            ['rentalIncomeStatement', 'Property income and expenses'],
            ['foreignIncomeDisclosure', 'Foreign income and assets'],
            ['taxPaymentDeclaration', 'Payments on account made'],
            ['taxDocumentChecklist', 'P60, P11D and receipts enclosed'],
          ],
        },
        {
          id: 'ca-t1', label: 'T1 income tax return', template: 'taxFilingCover', countries: ['CA'],
          note: 'Employment, deductions and credits for a Canadian T1 return.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, deductions and tax'],
            ['taxPaymentDeclaration', 'Instalments and withholding'],
            ['rentalIncomeStatement', 'Rental income and expenses'],
            ['foreignIncomeDisclosure', 'Foreign property and income'],
            ['taxDocumentChecklist', 'T4, T5 and receipts enclosed'],
          ],
        },
        {
          id: 'au-individual', label: 'Individual tax return', template: 'taxFilingCover', countries: ['AU'],
          note: 'Salary, deductions and offsets for an Australian individual return.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, deductions and tax'],
            ['rentalIncomeStatement', 'Rental property schedule'],
            ['foreignIncomeDisclosure', 'Foreign income and assets'],
            ['taxDocumentChecklist', 'Income statement and receipts enclosed'],
          ],
        },
        {
          id: 'ae-corporate', label: 'Corporate tax', template: 'businessExpenseSummary', countries: ['AE'],
          note: 'Taxable income, adjustments and the working papers for a UAE corporate return.',
          docs: [
            ['businessExpenseSummary', 'Revenue, expenses and profit'],
            ['incomeTaxSummary', 'Taxable income and tax due'],
            ['taxPaymentDeclaration', 'Advance payments and references'],
            ['taxAgentAuthorization', 'Authorise the tax agent'],
            ['taxDocumentChecklist', 'Financial statements and schedules'],
          ],
        },
        {
          id: 'sg-individual', label: 'Individual income tax', template: 'taxFilingCover', countries: ['SG'],
          note: 'Employment income, reliefs and the IRAS filing pack.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, reliefs and tax'],
            ['rentalIncomeStatement', 'Rental income and expenses'],
            ['foreignIncomeDisclosure', 'Foreign income, where taxable'],
            ['taxDocumentChecklist', 'IR8A and supporting receipts'],
          ],
        },
        {
          id: 'de-est', label: 'Income tax return (ESt)', template: 'taxFilingCover', countries: ['DE'],
          note: 'Employment, freelance income and deductions for a German Einkommensteuer return.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, allowances and tax'],
            ['businessExpenseSummary', 'Freelance or business income'],
            ['taxPaymentDeclaration', 'Prepayments and withholding'],
            ['taxDocumentChecklist', 'Wage statement and receipts enclosed'],
          ],
        },
        {
          id: 'nz-ir3', label: 'IR3 individual return', template: 'taxFilingCover', countries: ['NZ'],
          note: 'Income, expenses and credits for a New Zealand IR3 return.',
          docs: [
            ['taxFilingCover', 'Cover letter for the return'],
            ['incomeTaxSummary', 'Income, deductions and tax'],
            ['rentalIncomeStatement', 'Rental income and expenses'],
            ['foreignIncomeDisclosure', 'Foreign income and assets'],
            ['taxDocumentChecklist', 'Income summary and receipts enclosed'],
          ],
        },
      ],
    },
    {
      id: 'work', label: 'Work', icon: 'brand',
      note: 'Offers, contracts, onboarding and the letters that follow a career.',
      journeys: [
        {
          id: 'job-offer', label: 'Offer & contract', template: 'offerLetter',
          note: 'The offer, the contract, the NDA and the acceptance before day one.',
          docs: [
            ['offerLetter', 'Offer with role, salary and joining date'],
            ['employmentContract', 'Terms of employment'],
            ['employeeNda', 'Confidentiality undertaking'],
            ['offerAcceptance', 'Candidate accepts the offer'],
            ['interviewInvite', 'Interview invitation letter'],
            ['interviewScorecard', 'Structured interview feedback'],
            ['rejectionLetter', 'Polite rejection after interview'],
            ['offerWithdrawal', 'Withdraw an offer before joining'],
          ],
        },
        {
          id: 'onboarding', label: 'Joining & onboarding', template: 'joining',
          note: 'Joining letter, starter checklist, asset handover and the first week.',
          docs: [
            ['joining', 'Appointment letter with reporting and CTC'],
            ['joiningReport', 'Joining report for the first day'],
            ['appointmentOrder', 'Posting and appointment order'],
            ['onboardingChecklist', 'Documents and accounts to set up'],
            ['assetHandoverNew', 'Company kit handed over'],
            ['backgroundCheckConsent', 'Consent for verification'],
            ['referenceCheckRequest', 'Request a reference check'],
            ['remoteWorkAgreement', 'Remote or hybrid working terms'],
            ['relocationLetter', 'Relocation to the new office'],
            ['welcomeLetter', 'Welcome note for the first day'],
            ['idCardLetter', 'ID card issue letter'],
            ['internshipOffer', 'Internship offer with stipend'],
          ],
        },
        {
          id: 'workplace-letters', label: 'Employment letters', template: 'experience',
          note: 'Proof of employment, experience, salary and address for officials or banks.',
          docs: [
            ['experience', 'Experience and conduct certificate'],
            ['employmentCertificate', 'Current employment certificate'],
            ['serviceCertificate', 'Service certificate with tenure'],
            ['employmentVerification', 'Verification for a bank or landlord'],
            ['salaryCertificate', 'Monthly and annual salary certificate'],
            ['bonafide', 'Bonafide employee certificate'],
            ['addressConfirmation', 'Address confirmation letter'],
            ['noDues', 'No-dues clearance certificate'],
          ],
        },
      ],
    },
    {
      id: 'hr', label: 'HR', icon: 'people',
      note: 'Leave, performance, conduct and exit papers.',
      journeys: [
        {
          id: 'leave', label: 'Leave & absence', template: 'leaveApproval',
          note: 'Leave application, approval or rejection, and the leave records around it.',
          docs: [
            ['leaveApplication', 'Employee applies for leave'],
            ['leaveApproval', 'Leave sanctioned'],
            ['leaveRejection', 'Leave declined with reason'],
            ['wfhApproval', 'Work-from-home approval'],
            ['maternityApproval', 'Maternity leave approval'],
            ['paternityApproval', 'Paternity leave approval'],
            ['absenteeismNotice', 'Notice for repeated absence'],
            ['leaveEncashment', 'Encashment of unused leave'],
            ['leaveTravelConcession', 'LTC travel claim and declaration'],
            ['medicalCertificate', 'Medical certificate for sick leave'],
          ],
        },
        {
          id: 'performance', label: 'Performance & conduct', template: 'warningLetter',
          note: 'Goals, feedback, appreciation and the formal record when conduct slips.',
          docs: [
            ['probationConfirm', 'Confirmation after probation'],
            ['probationExtend', 'Probation extended with plan'],
            ['pipLetter', 'Performance improvement plan'],
            ['appreciationLetter', 'Appreciation for good work'],
            ['promotionLetter', 'Promotion and revised role'],
            ['salaryRevision', 'Annual salary revision letter'],
            ['bonusLetter', 'Performance bonus letter'],
            ['incentiveLetter', 'Incentive payout letter'],
            ['warningLetter', 'Formal warning for conduct'],
            ['showCause', 'Show-cause notice with reply date'],
            ['disciplinaryMemo', 'Disciplinary memo for the record'],
            ['suspensionLetter', 'Suspension pending inquiry'],
            ['grievanceAck', 'Acknowledgement of a grievance'],
            ['transferLetter', 'Transfer to another office'],
          ],
        },
        {
          id: 'exit', label: 'Resignation & exit', template: 'resignationAcceptance',
          note: 'Accept a resignation, waive notice, interview the leaver and settle dues.',
          docs: [
            ['resignationAcceptance', 'Resignation accepted with last day'],
            ['noticeWaiver', 'Notice period waived'],
            ['exitInterview', 'Exit interview record and feedback'],
            ['fullFinalSettlement', 'Full and final settlement statement'],
            ['noDues', 'No-dues clearance'],
            ['relieving', 'Relieving letter with handover'],
            ['experience', 'Experience certificate'],
            ['termination', 'Termination with effective date'],
          ],
        },
      ],
    },
  ];
})();
