/* ============================================================
   QuickDoc tools — catalogue: legal, immigration, health,
   academic and recognition certificates.
   ============================================================ */
'use strict';

window.QDCatalog.register([
  /* ============================================================
     Legal & compliance
     ============================================================ */
  {
    id: 'mutualNda', label: 'Mutual NDA', group: 'legal', layout: 'memo', icon: 'close', prefix: 'MND',
    desc: 'Two-way confidentiality for partnership and evaluation discussions.',
    subject: 'Mutual Non-Disclosure Agreement',
    fieldsTable: true,
    fields: [
      ['purpose', 'Purpose', 'text', 'evaluating a potential business partnership'],
      ['effectiveDate', 'Effective date', 'date'],
      ['duration', 'Confidentiality period', 'text', '3 years'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This mutual non-disclosure agreement is made between {{company}} and the counterparty identified in the signature block, effective {{effectiveDate}}.

The parties may exchange confidential information for the purpose of {{purpose}}. Each party will use the information only for that purpose, restrict access to those who need to know, and protect it with at least the care it uses for its own confidential information.

The obligations continue for {{duration}} after the agreement ends. They do not cover information that is public without breach, independently developed, or required to be disclosed by law after notice. Neither party acquires any licence or ownership by sharing information.

On request, each party will return or destroy the other's confidential material. This agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'oneWayNda', label: 'One-Way NDA', group: 'legal', layout: 'memo', icon: 'close', prefix: 'OWD',
    desc: 'Protect information shared by one party with a receiving party.',
    subject: 'Non-Disclosure Agreement',
    fieldsTable: true,
    fields: [
      ['disclosingParty', 'Disclosing party', 'text', '{{company}}'],
      ['receivingParty', 'Receiving party', 'text', ''],
      ['purpose', 'Purpose', 'text', ''],
      ['duration', 'Confidentiality period', 'text', '3 years'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This non-disclosure agreement is made between {{disclosingParty}} ("the Disclosing Party") and {{receivingParty}} ("the Receiving Party").

The Disclosing Party may share confidential information for the purpose of {{purpose}}. The Receiving Party will use the information only for that purpose, keep it secure, and not disclose it to any third party without prior written consent.

The obligations continue for {{duration}} after the agreement ends. They do not apply to information that becomes public without breach, was already lawfully known, is independently developed, or must be disclosed by law after notice to the Disclosing Party.

The Receiving Party will return or destroy the information on request. No licence or ownership is transferred. This agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'nonCompete', label: 'Non-Compete Agreement', group: 'legal', layout: 'memo', icon: 'minus', prefix: 'NCA',
    desc: 'Set post-employment competition limits with period, territory and compensation.',
    subject: 'Non-Compete Agreement',
    fieldsTable: true,
    fields: [
      ['restrictedPeriod', 'Restricted period', 'text', '12 months'],
      ['territory', 'Territory', 'text', 'India'],
      ['scope', 'Restricted activity', 'text', ''],
      ['compensation', 'Consideration', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This non-compete agreement is made between {{company}} and {{name}} and takes effect on {{effectiveDate}}.

For {{restrictedPeriod}} after the end of employment, the employee will not engage, directly or indirectly, in the following activity within {{territory}}: {{scope}}. This restriction applies to employment, consultancy, ownership and any other form of participation, except passive holding of a small stake in a listed company.

In consideration of this restriction, the company agrees to provide {{compensation}}. The employee acknowledges that the restriction is reasonable and necessary to protect legitimate business interests.

If any restriction is held unenforceable, it will be reduced to the minimum extent necessary. This agreement is governed by the laws of India.`,
  },

  {
    id: 'nonSolicit', label: 'Non-Solicitation Agreement', group: 'legal', layout: 'memo', icon: 'minus', prefix: 'NSL',
    desc: 'Prevent poaching of employees and clients for a defined period.',
    subject: 'Non-Solicitation Agreement',
    fieldsTable: true,
    fields: [
      ['restrictedPeriod', 'Restricted period', 'text', '12 months'],
      ['territory', 'Territory', 'text', 'India'],
      ['scope', 'Restricted solicitation', 'text', 'employees, consultants and active clients'],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This non-solicitation agreement is made between {{company}} and {{name}} and takes effect on {{effectiveDate}}.

For {{restrictedPeriod}} after the end of employment, the employee will not directly or indirectly solicit, recruit or encourage the departure of any employee or consultant of {{company}}, or any client with whom the employee had material contact, within {{territory}}.

The restriction covers {{scope}} and applies whether the approach is made personally or through another person or entity. General advertising not targeted at company personnel or clients is not prohibited.

This agreement does not prevent lawful competition after employment and is intended to protect relationships and confidential information. It is governed by the laws of India.`,
  },

  {
    id: 'ipAssignment', label: 'IP Assignment', group: 'legal', layout: 'memo', icon: 'docs', prefix: 'IPA',
    desc: 'Assign work product and inventions to the company with consideration.',
    subject: 'Intellectual Property Assignment',
    fieldsTable: true,
    fields: [
      ['assignor', 'Assignor', 'text', '{{name}}'],
      ['assignee', 'Assignee', 'text', '{{company}}'],
      ['workDescription', 'Work / IP covered', 'text', ''],
      ['consideration', 'Consideration', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This intellectual property assignment is made between {{assignor}} ("the Assignor") and {{assignee}} ("the Assignee") and takes effect on {{effectiveDate}}.

The Assignor assigns to the Assignee all right, title and interest in the work and intellectual property described as {{workDescription}}, including copyright, designs, inventions, know-how and related rights, whether created before or during the engagement.

In consideration of {{consideration}}, the Assignor confirms that the work is original, does not knowingly infringe third-party rights, and has not been assigned elsewhere. The Assignor will sign any further documents reasonably required to record or perfect the assignment.

The Assignor waives any moral rights to the extent permitted by law. This assignment is governed by the laws of India.`,
  },

  {
    id: 'softwareLicense', label: 'Software Licence', group: 'legal', layout: 'memo', icon: 'html', prefix: 'SWL',
    desc: 'Licence software with seats, term, fee and usage restrictions.',
    subject: 'Software Licence Agreement',
    fieldsTable: true,
    fields: [
      ['licensor', 'Licensor', 'text', ''],
      ['licensee', 'Licensee', 'text', '{{company}}'],
      ['software', 'Software', 'text', ''],
      ['seats', 'Seats / users', 'number', 1],
      ['term', 'Term', 'text', '12 months'],
      ['fee', 'Licence fee', 'text', '', '₹1,20,000'],
      ['restrictions', 'Restrictions', 'text', ''],
    ],
    body: `This software licence is granted by {{licensor}} to {{licensee}} for {{software}}.

The licence covers {{seats}} named or concurrent user seats for {{term}}, in consideration of {{fee}}. It is non-exclusive, non-transferable and limited to the licensee's internal business use unless expressly agreed otherwise.

Restrictions: {{restrictions}}. The licensee may not reverse engineer, resell, sublicense or remove proprietary notices except where permitted by law. The licensor retains all intellectual property rights and will provide support and updates as described in the order.

Either party may terminate for material breach with thirty days written notice. On termination, access ceases and the licensee will remove installed copies. This agreement is governed by the laws of India.`,
  },

  {
    id: 'dataProcessing', label: 'Data Processing Agreement', group: 'legal', layout: 'memo', icon: 'docs', prefix: 'DPA',
    desc: 'Set controller, processor, data categories, retention and security.',
    subject: 'Data Processing Agreement',
    fieldsTable: true,
    fields: [
      ['controller', 'Data controller', 'text', '{{company}}'],
      ['processor', 'Data processor', 'text', ''],
      ['dataTypes', 'Personal data', 'text', ''],
      ['purpose', 'Processing purpose', 'text', ''],
      ['retention', 'Retention', 'text', ''],
      ['security', 'Security measures', 'text', ''],
    ],
    body: `This data processing agreement is between {{controller}} ("the Controller") and {{processor}} ("the Processor").

The Processor will process the following personal data on behalf of the Controller: {{dataTypes}}. Processing is limited to {{purpose}} and to the duration of the underlying services.

The Processor will implement appropriate technical and organisational measures, including {{security}}, restrict access to authorised personnel, assist with data subject requests, and notify the Controller without undue delay on becoming aware of a breach. Sub-processors may be engaged only with prior written approval and equivalent obligations.

Personal data will be deleted or returned on termination, subject to {{retention}} and legal retention requirements. This agreement is governed by applicable data protection law and the laws of India.`,
  },

  {
    id: 'employeeDataConsent', label: 'Employee Data Consent', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'EDC',
    desc: 'Obtain consent for employee data processing with purpose and retention.',
    subject: 'Employee Data Processing Consent',
    fieldsTable: true,
    fields: [
      ['consentDate', 'Consent date', 'date'],
      ['dataCategories', 'Data categories', 'text', ''],
      ['purposes', 'Purposes', 'text', ''],
      ['retention', 'Retention', 'text', ''],
      ['withdrawal', 'Withdrawal contact', 'text', '{{companyEmail}}'],
    ],
    body: `I, {{name}}, consent to {{company}} processing the following personal data about me: {{dataCategories}}.

The data will be used for {{purposes}}, including the administration of my employment, statutory compliance, payroll and workplace systems. It will be retained for {{retention}} and shared only with service providers or authorities where necessary and lawful.

I understand that I may request access, correction or deletion where applicable, and may withdraw this consent by writing to {{withdrawal}}. Withdrawal may affect the company's ability to administer certain employment processes.

This consent is given on {{consentDate}}. It supplements, and does not replace, the company's privacy notice.`,
  },

  {
    id: 'poshAck', label: 'POSH Policy Acknowledgement', group: 'legal', layout: 'memo', icon: 'check', prefix: 'POH',
    desc: 'Record attendance and acknowledgement of POSH training and policy.',
    subject: 'POSH Policy Acknowledgement',
    fieldsTable: true,
    fields: [
      ['policyName', 'Policy', 'text', 'Prevention of Sexual Harassment Policy'],
      ['trainingDate', 'Training date', 'date'],
      ['acknowledgmentDate', 'Acknowledged on', 'date'],
    ],
    body: `I, {{name}}, confirm that I have received and read the {{policyName}} of {{company}} and attended the awareness session held on {{trainingDate}}.

I understand what constitutes sexual harassment, the internal committee process, the protections against retaliation, and the confidentiality that applies to complaints. I know how to raise a concern and who to contact.

I agree to behave in accordance with the policy, to respect the dignity of colleagues, and to cooperate with any inquiry conducted under the policy. I understand that a breach may lead to disciplinary action.

Acknowledged on {{acknowledgmentDate}}.`,
  },

  {
    id: 'antiHarassmentAck', label: 'Anti-Harassment Acknowledgement', group: 'legal', layout: 'memo', icon: 'check', prefix: 'AHA',
    desc: 'Acknowledge the workplace anti-harassment policy and reporting route.',
    subject: 'Anti-Harassment Policy Acknowledgement',
    fieldsTable: true,
    fields: [
      ['policyName', 'Policy', 'text', 'Workplace Anti-Harassment Policy'],
      ['effectiveDate', 'Policy effective date', 'date'],
      ['contactOfficer', 'Reporting contact', 'text', 'Head of People'],
    ],
    body: `I, {{name}}, acknowledge that I have read and understood the {{policyName}}, effective {{effectiveDate}}.

The policy prohibits harassment and discrimination on grounds including sex, gender, age, religion, caste, disability and marital status. I understand that concerns can be raised with {{contactOfficer}} or through the independent reporting channel, and that retaliation against a complainant or witness is itself a breach.

I agree to treat colleagues and visitors with respect, to challenge inappropriate behaviour when it is safe to do so, and to report concerns promptly. I understand that confidentiality will be respected and that breaches may lead to disciplinary action.
`,
  },

  {
    id: 'codeOfConductPolicy', label: 'Code of Conduct', group: 'legal', layout: 'memo', icon: 'docs', prefix: 'COC',
    desc: 'A concise code covering integrity, respect, confidentiality and compliance.',
    subject: 'Code of Conduct',
    fieldsTable: true,
    fields: [
      ['version', 'Version', 'text', '1.0'],
      ['effectiveDate', 'Effective date', 'date'],
      ['scope', 'Scope', 'text', 'all employees, contractors and consultants'],
      ['reviewDate', 'Review date', 'date'],
    ],
    body: `This code sets out the standards expected of everyone covered by {{scope}} at {{company}}. It takes effect on {{effectiveDate}} and will be reviewed on {{reviewDate}}.

We act with integrity, avoid conflicts of interest, and do not offer or accept improper gifts or payments. We treat colleagues, clients and suppliers with respect, protect personal and confidential information, and comply with applicable laws and company policies. We speak up when something is wrong and cooperate with investigations.

Managers are expected to model these standards and to act promptly on concerns. A breach may lead to disciplinary action, up to termination, and to civil or criminal consequences where the law applies.

The full policy library provides guidance on specific situations. Questions can be raised with your manager or the people team.`,
  },

  {
    id: 'whistleblowerAck', label: 'Whistleblower Policy Acknowledgement', group: 'legal', layout: 'memo', icon: 'check', prefix: 'WBA',
    desc: 'Acknowledge the whistleblower policy, channels and protection.',
    subject: 'Whistleblower Policy Acknowledgement',
    fieldsTable: true,
    fields: [
      ['policyName', 'Policy', 'text', 'Whistleblower and Speak-Up Policy'],
      ['reportingChannel', 'Reporting channel', 'text', 'ethics@company.com'],
      ['acknowledgmentDate', 'Acknowledged on', 'date'],
    ],
    body: `I, {{name}}, acknowledge that I have read the {{policyName}} and understand the reporting channel at {{reportingChannel}}.

I understand that I can report suspected fraud, corruption, safety risks, harassment or other serious misconduct without fear of retaliation. The company will handle reports confidentially to the extent possible, investigate proportionately, and protect good-faith reporters and witnesses.

I also understand that knowingly false or malicious reports are themselves a breach of policy. I agree to cooperate with any investigation and to escalate urgent safety concerns immediately through the emergency route.

Acknowledged on {{acknowledgmentDate}}.`,
  },

  {
    id: 'conflictDeclaration', label: 'Conflict of Interest Declaration', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'CID',
    desc: 'Disclose an outside interest and the mitigation agreed.',
    subject: 'Declaration of Conflict of Interest',
    fieldsTable: true,
    fields: [
      ['declarationDate', 'Declaration date', 'date'],
      ['interest', 'Nature of interest', 'text', ''],
      ['relationship', 'Relationship', 'text', ''],
      ['action', 'Mitigation / action', 'text', ''],
    ],
    body: `I, {{name}}, declare the following actual or potential conflict of interest on {{declarationDate}}.

Nature of interest: {{interest}}. Relationship or connection: {{relationship}}. I confirm that I have not used my position to obtain a personal benefit and that the interest was not previously disclosed.

Mitigation or action agreed: {{action}}. I will recuse myself from decisions that could affect the interest and will provide further information on request. I understand that the company may record this declaration and take any additional steps needed to manage the conflict.

I will update this declaration if the position changes.`,
  },

  {
    id: 'giftDeclaration', label: 'Gift Declaration', group: 'legal', layout: 'memo', icon: 'award', prefix: 'GFT',
    desc: 'Record a gift received with donor, value and action taken.',
    subject: 'Gift Declaration',
    fieldsTable: true,
    fields: [
      ['giftDate', 'Date received', 'date'],
      ['donor', 'Giver', 'text', ''],
      ['description', 'Gift', 'text', ''],
      ['value', 'Approximate value', 'text', '', '₹2,500'],
      ['action', 'Action', 'text', 'donated to the company gift pool'],
    ],
    body: `I, {{name}}, declare a gift received on {{giftDate}} from {{donor}}.

Description: {{description}}. Approximate value: {{value}}. The gift is recorded in accordance with the company's gifts and hospitality policy. I confirm that no favour or business decision is expected in return.

Action taken: {{action}}. Where retention is not permitted, the gift has been surrendered or donated as stated. I understand that gifts must never be used to influence a decision and that offers of cash or cash equivalents must be refused.

I will report any similar offer promptly.`,
  },

  {
    id: 'affidavitGeneral', label: 'General Affidavit', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'AFF',
    desc: 'A general sworn statement with deponent, purpose and facts.',
    subject: 'Affidavit',
    fieldsTable: true,
    fields: [
      ['deponent', 'Deponent', 'text', '{{name}}'],
      ['purpose', 'Purpose', 'text', ''],
      ['facts', 'Facts stated', 'text', ''],
      ['placeOfExecution', 'Place of execution', 'text', '{{place}}'],
      ['affidavitDate', 'Date', 'date'],
    ],
    body: `I, {{deponent}}, do hereby solemnly affirm and state as follows.

I make this affidavit for the purpose of {{purpose}}.

The facts stated below are true to the best of my knowledge and belief: {{facts}}. I have not concealed any material fact and no part of this affidavit is false.

I am making this affidavit voluntarily and understand that a false statement may attract legal consequences. I execute this affidavit at {{placeOfExecution}} on {{affidavitDate}}.

Deponent: {{deponent}}.`,
  },

  {
    id: 'powerOfAttorney', label: 'Power of Attorney', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'POA',
    desc: 'Authorise an attorney to act with defined scope and validity.',
    subject: 'Power of Attorney',
    fieldsTable: true,
    fields: [
      ['principal', 'Principal', 'text', '{{name}}'],
      ['attorney', 'Attorney', 'text', ''],
      ['scope', 'Powers granted', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
      ['revocation', 'Revocation', 'text', 'by written notice to the attorney'],
    ],
    body: `I, {{principal}}, appoint {{attorney}} as my attorney to act on my behalf for the purposes described below, effective {{effectiveDate}}.

Powers granted: {{scope}}. The attorney may sign, submit and receive documents and take all steps reasonably necessary to give effect to these powers, subject to any written limits issued by me.

This power of attorney does not authorise the attorney to act beyond the stated scope or for personal benefit. It may be revoked {{revocation}}. Acts done before revocation remain valid. The attorney must keep records and account to me on request.

This instrument is executed voluntarily and is governed by the laws of India.`,
  },

  {
    id: 'indemnityBond', label: 'Indemnity Bond', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'IDB',
    desc: 'Indemnify a beneficiary against loss with a capped amount.',
    subject: 'Indemnity Bond',
    fieldsTable: true,
    fields: [
      ['indemnifier', 'Indemnifier', 'text', '{{name}}'],
      ['beneficiary', 'Beneficiary', 'text', '{{company}}'],
      ['obligation', 'Obligation', 'text', ''],
      ['amount', 'Indemnity amount', 'text', '', '₹5,00,000'],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This indemnity bond is executed by {{indemnifier}} in favour of {{beneficiary}} and takes effect on {{effectiveDate}}.

The indemnifier agrees to indemnify and hold harmless the beneficiary against all losses, claims, damages, costs and expenses arising from or connected with {{obligation}}. The indemnity is limited to {{amount}}, except in cases of fraud, wilful misconduct or breach of confidentiality.

The beneficiary will notify the indemnifier promptly of any claim and allow participation in the defence where practicable. The indemnifier will pay within thirty days of a written demand supported by reasonable evidence.

This bond is governed by the laws of India.`,
  },

  {
    id: 'releaseWaiver', label: 'Release & Waiver', group: 'legal', layout: 'memo', icon: 'check', prefix: 'RLW',
    desc: 'Settle past claims with a release, consideration and carve-outs.',
    subject: 'Release and Waiver',
    fieldsTable: true,
    fields: [
      ['releasor', 'Releasor', 'text', '{{name}}'],
      ['releasee', 'Releasee', 'text', '{{company}}'],
      ['claims', 'Claims released', 'text', ''],
      ['consideration', 'Consideration', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This release and waiver is made by {{releasor}} in favour of {{releasee}} and takes effect on {{effectiveDate}}.

In consideration of {{consideration}}, the releasor releases and forever discharges the releasee from the claims described as {{claims}}, whether known or unknown, arising up to the effective date.

This release does not waive claims that cannot be waived by law, vested statutory benefits, or obligations expressly created under this document. The releasor confirms that the consideration is adequate and that they have had the opportunity to seek independent advice.

The releasee accepts the release and confirms receipt of the consideration. This document is governed by the laws of India.`,
  },

  {
    id: 'settlementAgreement', label: 'Settlement Agreement', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'STM',
    desc: 'Resolve a dispute with amount, timing and confidentiality.',
    subject: 'Settlement Agreement',
    fieldsTable: true,
    fields: [
      ['parties', 'Parties', 'text', ''],
      ['dispute', 'Dispute', 'text', ''],
      ['settlementAmount', 'Settlement amount', 'text', '', '₹1,50,000'],
      ['paymentDate', 'Payment date', 'date'],
      ['confidentiality', 'Confidentiality', 'text', 'settlement terms and discussions'],
    ],
    body: `This settlement agreement is made between {{parties}} to resolve the dispute described below.

The parties have disputed: {{dispute}}. Without admitting liability, they agree to settle all claims arising from that dispute on the terms set out here.

The settling party will pay {{settlementAmount}} by {{paymentDate}}. On receipt, each party releases the other from the settled claims and will not pursue related proceedings. Confidentiality applies to {{confidentiality}}, except where disclosure is required by law or to professional advisers.

If payment is not made, the releasing party may enforce this agreement. This agreement is governed by the laws of India and may be filed in a court of competent jurisdiction.`,
  },

  {
    id: 'msaAgreement', label: 'Master Service Agreement', group: 'legal', layout: 'memo', icon: 'docs', prefix: 'MSA',
    desc: 'Set the umbrella terms for an ongoing client relationship.',
    subject: 'Master Service Agreement',
    fieldsTable: true,
    fields: [
      ['client', 'Client', 'text', ''],
      ['services', 'Services', 'text', ''],
      ['term', 'Term', 'text', ''],
      ['fees', 'Fees', 'text', ''],
      ['liabilityCap', 'Liability cap', 'text', 'fees paid in the preceding 12 months'],
      ['jurisdiction', 'Governing law', 'text', 'India'],
    ],
    body: `This master service agreement is between {{company}} ("the Provider") and {{client}} ("the Client") and takes effect on signature.

The Provider will deliver the services described in statements of work issued under this agreement. The initial term is {{term}}. Fees are {{fees}}, as detailed in each statement of work. Work outside an agreed statement of work requires written authorisation.

Each party will protect the other's confidential information and comply with applicable law. The Provider retains ownership of its pre-existing materials and licences deliverables as agreed. The Client is responsible for the accuracy of information and access supplied.

Except for fraud, wilful misconduct, breach of confidentiality or indemnity obligations, each party's liability is limited to {{liabilityCap}}. This agreement is governed by the laws of {{jurisdiction}}.`,
  },

  {
    id: 'slaAgreement', label: 'Service Level Agreement', group: 'legal', layout: 'memo', icon: 'sessions', prefix: 'SLA',
    desc: 'Define uptime, response times, credits and reporting.',
    subject: 'Service Level Agreement',
    fieldsTable: true,
    fields: [
      ['client', 'Client', 'text', ''],
      ['service', 'Service', 'text', ''],
      ['uptime', 'Uptime commitment', 'text', '99.5%'],
      ['responseTime', 'Response time', 'text', 'within 4 business hours'],
      ['credits', 'Service credits', 'text', ''],
      ['reporting', 'Reporting', 'text', 'monthly'],
    ],
    body: `This service level agreement applies to {{service}} provided by {{company}} to {{client}}.

The service is expected to be available {{uptime}} of the time in each calendar month, excluding agreed maintenance windows and force majeure. Support requests will receive an initial response {{responseTime}}.

Service credits: {{credits}}. Credits are the sole remedy for missed service levels unless the failure is caused by the client's systems, misuse or a third-party service outside our control. Reporting: {{reporting}}, covering availability and support performance.

This agreement sits alongside the master agreement and does not replace its liability, confidentiality or termination provisions.`,
  },

  {
    id: 'mou', label: 'Memorandum of Understanding', group: 'legal', layout: 'memo', icon: 'people', prefix: 'MOU',
    desc: 'Record an intention to collaborate with contributions and review date.',
    subject: 'Memorandum of Understanding',
    fieldsTable: true,
    fields: [
      ['partner', 'Partner', 'text', ''],
      ['purpose', 'Purpose', 'text', ''],
      ['contributions', 'Contributions', 'text', ''],
      ['duration', 'Duration', 'text', '12 months'],
      ['reviewDate', 'Review date', 'date'],
    ],
    body: `This memorandum of understanding records the intention of {{company}} and {{partner}} to collaborate for {{purpose}}.

Each party will contribute as follows: {{contributions}}. The collaboration will begin on signature and continue for {{duration}}, unless extended by written agreement. A review will take place on {{reviewDate}}.

This memorandum is a statement of intent and does not create a legally binding obligation to proceed, except for confidentiality and cost allocation where expressly stated. Any binding work will be set out in a separate agreement.

Each party remains independent and is responsible for its own staff, taxes and liabilities.`,
  },

  {
    id: 'legalNotice', label: 'Legal Notice', group: 'legal', layout: 'memo', icon: 'doc', prefix: 'LGN',
    desc: 'Send a formal demand with claim, deadline and advocate details.',
    subject: 'Legal Notice',
    fieldsTable: true,
    fields: [
      ['recipient', 'Recipient', 'text', ''],
      ['claim', 'Claim', 'text', ''],
      ['amount', 'Amount claimed', 'text', '', '₹1,18,000'],
      ['deadline', 'Respond by', 'date'],
      ['advocate', 'Issued through', 'text', ''],
    ],
    body: `Under instructions from {{company}}, this notice is issued to {{recipient}}.

Despite repeated requests, the following claim remains outstanding: {{claim}}. The amount demanded is {{amount}}, together with interest and costs. Copies of the relevant invoices and correspondence are available on request.

You are called upon to settle the amount or respond in writing by {{deadline}}, failing which our client will be constrained to initiate appropriate legal proceedings without further notice. All rights and remedies are expressly reserved.

This notice is issued through {{advocate}} and is governed by the laws of India.`,
  },

  {
    id: 'authorizationLetter', label: 'Authorization Letter', group: 'legal', layout: 'memo', icon: 'check', prefix: 'AUT',
    desc: 'Authorise a person to act on your behalf for a defined purpose.',
    subject: 'Letter of Authorization',
    fieldsTable: true,
    fields: [
      ['authorizer', 'Authorizer', 'text', '{{name}}'],
      ['authorizedPerson', 'Authorized person', 'text', ''],
      ['purpose', 'Purpose', 'text', ''],
      ['validity', 'Valid until', 'date'],
    ],
    body: `I, {{authorizer}}, authorise {{authorizedPerson}} to act on my behalf for the following purpose: {{purpose}}.

This authorisation allows the person named to sign, submit, collect and receive documents, and to take routine steps reasonably necessary for that purpose. It does not authorise any act outside this scope or any transaction for personal benefit.

The authorisation is valid until {{validity}} and may be revoked earlier by written notice. Any act done before revocation remains valid. A copy of the authorised person's identity document is attached for verification.

Signed by {{authorizer}}.`,
  },

  /* ============================================================
     Immigration & travel
     ============================================================ */
  {
    id: 'visaCoverLetter', label: 'Visa Covering Letter', group: 'immigration', layout: 'memo', icon: 'mail', prefix: 'VCL',
    desc: 'Support a visa application with purpose, dates, sponsor and funding.',
    subject: 'Visa Covering Letter',
    fieldsTable: true,
    fields: [
      ['applicant', 'Applicant', 'text', ''],
      ['destination', 'Destination country', 'text', ''],
      ['visaType', 'Visa type', 'text', 'Business visitor'],
      ['travelFrom', 'Travel from', 'date'],
      ['travelTo', 'Travel to', 'date'],
      ['purpose', 'Purpose of visit', 'text', ''],
      ['sponsor', 'Sponsor / host', 'text', '{{company}}'],
    ],
    body: `To the Visa Officer,

This letter supports the visa application of {{applicant}} for travel to {{destination}}.

The applicant is travelling from {{travelFrom}} to {{travelTo}} for the purpose of {{purpose}}. The sponsor for the visit is {{sponsor}}, which will cover the costs of travel, accommodation and maintenance as set out in the attached financial undertaking.

The applicant remains employed by {{company}} and is expected to return to their role at the end of the visit. All travel and accommodation arrangements are documented in the attached itinerary. We respectfully request that the visa be granted for the stated period.`,
  },

  {
    id: 'workVisaSupport', label: 'Work Visa Support Letter', group: 'immigration', layout: 'memo', icon: 'brand', prefix: 'WVS',
    desc: 'Confirm a role, salary and duration for a work visa application.',
    subject: 'Work Visa Support Letter',
    fieldsTable: true,
    fields: [
      ['destination', 'Destination country', 'text', ''],
      ['jobRole', 'Role', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['duration', 'Duration', 'text', '24 months'],
      ['salary', 'Annual salary', 'text', '', '₹18,00,000'],
      ['hostEntity', 'Host entity', 'text', ''],
    ],
    body: `To the Visa Officer,

We confirm that {{company}} has engaged {{name}} for the role of {{jobRole}} in {{destination}}, with an expected start date of {{startDate}} for a duration of {{duration}}.

The annual salary for the role is {{salary}}, payable in accordance with local law and the employment terms. The host entity supporting this assignment is {{hostEntity}}. The employee remains subject to the company's code of conduct and confidentiality obligations.

This letter is issued to support the work authorisation application. We confirm that the information provided is accurate and that the company will comply with the immigration, tax and employment requirements of {{destination}}.`,
  },

  {
    id: 'visaInvitation', label: 'Visa Invitation Letter', group: 'immigration', layout: 'memo', icon: 'mail', prefix: 'VIN',
    desc: 'Invite a guest for a visit with host, dates and accommodation.',
    subject: 'Letter of Invitation',
    fieldsTable: true,
    fields: [
      ['invitee', 'Invitee', 'text', ''],
      ['host', 'Host', 'text', '{{company}}'],
      ['purpose', 'Purpose', 'text', ''],
      ['visitFrom', 'Visit from', 'date'],
      ['visitTo', 'Visit to', 'date'],
      ['accommodation', 'Accommodation', 'text', ''],
    ],
    body: `To the Visa Officer,

We are pleased to invite {{invitee}} to visit {{host}} from {{visitFrom}} to {{visitTo}}.

The purpose of the visit is {{purpose}}. Accommodation will be arranged at {{accommodation}}. The host will provide the support described in the attached schedule and will remain the point of contact throughout the visit.

The invitee is expected to return at the end of the visit and to comply with the conditions of the visa. We respectfully request that the application be considered for the dates stated.`,
  },

  {
    id: 'businessTravelLetter', label: 'Business Travel Letter', group: 'immigration', layout: 'memo', icon: 'arrowRight', prefix: 'BTL',
    desc: 'Authorise business travel with destination, dates and funding.',
    subject: 'Business Travel Authorization',
    fieldsTable: true,
    fields: [
      ['traveller', 'Traveller', 'text', '{{name}}'],
      ['destination', 'Destination', 'text', ''],
      ['departureDate', 'Departure', 'date'],
      ['returnDate', 'Return', 'date'],
      ['purpose', 'Purpose', 'text', ''],
      ['funding', 'Funding', 'text', 'company business travel budget'],
    ],
    body: `This letter confirms that {{traveller}} is authorised to travel to {{destination}} on company business.

The travel is scheduled from {{departureDate}} to {{returnDate}}. The purpose is {{purpose}}. Travel, accommodation and related expenses will be funded through {{funding}}, subject to the company travel policy.

The traveller remains employed by {{company}} during the trip and is expected to resume duties on return. Please extend any assistance required for immigration, customs or official verification.`,
  },

  {
    id: 'nocTravel', label: 'Travel NOC', group: 'immigration', layout: 'memo', icon: 'check', prefix: 'NCT',
    desc: "Confirm an employer has no objection to an employee's travel.",
    subject: 'No Objection Certificate for Travel',
    fieldsTable: true,
    fields: [
      ['traveller', 'Traveller', 'text', '{{name}}'],
      ['destination', 'Destination', 'text', ''],
      ['fromDate', 'From', 'date'],
      ['toDate', 'To', 'date'],
      ['purpose', 'Purpose', 'text', ''],
      ['employerConsent', 'Employer consent', 'text', 'approved'],
    ],
    body: `To Whom It May Concern,

This is to certify that {{company}} has no objection to {{traveller}} travelling to {{destination}} from {{fromDate}} to {{toDate}}.

The purpose of the visit is {{purpose}}. Employer consent status: {{employerConsent}}. The traveller remains employed with the company and is expected to return and resume duties after the visit.

This certificate is issued at the request of the employee for presentation to the relevant authorities. It does not constitute a guarantee of employment or financial sponsorship beyond the terms stated here.`,
  },

  {
    id: 'immigrationSupport', label: 'Immigration Support Letter', group: 'immigration', layout: 'memo', icon: 'docs', prefix: 'IMS',
    desc: "Confirm the employer's support for an immigration application.",
    subject: 'Immigration Support Letter',
    fieldsTable: true,
    fields: [
      ['destination', 'Destination country', 'text', ''],
      ['applicationType', 'Application type', 'text', ''],
      ['submittedOn', 'Submitted on', 'date'],
      ['supportDetails', 'Support provided', 'text', ''],
      ['authority', 'Authority', 'text', ''],
    ],
    body: `To {{authority}},

This letter confirms the support of {{company}} for the immigration application of {{name}} in relation to {{destination}}.

Application type: {{applicationType}}. Submitted on: {{submittedOn}}. The company has provided the following support: {{supportDetails}}, including employment confirmation, financial documentation and any sponsorship undertakings required by the applicable rules.

We confirm that the information supplied is true and that the company will comply with its obligations as an employer or sponsor. Please contact us if any further documentation is required.`,
  },

  {
    id: 'relocationSupport', label: 'Relocation Support Letter', group: 'immigration', layout: 'memo', icon: 'home', prefix: 'RLS',
    desc: 'Explain relocation support from one city to another.',
    subject: 'Relocation Support',
    fieldsTable: true,
    fields: [
      ['fromCity', 'From', 'text', ''],
      ['toCity', 'To', 'text', ''],
      ['relocationDate', 'Relocation date', 'date'],
      ['supportPackage', 'Support package', 'text', ''],
      ['contact', 'Relocation contact', 'text', ''],
    ],
    body: `Dear {{name}},

In connection with your role at {{company}}, we are pleased to support your relocation from {{fromCity}} to {{toCity}} on {{relocationDate}}.

The support package includes: {{supportPackage}}. Reimbursements will be processed against valid receipts and the relocation policy. Your reporting location after the move will be {{toCity}}.

Please coordinate the practical arrangements with {{contact}}. Your other terms of employment remain unchanged. We wish you a smooth transition and look forward to welcoming you to the team in {{toCity}}.`,
  },

  {
    id: 'secondmentLetter', label: 'Secondment Letter', group: 'immigration', layout: 'memo', icon: 'swap', prefix: 'SCD',
    desc: 'Second an employee to a host entity with dates and terms.',
    subject: 'Secondment Letter',
    fieldsTable: true,
    fields: [
      ['hostEntity', 'Host entity', 'text', ''],
      ['jobRole', 'Role', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['terms', 'Terms', 'text', ''],
    ],
    body: `Dear {{name}},

We are pleased to confirm your secondment to {{hostEntity}} in the role of {{jobRole}}, from {{startDate}} to {{endDate}}.

During the secondment you will report to the host entity's nominated manager while remaining an employee of {{company}}. Your terms are: {{terms}}. The host entity will provide the working environment, equipment and day-to-day supervision agreed between the organisations.

You remain bound by the confidentiality and conduct policies of both organisations. At the end of the secondment you will return to your role with {{company}} unless a further written agreement is made. We wish you a successful assignment.`,
  },

  {
    id: 'deputationLetter', label: 'Deputation Letter', group: 'immigration', layout: 'memo', icon: 'swap', prefix: 'DPT',
    desc: 'Depute an employee to a client site with reporting and dates.',
    subject: 'Deputation Letter',
    fieldsTable: true,
    fields: [
      ['client', 'Client', 'text', ''],
      ['siteName', 'Site', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['reportingContact', 'Reporting contact', 'text', ''],
      ['terms', 'Terms', 'text', ''],
    ],
    body: `Dear {{name}},

You are deputed to {{client}} at {{siteName}} from {{startDate}} to {{endDate}}.

At the client site you will report to {{reportingContact}} for day-to-day work while remaining an employee of {{company}}. Your deputation terms are: {{terms}}. The client will provide the access, workspace and information needed for the assignment.

Please follow the client's site rules and safety requirements, and keep your manager informed of progress and any concerns. Confidentiality obligations continue during and after the deputation. At the end of the period you will return to your regular assignment unless extended in writing.`,
  },

  {
    id: 'internationalAssignment', label: 'International Assignment', group: 'immigration', layout: 'memo', icon: 'brand', prefix: 'IAS',
    desc: 'Set an overseas assignment with role, compensation and benefits.',
    subject: 'International Assignment Letter',
    fieldsTable: true,
    fields: [
      ['country', 'Country', 'text', ''],
      ['jobRole', 'Role', 'text', ''],
      ['startDate', 'Start date', 'date'],
      ['endDate', 'End date', 'date'],
      ['compensation', 'Compensation', 'text', ''],
      ['benefits', 'Benefits', 'text', ''],
    ],
    body: `Dear {{name}},

We are pleased to confirm your international assignment to {{country}} in the role of {{jobRole}}, from {{startDate}} to {{endDate}}.

Your compensation will be {{compensation}}, and the assignment benefits include {{benefits}}. Tax, social security and immigration arrangements will be handled in accordance with local law and the assignment policy. You will receive a separate briefing on relocation, housing and medical cover.

You remain subject to {{company}}'s code of conduct and confidentiality obligations during the assignment. Any change to the assignment terms will be confirmed in writing. We wish you every success in this role.`,
  },

  /* ============================================================
     Health & insurance
     ============================================================ */
  {
    id: 'medicalCertificate', label: 'Medical Certificate', group: 'health', layout: 'certificate', icon: 'award', prefix: 'MEC',
    desc: 'Certify an examination, diagnosis and recommended rest period.',
    subject: 'Medical Certificate',
    fields: [
      ['examinationDate', 'Examination date', 'date'],
      ['diagnosis', 'Diagnosis', 'text', ''],
      ['restFrom', 'Rest from', 'date'],
      ['restTo', 'Rest to', 'date'],
      ['doctor', 'Doctor', 'text', ''],
      ['registrationNo', 'Registration number', 'text', ''],
    ],
    body: `This is to certify that {{name}} was examined on {{examinationDate}}.

The diagnosis recorded is {{diagnosis}}. In my professional opinion, {{name}} requires rest from {{restFrom}} to {{restTo}} and is unfit to attend work during this period.

This certificate is issued for the purpose of leave and workplace records, based on the examination conducted. Any change in condition should be reviewed clinically. The patient may resume duties when fit, subject to any restrictions advised at review.

Issued by {{doctor}}, registration number {{registrationNo}}.`,
  },

  {
    id: 'fitnessToWork', label: 'Fitness to Work Certificate', group: 'health', layout: 'certificate', icon: 'check', prefix: 'FTW',
    desc: 'Confirm fitness for duty or state the restrictions after illness.',
    subject: 'Fitness to Work Certificate',
    fields: [
      ['examinedOn', 'Examined on', 'date'],
      ['fitnessStatus', 'Fitness status', 'select', 'Fit for duty', '', ['Fit for duty', 'Fit with restrictions', 'Temporarily unfit', 'Requires review']],
      ['restrictions', 'Restrictions', 'text', ''],
      ['validTill', 'Valid until', 'date'],
      ['doctor', 'Doctor', 'text', ''],
    ],
    body: `This is to certify that {{name}} was examined on {{examinedOn}}.

Fitness status: {{fitnessStatus}}. Restrictions, if any: {{restrictions}}. This assessment is valid until {{validTill}}, unless the patient's condition changes or a further review is required.

The certificate is issued for workplace purposes based on the clinical examination and the demands of the role described to me. The employer should consider any recommended adjustments and maintain medical confidentiality.

Issued by {{doctor}}.`,
  },

  {
    id: 'sickLeaveCertificate', label: 'Sick Leave Certificate', group: 'health', layout: 'certificate', icon: 'sessions', prefix: 'SLC',
    desc: 'Certify sick leave dates, days and diagnosis for HR records.',
    subject: 'Sick Leave Certificate',
    fields: [
      ['fromDate', 'From', 'date'],
      ['toDate', 'To', 'date'],
      ['days', 'Days', 'number', 2],
      ['diagnosis', 'Diagnosis', 'text', ''],
      ['doctor', 'Doctor', 'text', ''],
    ],
    body: `This is to certify that {{name}} is under my medical care for {{diagnosis}}.

I have advised rest from {{fromDate}} to {{toDate}}, a total of {{days}} day(s), and the patient is unfit to attend work during this period. The advice is based on the examination and the clinical findings recorded in my notes.

This certificate is issued at the patient's request for submission to their employer. Medical details should be handled confidentially and used only for leave and welfare purposes.

Issued by {{doctor}}.`,
  },

  {
    id: 'insuranceClaimForm', label: 'Insurance Claim Form', group: 'health', layout: 'memo', icon: 'award', prefix: 'ICF',
    desc: 'Submit a health insurance claim with policy, hospital and diagnosis.',
    subject: 'Health Insurance Claim Form',
    fieldsTable: true,
    fields: [
      ['policyNo', 'Policy number', 'text', ''],
      ['hospital', 'Hospital', 'text', ''],
      ['admissionDate', 'Admission date', 'date'],
      ['dischargeDate', 'Discharge date', 'date'],
      ['claimAmount', 'Claim amount', 'text', '', '₹68,000'],
      ['diagnosis', 'Diagnosis', 'text', ''],
    ],
    body: `This claim is submitted under policy {{policyNo}} for {{name}}.

The patient was admitted to {{hospital}} on {{admissionDate}} and discharged on {{dischargeDate}}. Diagnosis: {{diagnosis}}. The amount claimed is {{claimAmount}}, supported by the hospital bill, discharge summary, prescriptions and investigation reports attached.

The claimant confirms that the information is complete and accurate and authorises the insurer to verify the medical records and treatment details with the hospital. Any amount already reimbursed by another insurer has been disclosed.

Payment may be made directly to the hospital where a cashless arrangement applies. Please quote the claim reference in all correspondence.`,
  },

  {
    id: 'preAuthorization', label: 'Pre-Authorization Request', group: 'health', layout: 'memo', icon: 'check', prefix: 'PAR',
    desc: 'Request insurer approval before a planned procedure or admission.',
    subject: 'Pre-Authorization Request',
    fieldsTable: true,
    fields: [
      ['policyNo', 'Policy number', 'text', ''],
      ['patientName', 'Patient', 'text', ''],
      ['hospital', 'Hospital', 'text', ''],
      ['procedure', 'Procedure', 'text', ''],
      ['admissionDate', 'Planned admission', 'date'],
      ['estimatedCost', 'Estimated cost', 'text', '', '₹85,000'],
    ],
    body: `This request seeks pre-authorization under policy {{policyNo}} for {{patientName}}.

The patient is scheduled for {{procedure}} at {{hospital}} on {{admissionDate}}. The estimated cost is {{estimatedCost}}, based on the hospital's estimate and the proposed treatment plan.

Clinical notes, investigation reports and the treating doctor's recommendation are attached. The hospital is requested to coordinate directly with the insurer for cashless approval where available. Any change in procedure, length of stay or cost will be notified promptly.

The information provided is true and consent for disclosure to the insurer has been obtained from the patient or guardian.`,
  },

  {
    id: 'groupHealthEnrollment', label: 'Group Health Enrolment', group: 'health', layout: 'memo', icon: 'award', prefix: 'GHN',
    desc: 'Enrol employees and dependants in group health cover.',
    subject: 'Group Health Insurance Enrolment',
    fieldsTable: true,
    fields: [
      ['planName', 'Plan', 'text', ''],
      ['sumInsured', 'Sum insured', 'text', '', '₹5,00,000'],
      ['members', 'Members covered', 'text', ''],
      ['premium', 'Premium', 'text', ''],
      ['effectiveDate', 'Effective date', 'date'],
    ],
    body: `This enrolment form covers the following members under the {{planName}} group health plan of {{company}}: {{members}}.

The sum insured is {{sumInsured}}. Premium: {{premium}}. Effective date: {{effectiveDate}}. The policy is subject to the insurer's terms, waiting periods, exclusions and claim process.

The employee confirms that the details of members and dependants are accurate and agrees to the recovery of any employee share through payroll. Changes in dependants, address or medical status must be reported within thirty days. Coverage ceases on the employee's exit or as stated in the policy.

The policy certificate and cashless network details will be shared after enrolment is confirmed.`,
  },

  {
    id: 'accidentReport', label: 'Workplace Accident Report', group: 'health', layout: 'memo', icon: 'bolt', prefix: 'ACR',
    desc: 'Record a workplace accident, injury and immediate response.',
    subject: 'Workplace Accident Report',
    fieldsTable: true,
    fields: [
      ['incidentDate', 'Incident date', 'date'],
      ['locationName', 'Location', 'text', ''],
      ['injuredPerson', 'Injured person', 'text', ''],
      ['injury', 'Injury', 'text', ''],
      ['cause', 'Cause', 'text', ''],
      ['action', 'Immediate action', 'text', ''],
    ],
    body: `An accident occurred on {{incidentDate}} at {{locationName}} involving {{injuredPerson}}.

Injury: {{injury}}. Cause (as understood at the time): {{cause}}. Immediate action: {{action}}, including first aid and any medical referral.

The area has been made safe pending investigation. Witness statements, photographs and equipment records will be collected. The company will notify the relevant authorities where required and support the injured person through medical and insurance processes.

This is an initial report. A root-cause investigation will follow, and corrective actions will be tracked to prevent recurrence.`,
  },

  {
    id: 'workersCompClaim', label: 'Workers Compensation Claim', group: 'health', layout: 'memo', icon: 'doc', prefix: 'WCC',
    desc: 'Claim medical costs and lost wages for a work-related injury.',
    subject: 'Workers Compensation Claim',
    fieldsTable: true,
    fields: [
      ['claimDate', 'Claim date', 'date'],
      ['injuryDate', 'Injury date', 'date'],
      ['injury', 'Injury', 'text', ''],
      ['medicalCost', 'Medical cost', 'text', '', '₹42,000'],
      ['lostWages', 'Lost wages claimed', 'text', ''],
      ['doctor', 'Treating doctor', 'text', ''],
    ],
    body: `This claim is submitted for a work-related injury sustained by {{name}} on {{injuryDate}}.

Injury: {{injury}}. Treating doctor: {{doctor}}. Medical cost claimed: {{medicalCost}}. Lost wages claimed: {{lostWages}}. Medical reports, bills and the accident report are attached.

The claimant confirms that the injury arose out of and in the course of employment and has not been claimed under another scheme. The insurer may request further medical examination or employment records to assess the claim.

Benefits are subject to the applicable workers compensation law and policy terms. Please acknowledge receipt and provide a claim reference for follow-up.`,
  },

  /* ============================================================
     Recognition & service certificates
     ============================================================ */
  {
    id: 'serviceCertificate', label: 'Service Certificate', group: 'certificates', layout: 'certificate', icon: 'award', prefix: 'SRC',
    desc: "Certify an employee's service period, role and conduct on exit.",
    subject: 'Certificate of Service',
    fields: [
      ['serviceFrom', 'Service from', 'date'],
      ['serviceTo', 'Service to', 'date'],
      ['purpose', 'Purpose', 'text', 'for employment records'],
    ],
    body: `This is to certify that {{name}}, employee code {{code}}, served with {{company}} as {{designation}} in the {{department}} department from {{serviceFrom}} to {{serviceTo}}.

During this period, their conduct and performance were found to be satisfactory. All company property assigned to them has been accounted for, and their clearance process has been completed.

This certificate is issued at the request of the employee {{purpose}}. It confirms service only and does not create any obligation beyond the records of the company.`,
  },

  {
    id: 'appreciationCertificate', label: 'Appreciation Certificate', group: 'certificates', layout: 'certificate', icon: 'star', prefix: 'APC',
    desc: 'Recognise a specific contribution with project and award details.',
    subject: 'Certificate of Appreciation',
    fields: [
      ['project', 'Project / initiative', 'text', ''],
      ['contribution', 'Contribution', 'text', ''],
      ['awardedOn', 'Awarded on', 'date'],
      ['awardedBy', 'Awarded by', 'text', '{{company}}'],
    ],
    body: `This certificate is presented to {{name}} in recognition of outstanding contribution to {{project}}.

{{name}} is recognised for {{contribution}}. Their work reflected the values of {{company}} and made a lasting difference to the team and the people we serve.

Presented on {{awardedOn}} by {{awardedBy}}. With sincere appreciation and thanks.`,
  },

  {
    id: 'achievementCertificate', label: 'Achievement Certificate', group: 'certificates', layout: 'certificate', icon: 'award', prefix: 'ACH',
    desc: 'Award an achievement at an event with a formal citation.',
    subject: 'Certificate of Achievement',
    fields: [
      ['achievement', 'Achievement', 'text', ''],
      ['event', 'Event', 'text', ''],
      ['awardedOn', 'Awarded on', 'date'],
    ],
    body: `This certificate is awarded to {{name}} for the achievement of {{achievement}}.

The achievement was recognised at {{event}} and reflects dedication, skill and perseverance. {{name}} has set a standard that inspires colleagues and brings credit to {{company}}.

Awarded on {{awardedOn}}. Congratulations on this well-earned recognition.`,
  },

  {
    id: 'completionCertificate', label: 'Course Completion Certificate', group: 'certificates', layout: 'certificate', icon: 'award', prefix: 'CMC',
    desc: 'Certify completion of a course with duration and grade.',
    subject: 'Certificate of Completion',
    fields: [
      ['course', 'Course', 'text', ''],
      ['completedOn', 'Completed on', 'date'],
      ['duration', 'Duration', 'text', ''],
      ['grade', 'Grade / result', 'text', ''],
    ],
    body: `This is to certify that {{name}} has successfully completed the course {{course}}.

The programme was completed on {{completedOn}} over {{duration}}. The final result recorded is {{grade}}. The course covered the prescribed curriculum, assessments and practical work.

This certificate is issued by {{company}} in recognition of the effort and commitment shown. Congratulations on completing the programme.`,
  },

  {
    id: 'excellenceCertificate', label: 'Excellence Award', group: 'certificates', layout: 'certificate', icon: 'star', prefix: 'EXC',
    desc: 'Recognise sustained excellence over a period in a category.',
    subject: 'Certificate of Excellence',
    fields: [
      ['category', 'Category', 'text', 'Design excellence'],
      ['recognitionPeriod', 'Period', 'text', '2025-26'],
      ['awardedOn', 'Awarded on', 'date'],
    ],
    body: `This certificate of excellence is awarded to {{name}} in the category {{category}} for {{recognitionPeriod}}.

The award recognises consistently exceptional work, a high standard of craft and a positive influence on the team. {{name}} has demonstrated the kind of judgment and care that defines {{company}} at its best.

Presented on {{awardedOn}}. Congratulations and thank you for setting the standard.`,
  },

  {
    id: 'longServiceCertificate', label: 'Long Service Certificate', group: 'certificates', layout: 'certificate', icon: 'award', prefix: 'LSC',
    desc: 'Mark a service milestone with years completed and contribution.',
    subject: 'Long Service Certificate',
    fields: [
      ['completedYears', 'Years completed', 'number', 5],
      ['asOfDate', 'As of', 'date'],
      ['contribution', 'Contribution', 'text', 'steady leadership and deep client trust'],
    ],
    body: `This certificate marks {{completedYears}} years of service by {{name}} with {{company}}, as of {{asOfDate}}.

Over this period, {{name}} has contributed through {{contribution}}. Their commitment has shaped the team and the work in ways that are felt every day.

Presented with gratitude for the years given and the standards upheld. We look forward to what comes next.`,
  },

  {
    id: 'retirementCertificate', label: 'Retirement Certificate', group: 'certificates', layout: 'certificate', icon: 'award', prefix: 'RTC',
    desc: 'Honour a retiring employee with service years and role.',
    subject: 'Certificate of Retirement',
    fields: [
      ['retirementDate', 'Retirement date', 'date'],
      ['yearsService', 'Years of service', 'number', 20],
      ['roleTitle', 'Role', 'text', '{{designation}}'],
    ],
    body: `This certificate records the retirement of {{name}} from {{company}} on {{retirementDate}}, after {{yearsService}} years of service.

{{name}} served most recently as {{roleTitle}}, and their contribution across the years has earned the respect and affection of colleagues. The institutional knowledge, judgment and generosity they brought to the work will be remembered.

Presented with deep thanks and warm wishes for a healthy and fulfilling retirement.`,
  },

  {
    id: 'transferCertificateSchool', label: 'School Transfer Certificate', group: 'certificates', layout: 'certificate', icon: 'docs', prefix: 'TCS',
    desc: 'Issue a school leaving certificate with class, years and reason.',
    subject: 'Transfer Certificate',
    fields: [
      ['class', 'Class / grade', 'text', ''],
      ['fromYear', 'From year', 'text', ''],
      ['toYear', 'To year', 'text', ''],
      ['reason', 'Reason', 'text', 'relocation'],
      ['issuedOn', 'Issued on', 'date'],
    ],
    body: `This is to certify that {{name}} was a student of {{company}} in {{class}} from {{fromYear}} to {{toYear}}.

{{name}} has left the institution on {{issuedOn}} for the reason: {{reason}}. All dues to the institution have been cleared and no disciplinary action is pending as per the records available.

This transfer certificate is issued at the request of the student or guardian for admission to another institution. It should be presented along with the school's official records where required.`,
  },

  {
    id: 'bonafideStudentCert', label: 'Student Bonafide Certificate', group: 'certificates', layout: 'certificate', icon: 'check', prefix: 'BSC',
    desc: "Confirm a student's enrolment, course and academic year.",
    subject: 'Bonafide Student Certificate',
    fields: [
      ['course', 'Course', 'text', ''],
      ['academicYear', 'Academic year', 'text', ''],
      ['rollNo', 'Roll number', 'text', ''],
      ['purpose', 'Purpose', 'text', 'for a student concession pass'],
    ],
    body: `This is to certify that {{name}}, roll number {{rollNo}}, is a bonafide student of {{course}} at {{company}} for the academic year {{academicYear}}.

{{name}} is currently enrolled and attending the programme in accordance with the institution's requirements. This certificate is issued at the student's request {{purpose}}.

It confirms enrolment only and should not be read as a statement of results or conduct. For any verification, please contact the registrar with the reference number on this certificate.`,
  },

  {
    id: 'skillCertification', label: 'Skill Certification', group: 'certificates', layout: 'certificate', icon: 'award', prefix: 'SKC',
    desc: 'Certify a assessed skill level with validity.',
    subject: 'Skill Certification',
    fields: [
      ['skill', 'Skill', 'text', ''],
      ['level', 'Level', 'select', 'Intermediate', '', ['Foundation', 'Intermediate', 'Advanced', 'Expert']],
      ['assessedOn', 'Assessed on', 'date'],
      ['validTill', 'Valid until', 'date'],
    ],
    body: `This is to certify that {{name}} has been assessed in the skill {{skill}} at level {{level}}.

The assessment was completed on {{assessedOn}} and covered practical tasks, applied knowledge and quality of output against the published standard. This certification is valid until {{validTill}}.

Recertification may be required after the validity date or if the standard changes. This certificate confirms the assessment outcome only and is not a licence to practise where a separate regulatory authorisation is required.`,
  },
]);
