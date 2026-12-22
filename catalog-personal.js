/* ============================================================
   QuickDoc tools — catalogue: academics, training, personal
   34 templates completing the 230-document library.
   ============================================================ */
'use strict';

window.QDCatalog.register([
  /* ============================================================
     Academics & training
     ============================================================ */
  {
    id: 'transcript', label: 'Academic Transcript', group: 'learning', layout: 'memo', icon: 'grid2', prefix: 'TRN',
    desc: 'A course-by-course academic record with grades, credits and a cumulative score.',
    subject: 'Academic Transcript',
    fieldsTable: true,
    fields: [
      ['programme', 'Programme', 'text', '', 'Bachelor of Design'],
      ['institutionName', 'Institution', 'text', '{{company}}'],
      ['academicYear', 'Academic year', 'text', '', '2022–2026'],
      ['rollNo', 'Registration number', 'text', ''],
      ['cgpa', 'CGPA / percentage', 'text', '', '8.6 / 10'],
      ['creditsEarned', 'Credits earned', 'number', 160],
      ['registrar', 'Registrar', 'text', '', 'REGISTRAR'],
      ['issuedOn', 'Issued on', 'date'],
    ],
    body: `This transcript records the academic performance of {{name}}, registration number {{rollNo}}, in the {{programme}} programme at {{institutionName}} for the academic year {{academicYear}}.

The candidate has completed the prescribed coursework and earned {{creditsEarned}} credits, with a cumulative grade point average of {{cgpa}}. The detailed course record, including grades and credit values, is maintained in the institution's official register.

This transcript is issued on {{issuedOn}} at the request of the candidate. It is valid for admission, employment verification and further study, and may be verified with the registrar using the reference number printed above.

Registrar: {{registrar}}.`,
  },

  {
    id: 'provisionalCertificate', label: 'Provisional Certificate', group: 'learning', layout: 'certificate', icon: 'award', prefix: 'PVC',
    desc: 'A provisional award certificate issued before the final degree is conferred.',
    subject: 'Provisional Certificate',
    fields: [
      ['programme', 'Programme', 'text', '', 'Bachelor of Design'],
      ['branch', 'Branch / specialisation', 'text', '', 'Communication Design'],
      ['academicYear', 'Academic year', 'text', '', '2022–2026'],
      ['rollNo', 'Registration number', 'text', ''],
      ['purpose', 'Purpose', 'text', 'for higher studies and employment'],
    ],
    body: `This is to certify that {{name}}, registration number {{rollNo}}, has successfully completed the requirements of the {{programme}} programme in {{branch}} at {{company}} for the academic year {{academicYear}}.

The candidate has passed all prescribed examinations and fulfilled the attendance and project requirements. The final degree certificate will be issued after the formal convocation.

This provisional certificate is issued at the candidate's request {{purpose}}. It may be treated as proof of completion pending the award of the degree and does not by itself confer any title.`,
  },

  {
    id: 'migrationCertificate', label: 'Migration Certificate', group: 'learning', layout: 'certificate', icon: 'swap', prefix: 'MGC',
    desc: 'Confirm completion and release for admission to another institution.',
    subject: 'Migration Certificate',
    fields: [
      ['programme', 'Programme completed', 'text', ''],
      ['fromInstitution', 'From institution', 'text', '{{company}}'],
      ['toInstitution', 'For admission to', 'text', ''],
      ['academicYear', 'Academic year', 'text', ''],
      ['rollNo', 'Registration number', 'text', ''],
      ['reason', 'Reason', 'text', 'higher studies'],
    ],
    body: `This is to certify that {{name}}, registration number {{rollNo}}, was enrolled in the {{programme}} programme at {{fromInstitution}} during the academic year {{academicYear}}.

The candidate has completed all requirements and cleared all dues to the institution. No disciplinary proceedings are pending as per the records available. The candidate is accordingly permitted to migrate to {{toInstitution}} for the reason stated: {{reason}}.

This certificate is issued on request and should be submitted to the receiving institution along with the original marksheets and transfer certificate. It does not replace the degree or transcript.`,
  },

  {
    id: 'characterCertificate', label: 'Character Certificate', group: 'learning', layout: 'certificate', icon: 'check', prefix: 'CHC',
    desc: 'Vouch for conduct and character during a period of study.',
    subject: 'Character Certificate',
    fields: [
      ['programme', 'Programme', 'text', ''],
      ['academicYear', 'Academic year', 'text', ''],
      ['conduct', 'Conduct', 'text', 'good and free from any disciplinary action'],
      ['purpose', 'Purpose', 'text', 'for admission and employment'],
    ],
    body: `This is to certify that {{name}} was a student of the {{programme}} programme at {{company}} during the academic year {{academicYear}}.

During this period, the candidate's conduct was found to be {{conduct}}. They were respectful of institutional rules, participated in academic and co-curricular activities, and maintained a satisfactory attendance record.

This character certificate is issued at the student's request {{purpose}}. It reflects the institution's records up to the date of issue and is not a substitute for any police verification.`,
  },

  {
    id: 'courseCompletion', label: 'Course Completion Certificate', group: 'learning', layout: 'certificate', icon: 'award', prefix: 'CRC',
    desc: 'Award a certificate for a completed course with grade and duration.',
    subject: 'Certificate of Course Completion',
    fields: [
      ['courseName', 'Course name', 'text', '', 'Design Systems'],
      ['duration', 'Duration', 'text', '12 weeks'],
      ['completedOn', 'Completed on', 'date'],
      ['gradeAchieved', 'Grade', 'text', 'Distinction'],
      ['instructor', 'Instructor', 'text', ''],
    ],
    body: `This is to certify that {{name}} has successfully completed the course {{courseName}} of {{duration}} duration, delivered at {{company}}.

The course covered the full syllabus through practical assignments and a final assessment. {{name}} completed all required work and achieved a grade of {{gradeAchieved}}.

Completed on {{completedOn}} and issued as a record of achievement. This certificate recognises course completion only and does not imply professional licensing or certification by any external body.

Instructor: {{instructor}}.`,
  },

  {
    id: 'trainingCertificate', label: 'Training Certificate', group: 'learning', layout: 'certificate', icon: 'award', prefix: 'TGC',
    desc: 'Record structured training hours, trainer and skills covered.',
    subject: 'Certificate of Training',
    fields: [
      ['trainingName', 'Training programme', 'text', '', 'Managerial Communication'],
      ['durationHours', 'Duration (hours)', 'number', 24],
      ['completedOn', 'Completed on', 'date'],
      ['trainer', 'Trainer', 'text', ''],
      ['skillsCovered', 'Skills covered', 'text', 'structured feedback, presentation and conflict resolution'],
    ],
    body: `This is to certify that {{name}} has completed the training programme {{trainingName}} at {{company}}, comprising {{durationHours}} hours of structured learning.

The programme covered {{skillsCovered}}, combining workshops, practice sessions and a final assessment. {{name}} participated fully and met the completion criteria.

Completed on {{completedOn}}. This certificate records participation and completion and is not a professional certification unless separately stated.

Trainer: {{trainer}}.`,
  },

  {
    id: 'workshopCertificate', label: 'Workshop Certificate', group: 'learning', layout: 'certificate', icon: 'sparkle', prefix: 'WSC',
    desc: 'Certificate for attending and completing a short workshop.',
    subject: 'Certificate of Workshop Participation',
    fields: [
      ['workshopName', 'Workshop', 'text', '', 'Accessible Interface Design'],
      ['heldOn', 'Held on', 'date'],
      ['venue', 'Venue', 'text', '{{city}}'],
      ['facilitator', 'Facilitator', 'text', ''],
    ],
    body: `This is to certify that {{name}} participated in the workshop {{workshopName}}, held on {{heldOn}} at {{venue}}.

The workshop combined demonstrations, hands-on exercises and group critique. {{name}} attended the full programme and completed the practical activity set by the facilitator.

Issued at {{company}} as a record of participation. Facilitator: {{facilitator}}.`,
  },

  {
    id: 'internshipCertificate', label: 'Internship Certificate', group: 'learning', layout: 'certificate', icon: 'award', prefix: 'INC',
    desc: 'Confirm an internship period, mentor and contribution.',
    subject: 'Certificate of Internship',
    fields: [
      ['programmeName', 'Internship role / programme', 'text', '', 'Design Internship'],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['mentor', 'Mentor', 'text', ''],
      ['responsibility', 'Core contribution', 'text', 'research, prototyping and production support'],
    ],
    body: `This is to certify that {{name}} completed an internship as {{designation}} under the {{programmeName}} programme at {{company}} from {{startDate}} to {{endDate}}.

During the internship, {{name}} contributed through {{responsibility}}, working under the guidance of {{mentor}}. Their work was completed to a satisfactory standard and their conduct was professional throughout.

This certificate is issued at the intern's request as a record of the internship period and does not create any expectation of continued employment.`,
  },

  {
    id: 'participationCertificate', label: 'Participation Certificate', group: 'learning', layout: 'certificate', icon: 'check', prefix: 'PRC',
    desc: 'Recognise participation in an event, competition or programme.',
    subject: 'Certificate of Participation',
    fields: [
      ['eventName', 'Event', 'text', '', 'Design Week 2026'],
      ['eventDate', 'Event date', 'date'],
      ['role', 'Participation', 'text', 'delegate'],
      ['organiser', 'Organiser', 'text', '{{company}}'],
    ],
    body: `This certificate recognises that {{name}} participated as a {{role}} in {{eventName}}, held on {{eventDate}}.

The event brought together practitioners and learners for talks, demonstrations and collaborative sessions. {{name}} attended the programme and took part in the scheduled activities.

Issued by {{organiser}} as a record of participation. This certificate does not carry academic credit or professional certification.`,
  },

  {
    id: 'meritCertificate', label: 'Merit Certificate', group: 'learning', layout: 'certificate', icon: 'star', prefix: 'MRC',
    desc: 'Award academic merit with position, exam and year.',
    subject: 'Certificate of Merit',
    fields: [
      ['awardName', 'Award', 'text', '', 'Academic Excellence Award'],
      ['examName', 'Examination', 'text', '', 'Annual Examination'],
      ['position', 'Position / distinction', 'text', 'First in class'],
      ['academicYear', 'Academic year', 'text', ''],
      ['awardedOn', 'Awarded on', 'date'],
    ],
    body: `This is to certify that {{name}} has been awarded the {{awardName}} for exceptional academic performance in the {{examName}} for the academic year {{academicYear}}.

{{name}} secured {{position}} and demonstrated consistent effort, curiosity and a high standard of work across the syllabus.

Awarded on {{awardedOn}} at {{company}}. This certificate records the award and is issued in recognition of the achievement.`,
  },

  {
    id: 'admissionLetter', label: 'Admission Letter', group: 'learning', layout: 'letter', icon: 'mail', prefix: 'ADM',
    desc: 'Offer a place on a programme with dates, fees and acceptance steps.',
    subject: 'Offer of Admission',
    fields: [
      ['programme', 'Programme', 'text', '', 'Bachelor of Design'],
      ['academicYear', 'Academic year', 'text', '', '2026–27'],
      ['startDate', 'Programme starts', 'date'],
      ['campus', 'Campus', 'text', '{{city}}'],
      ['feeAmount', 'Annual fee', 'text', '', '₹2,40,000'],
      ['acceptanceBy', 'Accept by', 'date'],
    ],
    body: `Dear {{name}},

We are pleased to offer you admission to the {{programme}} programme for the academic year {{academicYear}} at {{company}}. The programme begins on {{startDate}} at our {{campus}} campus.

Your annual fee is {{feeAmount}}, payable in accordance with the fee schedule shared with this letter. The offer is subject to verification of your eligibility documents and completion of the admission formalities.

To accept, confirm your place by {{acceptanceBy}} and submit the signed acceptance, identity proof and previous academic records. Seats not confirmed by that date may be released to the waiting list.

We look forward to welcoming you to the campus.`,
  },

  {
    id: 'feeReceipt', label: 'Fee Receipt', group: 'learning', layout: 'memo', icon: 'rupee', prefix: 'FER',
    desc: 'A formal fee receipt with head, period, mode and amount paid.',
    subject: 'Fee Receipt',
    fieldsTable: true,
    fields: [
      ['receiptNumber', 'Receipt number', 'text', ''],
      ['programme', 'Programme / course', 'text', ''],
      ['academicYear', 'Academic year', 'text', ''],
      ['feeHead', 'Fee head', 'text', 'Tuition fee'],
      ['amountPaid', 'Amount received', 'text', '', '₹2,40,000'],
      ['paymentMode', 'Payment mode', 'text', 'Bank transfer'],
      ['paymentDate', 'Payment date', 'date'],
    ],
    body: `Received with thanks from {{name}} the sum of {{amountPaid}} towards {{feeHead}} for the {{programme}} programme for the academic year {{academicYear}}.

This receipt acknowledges payment made on {{paymentDate}} by {{paymentMode}}. It is issued against receipt number {{receiptNumber}} and is valid only when read with the institution's fee records.

Please retain this receipt for your records. Fees once paid are non-transferable and refunds, where applicable, are governed by the published refund policy.`,
  },

  /* ============================================================
     Personal & individual
     ============================================================ */
  {
    id: 'rentAgreement', label: 'Rent Agreement', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'RNT',
    desc: 'A residential rent agreement with deposit, due date and notice terms.',
    subject: 'Residential Rent Agreement',
    fieldsTable: true,
    fields: [
      ['landlordName', 'Landlord', 'text', ''],
      ['tenantName', 'Tenant', 'text', '{{name}}'],
      ['propertyAddress', 'Property address', 'text', ''],
      ['propertyType', 'Property type', 'text', '2 BHK apartment'],
      ['monthlyRent', 'Monthly rent', 'text', '', '₹35,000'],
      ['securityDeposit', 'Security deposit', 'text', '', '₹1,05,000'],
      ['rentDueDay', 'Rent due on', 'text', 'the 5th of each month'],
      ['tenancyStart', 'Tenancy start', 'date'],
      ['tenancyEnd', 'Tenancy end', 'date'],
      ['noticePeriod', 'Notice period', 'text', 'one month'],
    ],
    body: `This rent agreement is made between {{landlordName}} ("the Landlord") and {{tenantName}} ("the Tenant") for the property at {{propertyAddress}}, described as a {{propertyType}}.

The tenancy begins on {{tenancyStart}} and ends on {{tenancyEnd}}, unless renewed or terminated earlier. The monthly rent is {{monthlyRent}}, payable on or before {{rentDueDay}}. The Tenant has paid a refundable security deposit of {{securityDeposit}}, to be returned after deduction of any unpaid dues or damage beyond normal wear and tear.

The Tenant will use the property for residential purposes only, keep it in good condition, and pay utility charges in their own name. Either party may terminate this agreement by giving {{noticePeriod}} written notice. The Landlord will provide reasonable access after prior notice for inspection or repairs.

This agreement is governed by the laws of India and any dispute will first be referred to mediation.`,
  },

  {
    id: 'leaseAgreement', label: 'Lease Agreement', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'LSE',
    desc: 'A longer commercial or residential lease with escalation and use.',
    subject: 'Lease Agreement',
    fieldsTable: true,
    fields: [
      ['lessorName', 'Lessor', 'text', ''],
      ['lesseeName', 'Lessee', 'text', '{{name}}'],
      ['propertyAddress', 'Leased premises', 'text', ''],
      ['purposeOfUse', 'Permitted use', 'text', 'residential'],
      ['leaseTerm', 'Lease term', 'text', '24 months'],
      ['monthlyLease', 'Monthly lease amount', 'text', '', '₹52,000'],
      ['escalation', 'Annual escalation', 'text', '5%'],
      ['leaseStart', 'Lease start', 'date'],
      ['leaseEnd', 'Lease end', 'date'],
    ],
    body: `This lease agreement is made between {{lessorName}} ("the Lessor") and {{lesseeName}} ("the Lessee") for the premises at {{propertyAddress}}.

The premises are leased for {{leaseTerm}} beginning on {{leaseStart}} and ending on {{leaseEnd}}, for use as {{purposeOfUse}} only. The monthly lease amount is {{monthlyLease}}, payable in advance, with an annual escalation of {{escalation}}.

The Lessee will pay the security deposit, utility charges and maintenance as separately agreed, and will not sublet or alter the premises without written consent. The Lessor will keep the structure in a habitable condition and carry out major repairs.

Either party may terminate on breach of a material term after written notice and a reasonable opportunity to cure. On expiry, the Lessee will hand over vacant possession unless the lease is renewed in writing.`,
  },

  {
    id: 'leaveLicense', label: 'Leave & Licence', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'LNL',
    desc: 'A licence to occupy a premises for a fixed term and fee.',
    subject: 'Leave and Licence Agreement',
    fieldsTable: true,
    fields: [
      ['licensorName', 'Licensor', 'text', ''],
      ['licenseeName', 'Licensee', 'text', '{{name}}'],
      ['propertyAddress', 'Premises', 'text', ''],
      ['licenceFee', 'Monthly licence fee', 'text', '', '₹28,000'],
      ['licenceStart', 'Licence start', 'date'],
      ['licenceEnd', 'Licence end', 'date'],
      ['noticePeriod', 'Notice period', 'text', '30 days'],
    ],
    body: `This leave and licence agreement is made between {{licensorName}} ("the Licensor") and {{licenseeName}} ("the Licensee") for the premises at {{propertyAddress}}.

The Licensor grants the Licensee a licence to occupy the premises from {{licenceStart}} to {{licenceEnd}} on payment of a monthly licence fee of {{licenceFee}}. The licence is personal to the Licensee and creates no tenancy, sub-tenancy or interest in the property.

The Licensee will use the premises lawfully, keep it clean and not make structural changes without consent. Either party may end the licence by giving {{noticePeriod}} written notice, and the Licensee will vacate on expiry.

The Licensor may enter the premises for inspection or repairs after reasonable notice. Any dispute will be governed by the laws of India.`,
  },

  {
    id: 'giftDeed', label: 'Gift Deed', group: 'personal', layout: 'memo', icon: 'award', prefix: 'GFT',
    desc: 'Record a voluntary gift with description, value and possession.',
    subject: 'Deed of Gift',
    fieldsTable: true,
    fields: [
      ['donorName', 'Donor', 'text', ''],
      ['doneeName', 'Donee', 'text', '{{name}}'],
      ['relationship', 'Relationship', 'text', ''],
      ['giftDescription', 'Gift', 'text', ''],
      ['giftValue', 'Approximate value', 'text', '', '₹5,00,000'],
      ['giftDate', 'Date of gift', 'date'],
      ['possessionDate', 'Possession handed over', 'date'],
    ],
    body: `This deed of gift is made on {{giftDate}} between {{donorName}} ("the Donor") and {{doneeName}} ("the Donee"), who is the Donor's {{relationship}}.

Out of natural love and affection, the Donor voluntarily and without consideration gifts to the Donee the following property: {{giftDescription}}, having an approximate value of {{giftValue}}. The Donor declares that the property is free from encumbrances and that the Donor has the right to transfer it.

The Donor has delivered possession of the gifted property to the Donee on {{possessionDate}}, and the Donee accepts the gift. The Donor retains no right, title or interest in the gifted property.

This gift is irrevocable and is made freely, without coercion or undue influence. Both parties have read and understood this deed and sign it in the presence of witnesses.`,
  },

  {
    id: 'personalPoa', label: 'Power of Attorney', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'POA',
    desc: 'Authorise a trusted person to act on specific personal matters.',
    subject: 'Special Power of Attorney',
    fieldsTable: true,
    fields: [
      ['principalName', 'Principal', 'text', '{{name}}'],
      ['attorneyName', 'Attorney', 'text', ''],
      ['relationship', 'Relationship', 'text', ''],
      ['powersGranted', 'Powers granted', 'text', '', 'property registration and tax filings'],
      ['validFrom', 'Valid from', 'date'],
      ['validUntil', 'Valid until', 'date'],
      ['revocation', 'Revocation', 'text', 'revocable at any time in writing'],
    ],
    body: `I, {{principalName}}, appoint {{attorneyName}}, my {{relationship}}, as my attorney to act on my behalf in the following matters: {{powersGranted}}.

This power is limited to the matters stated above and is valid from {{validFrom}} until {{validUntil}}, unless revoked earlier. The attorney may sign, submit and receive documents, appear before authorities and take all steps reasonably necessary to give effect to these powers.

The attorney will act in good faith and in my best interest, keep records of all acts done, and account for any money received. This authority is {{revocation}}.

I retain the right to act personally and to revoke this instrument by written notice to the attorney and to any authority relying on it.`,
  },

  {
    id: 'nameChangeAffidavit', label: 'Name Change Affidavit', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'NCA',
    desc: 'Declare a formal name change with old, new and supporting details.',
    subject: 'Affidavit for Change of Name',
    fieldsTable: true,
    fields: [
      ['oldName', 'Previous name', 'text', ''],
      ['newName', 'Adopted name', 'text', '{{name}}'],
      ['changeReason', 'Reason', 'text', 'personal preference'],
      ['changeDate', 'Changed with effect from', 'date'],
      ['currentAddress', 'Residential address', 'text', ''],
      ['idProof', 'Identity proof', 'text', 'Aadhaar card'],
    ],
    body: `I, {{newName}}, earlier known as {{oldName}}, residing at {{currentAddress}}, solemnly affirm and declare as follows.

I have adopted the name {{newName}} with effect from {{changeDate}} for the reason stated: {{changeReason}}. The change is reflected in the identity document {{idProof}} and in the records submitted with this affidavit.

Both names refer to the same person, namely myself. I will use {{newName}} consistently for all future purposes and request all authorities to update their records accordingly.

This affidavit is made in good faith for the purpose of recording the change. I understand that a false declaration may attract legal consequences.`,
  },

  {
    id: 'addressAffidavit', label: 'Address Affidavit', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'ADA',
    desc: 'Declare current residence when documentary proof is limited.',
    subject: 'Affidavit of Residence',
    fieldsTable: true,
    fields: [
      ['currentAddress', 'Current address', 'text', ''],
      ['previousAddress', 'Previous address', 'text', ''],
      ['residingSince', 'Residing since', 'date'],
      ['proofType', 'Supporting proof', 'text', 'utility bill and tenancy agreement'],
      ['purpose', 'Purpose', 'text', 'address verification'],
    ],
    body: `I, {{name}}, solemnly affirm and declare that I currently reside at {{currentAddress}} and have been living there since {{residingSince}}.

My previous address was {{previousAddress}}. The change of residence is reflected in {{proofType}}, which is attached with this affidavit.

I make this declaration for the purpose of {{purpose}}. I undertake to inform the concerned authority of any further change in my address.

I declare that the information given above is true and correct to the best of my knowledge and belief, and nothing material has been concealed.`,
  },

  {
    id: 'policeVerification', label: 'Police Verification Letter', group: 'personal', layout: 'letter', icon: 'check', prefix: 'PVL',
    desc: 'Support a police verification request with identity and conduct details.',
    subject: 'Request for Police Verification',
    fields: [
      ['verificationPurpose', 'Purpose', 'text', 'tenant verification'],
      ['referenceNumber', 'Application reference', 'text', ''],
      ['issuedTo', 'Addressed to', 'text', 'The Station House Officer'],
      ['residenceAddress', 'Residential address', 'text', ''],
      ['criminalRecord', 'Criminal record', 'text', 'none'],
      ['verificationDate', 'Requested on', 'date'],
    ],
    body: `To Whom It May Concern,

This letter supports the police verification of {{name}}, who resides at {{residenceAddress}}.

The verification is requested for {{verificationPurpose}} and is made with the knowledge and consent of the person concerned. {{name}} has furnished identity and address proof, and has declared that they have {{criminalRecord}}.

Please carry out the verification at the address on record and share the outcome with the applicant. Any further information required may be requested from the applicant or the undersigned.

Requested on {{verificationDate}} under application reference {{referenceNumber}}.`,
  },

  {
    id: 'passportCoverLetter', label: 'Passport Cover Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'PCL',
    desc: 'A covering letter for a passport application or renewal.',
    subject: 'Covering Letter for Passport Application',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', 'The Passport Officer'],
      ['passportNumber', 'Existing passport number', 'text', ''],
      ['travelPurpose', 'Purpose of travel', 'text', 'business'],
      ['destinationCountry', 'Destination', 'text', ''],
      ['travelFrom', 'Travel from', 'date'],
      ['travelTo', 'Travel until', 'date'],
      ['applicantAddress', 'Applicant address', 'text', ''],
    ],
    body: `Dear Sir or Madam,

I, {{name}}, submit this cover letter in support of my passport application. My existing passport number is {{passportNumber}}, and my address for correspondence is {{applicantAddress}}.

The passport is required for travel to {{destinationCountry}} for {{travelPurpose}}, planned between {{travelFrom}} and {{travelTo}}. I have attached the prescribed application form, identity and address proof, photographs and the applicable fee receipt.

All particulars in the application are true and correct. I request you to process the application and contact me on {{employeePhone}} if any further document or clarification is required.`,
  },

  {
    id: 'sponsorshipLetter', label: 'Sponsorship Letter', group: 'personal', layout: 'letter', icon: 'award', prefix: 'SPN',
    desc: 'Confirm financial or professional sponsorship of a named person.',
    subject: 'Letter of Sponsorship',
    fields: [
      ['sponsorName', 'Sponsor', 'text', '{{company}}'],
      ['sponsoredPerson', 'Sponsored person', 'text', '{{name}}'],
      ['relationship', 'Relationship', 'text', 'employee'],
      ['purposeOfSponsorship', 'Purpose', 'text', 'conference participation'],
      ['sponsorshipAmount', 'Amount covered', 'text', '', '₹1,50,000'],
      ['validFrom', 'Valid from', 'date'],
      ['validUntil', 'Valid until', 'date'],
    ],
    body: `To Whom It May Concern,

This letter confirms that {{sponsorName}} is sponsoring {{sponsoredPerson}}, who is our {{relationship}}, for {{purposeOfSponsorship}}.

The sponsorship covers up to {{sponsorshipAmount}} towards eligible expenses and is valid from {{validFrom}} to {{validUntil}}. Payments will be made directly to the service providers or reimbursed against valid receipts, in accordance with our policy.

This letter is issued for the purpose of supporting the application or booking and does not create any obligation beyond the sponsorship described. For verification, please contact the undersigned using the details on this letterhead.`,
  },

  {
    id: 'bankClosure', label: 'Bank Account Closure Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'BCL',
    desc: 'Request closure of an account and refund of the balance.',
    subject: 'Request for Account Closure',
    fieldsTable: true,
    fields: [
      ['recipient', 'Branch manager', 'text', 'The Branch Manager'],
      ['accountNumber', 'Account number', 'text', ''],
      ['bankBranch', 'Branch', 'text', ''],
      ['closureReason', 'Reason for closure', 'text', 'relocation'],
      ['closureDate', 'Closure requested on', 'date'],
      ['balanceRefund', 'Refund balance to', 'text', 'the account holder by transfer'],
    ],
    body: `Dear Sir or Madam,

I request you to close my account number {{accountNumber}} maintained at your {{bankBranch}} branch with effect from {{closureDate}}.

The reason for closure is {{closureReason}}. Please cancel all standing instructions, direct debits and linked services associated with the account, and confirm the closure in writing.

Any balance remaining after adjustment of charges should be {{balanceRefund}}. Kindly share the closure confirmation and a statement of the final transactions at my registered address.

I have enclosed the unused cheque leaves, debit card and identity proof as required.`,
  },

  {
    id: 'employmentGap', label: 'Employment Gap Explanation', group: 'personal', layout: 'memo', icon: 'docs', prefix: 'EGP',
    desc: 'Explain a career break clearly and confidently.',
    subject: 'Explanation of Employment Gap',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', 'The Hiring Manager'],
      ['gapFrom', 'Gap from', 'date'],
      ['gapTo', 'Gap until', 'date'],
      ['gapReason', 'Reason', 'text', 'family responsibilities'],
      ['activitiesDuringGap', 'During the break', 'text', 'completed a certification and volunteered'],
    ],
    body: `Dear Sir or Madam,

I am writing to explain the period between {{gapFrom}} and {{gapTo}}, which does not appear as continuous employment on my CV.

The gap was planned and is explained by {{gapReason}}. During this period I {{activitiesDuringGap}}, which kept my skills current and gave me perspective that I now bring to my work.

I am ready to return to full-time work and available to start at short notice. I would welcome the opportunity to discuss how my experience fits the role.`,
  },

  {
    id: 'characterReference', label: 'Character Reference', group: 'personal', layout: 'letter', icon: 'person', prefix: 'CHR',
    desc: 'A personal reference vouching for character and reliability.',
    subject: 'Character Reference',
    fields: [
      ['referenceFor', 'Reference for', 'text', '{{name}}'],
      ['relationship', 'Relationship', 'text', 'colleague'],
      ['knownSince', 'Known since', 'date'],
      ['characterRemark', 'Character', 'text', 'reliable, honest and considerate'],
      ['purpose', 'Purpose', 'text', 'employment'],
    ],
    body: `To Whom It May Concern,

I am pleased to provide this character reference for {{referenceFor}}, whom I have known as a {{relationship}} since {{knownSince}}.

During our association, {{referenceFor}} has consistently shown themselves to be {{characterRemark}}. They keep their commitments, communicate honestly and handle pressure with composure. I have seen them act with integrity when no one was watching, which is the truest test of character.

I recommend them without reservation for {{purpose}}. If you need any further information, please contact me using the details below.`,
  },

  {
    id: 'leaveApplication', label: 'Leave Application', group: 'personal', layout: 'memo', icon: 'sessions', prefix: 'LVA',
    desc: 'A clear leave request with dates, handover and contact.',
    subject: 'Application for Leave',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', 'The Reporting Manager'],
      ['leaveType', 'Leave type', 'text', 'casual leave'],
      ['leaveFrom', 'Leave from', 'date'],
      ['leaveTo', 'Leave until', 'date'],
      ['leaveDays', 'Number of days', 'number', 3],
      ['leaveReason', 'Reason', 'text', ''],
      ['handoverTo', 'Work handed over to', 'text', ''],
      ['contactDuringLeave', 'Contact during leave', 'text', '{{employeePhone}}'],
    ],
    body: `Dear Sir or Madam,

I request {{leaveDays}} days of {{leaveType}} from {{leaveFrom}} to {{leaveTo}} for the following reason: {{leaveReason}}.

I have handed over my current work to {{handoverTo}} and will ensure that pending items are up to date before I leave. In case of an urgent matter, I can be reached on {{contactDuringLeave}}.

I would be grateful for your approval. I will complete any required leave application in the HR system on my return.`,
  },

  {
    id: 'resignationSimple', label: 'Resignation Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'RSG',
    desc: 'A short, professional resignation with last working day.',
    subject: 'Resignation from Employment',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', 'The Reporting Manager'],
      ['resignationDate', 'Resignation date', 'date'],
      ['lastWorkingDay', 'Last working day', 'date'],
      ['noticePeriod', 'Notice period', 'text', '60 days'],
      ['resignationReason', 'Reason', 'text', 'a new opportunity'],
    ],
    body: `Dear Sir or Madam,

I am writing to resign from my position as {{designation}} at {{company}}. My resignation is effective {{resignationDate}}, and I will serve the {{noticePeriod}} notice period, with my last working day on {{lastWorkingDay}}.

My decision is based on {{resignationReason}}. I am grateful for the opportunities I have had here and for the support of my colleagues.

I will use the notice period to complete pending work, document my responsibilities and hand over cleanly to the person you nominate. Please let me know what else you need from me before my last day.`,
  },

  {
    id: 'coverLetter', label: 'Cover Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'CVL',
    desc: 'A focused, adaptable cover letter for a job application.',
    subject: 'Application for the Role',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', 'The Hiring Manager'],
      ['roleApplied', 'Role applied for', 'text', ''],
      ['companyHiring', 'Organisation', 'text', ''],
      ['experienceYears', 'Years of experience', 'number', 5],
      ['keyStrength', 'Key strength', 'text', ''],
      ['availability', 'Available from', 'text', 'immediately'],
      ['portfolioLink', 'Portfolio / profile', 'text', ''],
    ],
    body: `Dear Hiring Manager,

I am applying for the role of {{roleApplied}} at {{companyHiring}}. With {{experienceYears}} years of experience, I bring {{keyStrength}} and a record of turning ambiguity into work that ships.

I am drawn to this role because it sits at the intersection of craft and impact, which is where I do my best work. My portfolio at {{portfolioLink}} shows the range of problems I have handled and the standard I hold myself to.

I am available from {{availability}} and would welcome the chance to discuss how I can contribute.`,
  },

  {
    id: 'cv', label: 'CV (Curriculum Vitae)', group: 'personal', layout: 'cv', icon: 'briefcase', prefix: 'CV',
    desc: 'Classic academic and professional CV with centered header, career objective, education & awards, experience, and skills.',
    subject: 'Curriculum Vitae',
    fields: [
      ['fullName', 'Full name', 'text', 'John P. Doe'],
      ['phone', 'Phone number', 'text', '+91 123 456 7890'],
      ['email', 'Email address', 'text', 'example.mail@gmail.com'],
      ['address', 'Address', 'text', '#85, Samplar Building, Near Graplar Apartments, Example City - 59101, Illinois, USA'],
      ['objective', 'Career objective', 'textarea', 'Motivated graduate and communications coordinator seeking to apply analytical, event organisation, and marketing skills in a fast-paced editorial or brand team. Proven track record of running campaigns, leading consultancy teams, and delivering measurable growth.'],
    ],
    body: '',
  },

  {
    id: 'resume', label: 'Resume / CV', group: 'personal', layout: 'memo', icon: 'briefcase', prefix: 'RES',
    desc: 'A structured professional resume with summary, work history, education and key skills.',
    subject: 'Curriculum Vitae',
    fieldsTable: true,
    fields: [
      ['headline', 'Target role / headline', 'text', 'Senior Product Designer'],
      ['email', 'Email address', 'text', ''],
      ['phone', 'Phone number', 'text', ''],
      ['location', 'City & country', 'text', ''],
      ['portfolioLink', 'Portfolio / LinkedIn', 'text', ''],
      ['experienceYears', 'Years of experience', 'number', 5],
      ['skills', 'Core skills', 'text', 'Product Strategy, Design Systems, Prototyping, User Research'],
      ['education', 'Highest qualification', 'text', 'B.Des in Communication Design'],
    ],
    body: `{{name}} — {{headline}}
{{location}} | {{email}} | {{phone}} | {{portfolioLink}}

PROFESSIONAL SUMMARY
Results-driven {{headline}} with {{experienceYears}} years of experience delivering high-impact work across cross-functional teams. Core strengths include {{skills}}.

EXPERIENCE
• Current / Most Recent Role — Organisation (Dates)
  - Led end-to-end delivery of key initiatives, improving operational efficiency and stakeholder outcomes.
  - Collaborated across engineering, operations, and leadership to ship measurable milestones on schedule.

• Previous Role — Organisation (Dates)
  - Streamlined recurring workflows, documented standards, and mentored junior contributors.

EDUCATION
• {{education}}

SKILLS & TOOLS
{{skills}}`,
  },

  {
    id: 'recommendationLetter', label: 'Recommendation Letter', group: 'personal', layout: 'letter', icon: 'star', prefix: 'RCL',
    desc: 'Recommend a colleague with specific, credible detail.',
    subject: 'Letter of Recommendation',
    fields: [
      ['recommendedFor', 'Recommended for', 'text', 'a senior design role'],
      ['relationship', 'Professional relationship', 'text', 'reporting manager'],
      ['knownSince', 'Known since', 'date'],
      ['keyStrength', 'Standout strength', 'text', ''],
      ['recommendationDetail', 'Supporting example', 'text', ''],
      ['purpose', 'Purpose', 'text', 'admission to a professional programme'],
    ],
    body: `To Whom It May Concern,

It is a pleasure to recommend {{name}} for {{recommendedFor}}. I have known them as their {{relationship}} since {{knownSince}}.

What distinguishes {{name}} is {{keyStrength}}. One example that stays with me is this: {{recommendationDetail}}. It is the kind of judgment that cannot be trained quickly and is valued by every team they join.

I recommend them warmly for {{purpose}}. I am confident they will bring the same standard of care and capability to the next chapter.`,
  },

  {
    id: 'complaintLetter', label: 'Complaint Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'CMP',
    desc: 'Raise a complaint with facts, dates and a clear desired outcome.',
    subject: 'Formal Complaint',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', 'The Customer Service Manager'],
      ['complaintAbout', 'About', 'text', ''],
      ['incidentDate', 'Incident date', 'date'],
      ['incidentLocation', 'Where', 'text', ''],
      ['desiredOutcome', 'Resolution sought', 'text', 'shipping charge refunded'],
      ['contactNumber', 'Contact number', 'text', '{{employeePhone}}'],
    ],
    body: `Dear Sir or Madam,

I am writing to raise a formal complaint about {{complaintAbout}}, which occurred on {{incidentDate}} at {{incidentLocation}}.

I have attached the relevant documents, including the reference number, correspondence and photographs where available. The issue has not been resolved through the usual channel, which is why I am escalating it in writing.

I would like the following resolution: {{desiredOutcome}}. Please acknowledge this complaint within seven days and let me know the expected timeline.

I can be reached on {{contactNumber}} if you need further information.`,
  },

  {
    id: 'requestLetter', label: 'Request Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'RQL',
    desc: 'Make a specific request with context and a response date.',
    subject: 'Formal Request',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', ''],
      ['requestSubject', 'Request', 'text', ''],
      ['requestDetail', 'Details', 'text', ''],
      ['requestDeadline', 'Response needed by', 'date'],
      ['supportingDocs', 'Documents enclosed', 'text', ''],
    ],
    body: `Dear Sir or Madam,

I am writing to request {{requestSubject}}. The background and details are as follows: {{requestDetail}}.

I have enclosed {{supportingDocs}} in support of this request. I would be grateful for a response by {{requestDeadline}} so that I can plan accordingly. If any further information is required, please let me know and I will provide it promptly.

Thank you for your time and consideration.`,
  },

  {
    id: 'consentForMinor', label: 'Consent for a Minor', group: 'personal', layout: 'memo', icon: 'check', prefix: 'CMS',
    desc: 'Parental consent for travel, treatment or participation.',
    subject: 'Consent for a Minor',
    fieldsTable: true,
    fields: [
      ['minorName', 'Minor', 'text', ''],
      ['minorAge', 'Age', 'number', 12],
      ['guardianName', 'Parent / guardian', 'text', '{{name}}'],
      ['consentPurpose', 'Consent for', 'text', ''],
      ['consentFrom', 'From', 'date'],
      ['consentTo', 'Until', 'date'],
      ['emergencyContact', 'Emergency contact', 'text', '{{employeePhone}}'],
    ],
    body: `I, {{guardianName}}, am the parent or legal guardian of {{minorName}}, aged {{minorAge}} years. I give my consent for the following: {{consentPurpose}}.

This consent applies from {{consentFrom}} to {{consentTo}}. During this period, I authorise the responsible adults named in the accompanying form to act in the minor's best interest and to seek medical attention if necessary.

In an emergency, I can be contacted on {{emergencyContact}}. I understand that reasonable care will be taken and that I will be informed of any significant development as soon as possible.

Signed by the parent or guardian: {{guardianName}}.`,
  },

  {
    id: 'apologyPersonal', label: 'Apology Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'APL',
    desc: 'A sincere apology with ownership, remedy and a way forward.',
    subject: 'Letter of Apology',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', ''],
      ['apologyFor', 'Apology for', 'text', ''],
      ['incidentDate', 'Incident date', 'date'],
      ['remedyOffered', 'Remedy offered', 'text', ''],
    ],
    body: `Dear Sir or Madam,

I am writing to apologise sincerely for {{apologyFor}}, which happened on {{incidentDate}}.

I take full responsibility for the impact of my actions. There is no excuse that makes the inconvenience acceptable, and I am sorry for the position it put you in. To make things right, I have arranged the following: {{remedyOffered}}.

I have learned from this and will ensure it does not happen again. I value our relationship and hope you will accept this apology.`,
  },

  {
    id: 'invitationPersonal', label: 'Invitation Letter', group: 'personal', layout: 'memo', icon: 'mail', prefix: 'INV',
    desc: 'Invite a guest with event details and a response date.',
    subject: 'Invitation',
    fieldsTable: true,
    fields: [
      ['recipient', 'Addressed to', 'text', ''],
      ['eventName', 'Event', 'text', ''],
      ['eventDate', 'Date', 'date'],
      ['eventTime', 'Time', 'text', '7:00 pm'],
      ['venueName', 'Venue', 'text', ''],
      ['hostName', 'Hosted by', 'text', '{{name}}'],
      ['rsvpBy', 'Please respond by', 'date'],
    ],
    body: `Dear Guest,

It would be our pleasure to have you join us for {{eventName}} on {{eventDate}} at {{eventTime}}.

The event will be held at {{venueName}}. We are keeping the gathering small and personal, and your presence would make it complete.

Please let us know by {{rsvpBy}} if you can attend, and whether you will be bringing a guest, so that we can plan accordingly. If you need directions or any assistance, contact {{hostName}} at {{employeePhone}}.`,
  },
]);
