/* ============================================================
   QuikTools — Modular Flow Documents Catalogue (1,000+ types)
   Each entry represents a flow-based document (optional header,
   flowing content blocks, optional footer) created via Local AI chat.
   ============================================================ */
'use strict';

(function () {
  const FLOW_CATEGORIES = [
    { id: 'flow_hr', label: 'HR, Hiring & Employment', hint: 'Share candidate/employee name, role, dates, reporting manager, and key terms.' },
    { id: 'flow_legal', label: 'Legal, Contracts & Agreements', hint: 'Share party names, effective date, scope, term/duration, and jurisdiction.' },
    { id: 'flow_governance', label: 'Corporate Governance & Policies', hint: 'Share organisation name, policy scope, effective date, roles, and rules.' },
    { id: 'flow_sales', label: 'Sales, Proposals & Accounts', hint: 'Share client name, deliverables, timeline, pricing summary, and next steps.' },
    { id: 'flow_marketing', label: 'Marketing, PR & Communications', hint: 'Share brand/product name, audience, key announcement facts, and quote/date.' },
    { id: 'flow_procurement', label: 'Procurement, Vendors & Logistics', hint: 'Share vendor name, PO/shipment reference, items, schedule, and requested action.' },
    { id: 'flow_projects', label: 'Projects, Operations & Meetings', hint: 'Share project name, attendees/owners, decisions, risks, dates, and action items.' },
    { id: 'flow_it', label: 'IT, Security & Engineering', hint: 'Share system name, scope/incident facts, dates, severity, and remediation steps.' },
    { id: 'flow_finance', label: 'Finance, Banking & Audit', hint: 'Share institution/party, account or reference ID, period, and purpose.' },
    { id: 'flow_tax', label: 'Tax & Regulatory Filings', hint: 'Share taxpayer/entity name, tax period, authority, and supporting facts.' },
    { id: 'flow_realestate', label: 'Real Estate & Leasing', hint: 'Share landlord/tenant names, property address, rent/terms, and move dates.' },
    { id: 'flow_academics', label: 'Academics, School & Research', hint: 'Share student/researcher name, institution, programme, topic, and dates.' },
    { id: 'flow_health', label: 'Healthcare & Insurance Letters', hint: 'Share patient/claimant details (or placeholders), provider, dates, and request.' },
    { id: 'flow_immigration', label: 'Immigration, Visa & Travel', hint: 'Share applicant details, destination country, travel/intake dates, and sponsor facts.' },
    { id: 'flow_civic', label: 'Railway, Government & Public Letters', hint: 'Share authority/officer title, station/office location, reference ID, and request.' },
    { id: 'flow_personal', label: 'Personal, Family & Correspondence', hint: 'Share your name, recipient, relationship, dates, and purpose of the letter.' },
    { id: 'flow_startups', label: 'Startups, Operations & Investors', hint: 'Share company name, round/stage, metrics you provide, ask, and key milestones.' },
    { id: 'flow_events', label: 'Nonprofits, Community & Events', hint: 'Share event/group name, date, venue, recipient, and invitation or sponsorship ask.' },
  ];

  // Map legacy DOC_TYPES group ids into clean flow categories when harvesting existing flow specs
  const LEGACY_GROUP_MAP = {
    hiring: 'flow_hr',
    workplace: 'flow_hr',
    letters: 'flow_hr',
    benefits: 'flow_hr',
    legal: 'flow_legal',
    sales: 'flow_sales',
    procurement: 'flow_procurement',
    projects: 'flow_projects',
    notices: 'flow_governance',
    finance: 'flow_finance',
    tax: 'flow_tax',
    learning: 'flow_academics',
    academics: 'flow_academics',
    health: 'flow_health',
    immigration: 'flow_immigration',
    personal: 'flow_personal',
  };

  // Curated domain lists to provide 1,000+ distinct, practical real-world flow document types
  const CURATED = {
    flow_hr: [
      'Offer Letter', 'Internship Offer Letter', 'Joining Confirmation Letter', 'Probation Confirmation Letter',
      'Probation Extension Notice', 'Promotion Letter', 'Role Transfer Letter', 'Salary Revision Letter',
      'Annual Bonus Letter', 'Relieving Letter', 'Resignation Acceptance Letter', 'Resignation Withdrawal Letter',
      'Reference Check Request', 'Employment Verification Letter', 'Job Reference Letter', 'Character Reference for Employee',
      'Warning Letter for Attendance', 'Performance Improvement Plan (PIP)', 'Show Cause Notice', 'Suspension Notice',
      'Termination Letter', 'Severance Agreement Letter', 'Exit Interview Summary', 'No Dues Clearance Request',
      'Work From Home Approval Letter', 'Hybrid Work Policy Acknowledgment', 'Shift Change Notice', 'Overtime Approval Memo',
      'Training Nomination Letter', 'Conference Travel Approval', 'Sabbatical Leave Approval', 'Maternity Leave Approval',
      'Paternity Leave Approval', 'Bereavement Leave Letter', 'Medical Leave Approval Letter', 'Unpaid Leave Approval',
      'Secondment Agreement Letter', 'Deputation Order', 'Relocation Assistance Letter', 'Housing Allowance Letter',
      'Employee Onboarding Welcome Letter', 'Manager Introduction Memo', 'Team Restructuring Announcement', 'Internal Job Posting Notice',
      'Contract Renewal Letter', 'Fixed-Term Expiry Notice', 'Retainer Engagement Letter', 'Consultant Onboarding Brief',
      'Mentor Assignment Letter', 'Apprenticeship Completion Letter', 'Staff Grievance Response Letter', 'Whistleblower Acknowledgment',
      'Disciplinary Hearing Notice', 'Appeal Outcome Letter', 'Flexible Hours Request', 'Part-Time Transition Request',
      'Job Share Proposal', 'Return to Work Plan', 'Employee Handbook Acknowledgment', 'Code of Conduct Sign-off',
      'Conflict of Interest Disclosure', 'Moonlighting Policy Request', 'Gift Disclosure Memo', 'Exit Checklist Memo',
      'Rehire Eligibility Confirmation', 'Background Verification Consent', 'Dress Code Advisory', 'Workplace Safety Brief',
    ],
    flow_legal: [
      'Mutual Non-Disclosure Agreement (NDA)', 'One-Way Confidentiality Agreement', 'Freelance Service Agreement',
      'Master Services Agreement (MSA)', 'Statement of Work (SOW)', 'Software Consulting Agreement',
      'Independent Contractor Agreement', 'Partnership Agreement', 'Joint Venture Memorandum of Understanding (MOU)',
      'Memorandum of Understanding', 'Letter of Intent (LOI)', 'Term Sheet Summary', 'Vendor Supply Agreement',
      'Distribution Agreement', 'Reseller Agreement', 'Affiliate Partner Agreement', 'Licensing Agreement',
      'Intellectual Property Assignment', 'Work-for-Hire Agreement', 'Website Terms of Service Draft', 'Privacy Policy Draft',
      'Cookie Policy Notice', 'Data Processing Addendum (DPA) Brief', 'Acceptable Use Policy', 'End-User License Summary',
      'Settlement & Release Letter', 'Cease and Desist Letter', 'Breach of Contract Notice', 'Notice to Cure Default',
      'Contract Termination Notice', 'Contract Renewal Notice', 'Contract Amendment Addendum', 'Assignment of Contract Notice',
      'Force Majeure Notice', 'Indemnity Confirmation Letter', 'Guarantee Letter', 'Personal Guarantee Release',
      'Escrow Instructions Letter', 'Power of Attorney Draft', 'Revocation of Power of Attorney', 'General Legal Notice',
      'Demand for Payment Letter', 'Final Legal Demand Notice', 'Dispute Mediation Invitation', 'Arbitration Notice Letter',
      'Trademark Cease Letter', 'Copyright Takedown Notice (DMCA)', 'Brand Usage Permission Letter', 'Image Licensing Release',
      'Model Release Agreement', 'Location Filming Release', 'Testimonial Consent Letter', 'Guest Speaker Release',
      'Beta Tester Agreement', 'Early Access Confidentiality Brief', 'Advisory Board Agreement', 'Finder Fee Agreement',
      'Commission Agreement', 'Brokerage Mandate Letter', 'Subcontractor Flow-Down Brief', 'Escrow Release Authorization',
      'Warranty Claim Notice', 'Limitation of Liability Notice', 'Compliance Undertakings Letter', 'Affidavit Draft',
    ],
    flow_governance: [
      'Board Meeting Notice', 'Board Meeting Agenda', 'Board Resolution Draft', 'Shareholder Meeting Notice',
      'Annual General Meeting (AGM) Notice', 'Extraordinary General Meeting Notice', 'Director Appointment Resolution',
      'Director Resignation Letter', 'Authorised Signatory Resolution', 'Bank Account Opening Resolution',
      'Company Seal Authorisation', 'Corporate Bylaws Summary', 'Committee Charter Document', 'Audit Committee Charter',
      'Risk Management Policy', 'Business Continuity Policy', 'Disaster Recovery Plan', 'Remote Work Policy',
      'Leave & PTO Policy', 'Expense Reimbursement Policy', 'Travel Policy', 'Procurement Approval Policy',
      'Equal Opportunity Policy', 'Anti-Harassment Policy', 'Whistleblower Policy', 'Ethics & Integrity Policy',
      'Anti-Bribery & Anti-Corruption Policy', 'Environmental Sustainability Policy', 'Diversity & Inclusion Statement',
      'Document Retention Policy', 'Records Destruction Authorization', 'Corporate Social Responsibility Report',
      'Annual Governance Statement', 'Compliance Audit Cover Memo', 'Internal Control Review Memo', 'Delegation of Authority Matrix',
      'Crisis Communication Plan', 'Office Closure Notice', 'Holiday Schedule Notice', 'Building Maintenance Notice',
      'Fire & Evacuation Drill Notice', 'Visitor Policy Notice', 'Health & Wellness Advisory', 'Executive Circular',
      'Company-Wide Townhall Memo', 'Quarterly CEO Letter', 'Leadership Transition Announcement', 'Department Reorganization Memo',
      'Policy Update Acknowledgment', 'Statutory Register Update Memo', 'Registered Office Change Notice', 'Share Transfer Approval Letter',
      'ESOP Grant Policy Brief', 'Conflict Minerals Statement', 'Modern Slavery Statement', 'Supplier Code of Conduct',
    ],
    flow_sales: [
      'Business Proposal', 'Client Project Proposal', 'Software Development Proposal', 'Design Agency Proposal',
      'Marketing Retainer Proposal', 'SEO & Growth Proposal', 'Consulting Engagement Proposal', 'Enterprise Pitch Summary',
      'Executive Sales Summary', 'Request for Proposal (RFP) Cover Letter', 'RFP Response Executive Brief', 'Tender Submission Cover Letter',
      'Bid Qualification Letter', 'Capability Statement', 'Company Profile Document', 'Case Study Write-up',
      'Client Onboarding Welcome Brief', 'Kickoff Meeting Summary', 'Account Handover Memo', 'Quarterly Business Review (QBR) Report',
      'Annual Account Review', 'Upsell & Expansion Proposal', 'Contract Renewal Proposal', 'Pricing Adjustment Notice',
      'Discount Approval Memo', 'Refund Approval Letter', 'Credit Extension Letter', 'Customer Apology Letter',
      'Service Outage Apology & Credit Note Letter', 'Customer Feedback Follow-up', 'Referral Request Email/Letter',
      'Testimonial Request Letter', 'Partner Onboarding Guide', 'Channel Sales Agreement Brief', 'Co-Marketing Proposal',
      'Sponsorship Pitch Deck Narrative', 'Exhibition Follow-up Letter', 'Cold Outreach Intro Letter', 'Warm Referral Intro Email',
      'Executive Meeting Request', 'Demo Follow-up Summary', 'Pilot Program Proposal', 'Proof of Concept (POC) Plan',
      'Service Level Agreement (SLA) Summary', 'Warranty Coverage Letter', 'Product Recall Customer Notice', 'End-of-Life Product Notice',
      'Subscription Cancellation Confirmation', 'Win-Back Customer Letter', 'VIP Account Welcome Letter', 'Trade Credit Application Cover',
    ],
    flow_marketing: [
      'Press Release', 'Product Launch Press Release', 'Partnership Press Release', 'Funding Announcement Press Release',
      'Executive Hire Press Release', 'Award Win Announcement', 'Event Recap Blog Article', 'Media Kit Overview',
      'Brand Messaging Guide', 'Positioning Statement Document', 'Go-To-Market (GTM) Plan', 'Campaign Brief',
      'Creative Brief', 'Influencer Collaboration Brief', 'Brand Ambassador Proposal', 'Newsletter Editorial',
      'Monthly Customer Digest', 'Product Update Changelog', 'Release Notes Summary', 'Customer Advisory Board Invite',
      'Webinar Invitation Copy', 'Podcast Guest Invitation', 'Keynote Speaking Pitch', 'Editorial Op-Ed Draft',
      'Thought Leadership Article', 'Whitepaper Outline & Draft', 'Industry Trend Report', 'Survey Results Report',
      'Annual Impact Review', 'Rebrand Announcement Letter', 'Crisis PR Holding Statement', 'Public Clarification Statement',
      'Sponsorship Deck Narrative', 'Trade Show Exhibitor Brief', 'Booth Staff Briefing Memo', 'Agency RFP Brief',
      'Video Script Brief', 'Product Demo Script', 'Testimonial Interview Questions', 'Customer Story Draft',
      'Social Media Policy', 'Community Guidelines Document', 'Contest Rules & Notice', 'Giveaway Terms Summary',
    ],
    flow_procurement: [
      'Request for Quotation (RFQ) Letter', 'Request for Information (RFI)', 'Vendor Onboarding Welcome Letter',
      'Vendor Empanelment Confirmation', 'Vendor Evaluation Report', 'Supplier Performance Review', 'Corrective Action Request (CAR) to Vendor',
      'Vendor Non-Conformance Notice', 'Shipment Delay Inquiry Letter', 'Short Shipment Claim Letter', 'Damaged Goods Notice',
      'Goods Rejection Letter', 'Return Material Authorization (RMA) Request', 'Purchase Order Cover Letter', 'Blanket Order Amendment Letter',
      'Delivery Schedule Change Request', 'Warehouse Receiving Discrepancy Report', 'Customs Clearance Authorization',
      'Freight Forwarder Instruction Letter', 'Bill of Lading Amendment Request', 'Import/Export Undertaking Letter',
      'Letter of Credit Cover Request', 'Rate Card Negotiation Proposal', 'Volume Rebate Claim Letter', 'Vendor Termination Notice',
      'Tender Award Notification', 'Unsuccessful Bidder Regret Letter', 'Subcontractor Qualification Report', 'Factory Audit Summary',
      'Quality Inspection Report', 'Packing List Cover Memo', 'Inventory Write-Off Approval Memo', 'Scrap Disposal Authorization',
      'Fleet Maintenance Log Memo', 'Fuel Card Policy Memo', 'Courier Authorization Letter', 'Gate Pass Request',
      'Material Transfer Note Cover', 'Tool Loan Agreement', 'Equipment Calibration Notice', 'Spare Parts Procurement Brief',
    ],
    flow_projects: [
      'Project Charter', 'Project Initiation Document (PID)', 'Project Scope Statement', 'Work Breakdown Narrative',
      'Project Kickoff Notice', 'Weekly Project Status Report', 'Monthly Steering Committee Report', 'Executive Dashboard Narrative',
      'Milestone Sign-Off Request', 'UAT Sign-Off Letter', 'Go-Live Readiness Memo', 'Deployment Release Plan',
      'Change Request (CR) Form Narrative', 'Scope Creep Escalation Memo', 'Risk Assessment Report', 'Issue Escalation Notice',
      'Root Cause Analysis (RCA) Report', 'Post-Mortem Incident Review', 'Lessons Learned Document', 'Project Closure Report',
      'Project Handover Document', 'Operations Runbook', 'Standard Operating Procedure (SOP)', 'Process Improvement Proposal',
      'Meeting Agenda', 'Meeting Minutes (MoM)', 'Board Minutes', 'Standup Notes Summary', 'Sprint Review Summary',
      'Sprint Retrospective Summary', 'Action Item Tracker Narrative', 'Decision Log Entry', 'Resource Allocation Request',
      'Budget Variance Explanation Memo', 'Vendor Deliverable Acceptance', 'Site Visit Report', 'Field Inspection Report',
      'Safety Walk Audit Report', 'Capacity Planning Memo', 'QA Test Summary Report', 'Accessibility Audit Report',
      'Onboarding SOP for Operations', 'Facility Readiness Checklist Brief', 'Office Move Plan', 'Shift Handover Log',
    ],
    flow_it: [
      'Software Architecture Proposal', 'Technical Design Document (TDD)', 'System Requirements Specification',
      'API Integration Guide', 'Webhook Specification Brief', 'Database Migration Plan', 'Cloud Cost Optimization Report',
      'Security Incident Report', 'Data Breach Notification Draft', 'Vulnerability Disclosure Response', 'Penetration Test Executive Summary',
      'SOC 2 Readiness Summary', 'Access Control Policy', 'Password & MFA Policy', 'BYOD Security Policy',
      'Acceptable AI Usage Policy', 'Open Source License Review', 'Software Procurement Justification', 'SaaS Vendor Security Review',
      'IT Helpdesk Escalation Memo', 'Scheduled Downtime Notice', 'Emergency Maintenance Advisory', 'Hardware Asset Assignment',
      'Laptop Return Notice', 'Software Decommission Notice', 'Backup & Restore Verification Report', 'Disaster Recovery Drill Report',
      'Service Transition Plan', 'Release Readiness Review', 'Code Review Guidelines', 'Engineering Onboarding Guide',
      'On-Call Rotation Policy', 'SLA Performance Report', 'Firewall Change Request', 'VPN Access Request',
      'Admin Privilege Justification', 'System Decommissioning Report', 'SSL Certificate Renewal Memo', 'Domain Transfer Authorization',
    ],
    flow_finance: [
      'Bank Account Signatory Change Letter', 'Bank Reference Request', 'Check Stop Payment Request', 'Wire Transfer Recall Request',
      'Foreign Remittance Purpose Letter', 'Credit Facility Application Cover', 'Overdraft Renewal Request', 'Loan Closure Confirmation Request',
      'No Objection Certificate Request (Bank)', 'EMI Moratorium Request', 'Payment Plan Proposal', 'Overdue Payment Reminder (Friendly)',
      'Second Overdue Payment Notice', 'Final Payment Demand Letter', 'Invoice Dispute Resolution Letter', 'Credit Note Explanation Letter',
      'Debit Note Cover Letter', 'Vendor Payment Remittance Advice', 'Account Reconciliation Statement Note', 'Audit Confirmation Letter',
      'Statutory Auditor Appointment Letter', 'Management Representation Letter', 'Internal Audit Findings Report', 'Expense Policy Exception Request',
      'Petty Cash Policy Memo', 'Quarterly Financial Summary', 'Annual Financial Review Narrative', 'Budget Request Proposal',
      'Capital Expenditure (CapEx) Justification', 'Cost Reduction Plan', 'Cash Flow Forecast Memo', 'Treasury Investment Policy',
      'FX Hedging Summary Memo', 'Insurance Claim Covering Letter', 'Fidelity Bond Claim Letter', 'Escrow Release Letter',
      'Guarantee Invocation Notice', 'Balance Confirmation Request', 'Bad Debt Write-Off Approval', 'Dividend Declaration Notice',
    ],
    flow_tax: [
      'Tax Filing Cover Letter', 'Tax Return Rectification Request', 'Tax Refund Status Follow-up', 'Tax Residency Certificate Request',
      'Tax Agent Authorization Letter', 'Income Tax Explanation Reply', 'GST Registration Cancellation Cover', 'GST Amendment Request Letter',
      'Input Tax Credit (ITC) Reconciliation Note', 'Withholding Tax Exemption Request', 'Form 15G/15H Cover Letter', 'Advance Tax Calculation Memo',
      'Foreign Income Disclosure Note', 'Transfer Pricing Summary Brief', 'Property Tax Assessment Objection', 'Municipal Tax Exemption Request',
      'Tax Audit Extension Request', 'Voluntary Disclosure Cover Letter', 'Penalty Waiver Request Letter', 'Installment Payment Agreement Request',
      'Charitable Donation Tax Receipt Letter', 'R&D Tax Credit Narrative', 'Capital Gains Summary Statement', 'Rental Income Tax Summary',
      'Business Expense Deduction Schedule Note', 'Payroll Statutory Compliance Summary', 'E-Way Bill Explanation Letter', 'Customs Duty Protest Letter',
    ],
    flow_realestate: [
      'Residential Lease Agreement', 'Commercial Lease Agreement', 'Leave and License Agreement', 'Lease Renewal Request',
      'Lease Extension Addendum', 'Rent Increase Notice', 'Rent Reduction Request', 'Notice to Vacate Property',
      'Tenant Move-In Inspection Report', 'Tenant Move-Out Inspection Report', 'Security Deposit Return Statement', 'Security Deposit Deduction Notice',
      'Late Rent Payment Notice', 'Maintenance & Repair Request to Landlord', 'Right of Entry Notice', 'Property Management Proposal',
      'Letter of Intent to Lease', 'Sublease Consent Request', 'Roommate Co-Tenancy Agreement', 'Parking Space Allocation Notice',
      'HOA Architectural Approval Request', 'HOA Complaint Letter', 'Property Offer Cover Letter', 'Mortgage Approval Explanation Letter',
      'No Objection Letter from Landlord', 'Address Proof Letter from Landlord', 'Utility Transfer Request', 'Eviction Cure Notice',
      'Commercial Fit-Out Approval Request', 'Property Tax Appeal Letter', 'Easement Permission Letter', 'Neighbor Boundary Agreement',
    ],
    flow_academics: [
      'Student Leave Application', 'Medical Leave Letter for College', 'Exam Re-evaluation Request', 'Transcript Request Letter',
      'Migration Certificate Request', 'Duplicate Marksheet Application', 'Scholarship Application Essay/Letter', 'Fellowship Recommendation Letter',
      'University Recommendation Letter', 'Statement of Purpose (SOP)', 'Academic Motivation Letter', 'Research Grant Proposal',
      'Research Paper Abstract & Summary', 'Thesis Submission Cover Letter', 'Literature Review Draft', 'Lab Report Narrative',
      'Ethics Board Approval Request', 'Conference Paper Submission Cover', 'Visiting Scholar Invitation', 'Sabbatical Research Proposal',
      'Course Exemption Request', 'Credit Transfer Petition', 'Internship Approval Request from College', 'Industrial Visit Permission Letter',
      'Library Clearance Request', 'Hostel Accommodation Request', 'Hostel Vacating Notice', 'Fee Installment Request Letter',
      'Fee Refund Application', 'Parent-Teacher Meeting Notice', 'School Transfer Request', 'Principal Appreciation Letter',
      'Student Conduct Explanation Letter', 'Disciplinary Appeal Letter', 'Academic Probation Appeal', 'Syllabus Proposal Document',
    ],
    flow_health: [
      'Medical Leave Request Letter', 'Health Insurance Claim Cover Letter', 'Pre-Authorization Request Note', 'Insurance Appeal Letter',
      'Medical Records Request (HIPAA/Patient)', 'Referral Letter to Specialist', 'Patient Consent & Disclosure Summary',
      'Clinic Appointment Confirmation Note', 'Vaccination Exemption / Verification Letter', 'Disability Accommodation Request',
      'Ergonomic Workspace Request', 'Return to Duty Medical Clearance Cover', 'Hospital Billing Dispute Letter', 'Financial Hardship Medical Bill Request',
      'Clinical Trial Information Brief', 'Wellness Program Proposal', 'Workplace Mental Health Policy', 'First Aid Incident Report',
      'Occupational Health Assessment Brief', 'Sick Child School Excuse Note', 'Caregiver Leave Request', 'Pharmacy Prior Authorization Note',
    ],
    flow_immigration: [
      'Tourist Visa Cover Letter', 'Student Visa Cover Letter', 'Work Visa Sponsorship Letter', 'Business Visa Invitation Letter',
      'Family Visit Invitation Letter', 'Conference Visa Invitation Letter', 'Transit Visa Explanation Letter', 'Visa Reapplication Cover Letter',
      'Visa Refusal Appeal Letter', 'Employer No Objection Letter for Travel', 'School No Objection Letter for Travel', 'Sponsor Financial Support Letter',
      'Affidavit of Support Draft', 'Travel Itinerary Summary', 'Flight & Hotel Justification Note', 'Return Intent & Home Ties Statement',
      'Relocation & Secondment Letter', 'Embassy Appointment Reschedule Request', 'Passport Renewal Cover Letter', 'Lost Passport Explanation Letter',
      'Emergency Travel Request', 'Dual Citizenship Declaration Note', 'Dependent Visa Cover Letter', 'Nomad Visa Income Statement',
    ],
    flow_civic: [
      'Railway Parcel Authorisation Letter', 'Railway Complaint Letter', 'Railway Ticket Refund Request', 'Railway Lost Luggage Report',
      'Station Master Permission Request', 'Postal Parcel Collection Authorisation', 'Passport Office Grievance Letter', 'RTO Ownership Transfer Cover',
      'RTO NOC Request Letter', 'Driving Licence Address Change Application', 'Municipal Water Connection Request', 'Street Light Repair Complaint',
      'Waste Collection Complaint Letter', 'Road Repair Petition', 'Noise Pollution Complaint', 'Right to Information (RTI) Application',
      'FOIA Information Request', 'Police Verification Cover Letter', 'Lost Document Police Report Request', 'Utility Bill Dispute Letter',
      'Electricity Load Enhancement Request', 'Internet Service Cancellation Letter', 'Telecom Number Porting Issue Complaint', 'Bank Ombudsman Complaint Letter',
      'Consumer Forum Complaint Draft', 'Insurance Ombudsman Complaint', 'Airline Baggage Claim Letter', 'Flight Delay Compensation Claim',
      'Toll Dispute Letter', 'Parking Fine Appeal Letter', 'Traffic Citation Dispute Letter', 'Voter Registration Correction Request',
    ],
    flow_personal: [
      'Thank You Letter', 'Formal Apology Letter', 'Condolence Letter', 'Congratulations Letter', 'Farewell Message to Colleague',
      'Recommendation Letter for Friend', 'Character Certificate Request', 'Name Change Explanation Letter', 'Address Change Notification',
      'Wedding Guest Invitation Letter', 'Family Event Announcement', 'Neighbor Introduction Note', 'House Sitting Instructions',
      'Pet Sitting Instructions', 'Gift Receipt Note', 'Personal Loan Agreement Between Friends', 'Personal IOU / Promissory Note',
      'Vehicle Sale Agreement', 'Vehicle Handover Receipt Note', 'Shared Expense Settlement Note', 'Donation Acknowledgement Note',
      'Volunteer Application Cover Letter', 'Community Petition Letter', 'Club Membership Application', 'Membership Cancellation Letter',
      'Subscription Termination Letter', 'Warranty Service Request', 'Store Return Exception Request', 'Landlord Character Reference',
    ],
    flow_startups: [
      'Startup Business Plan', 'One-Page Executive Summary', 'Investor Update Email/Memo', 'Monthly Investor Metrics Report',
      'Pre-Seed Pitch Narrative', 'Seed Round Data Room Cover', 'SAFE Note Cover Letter', 'Bridge Financing Proposal',
      'Co-Founder Agreement Brief', 'Equity Vesting Schedule Memo', 'Option Pool Expansion Justification', 'Advisor Agreement Brief',
      'Customer Discovery Interview Guide', 'Product Roadmap Narrative', 'PRD (Product Requirements Document)', 'Feature Launch Brief',
      'Pricing Strategy Memo', 'Competitor Analysis Report', 'Unit Economics Summary', 'Burn Rate & Runway Memo',
      'Pivot Rationale Memo', 'Acquisition Due Diligence Checklist Narrative', 'Accelerator Application Essay', 'Grant Funding Narrative',
      'Hackathon Submission Write-up', 'Beta Waitlist Welcome Letter', 'Founder Welcome Letter to Early Users', 'Shut-Down / Sunset Notice to Users',
    ],
    flow_events: [
      'Event Proposal', 'Conference Agenda & Schedule', 'Event Sponsorship Proposal', 'Exhibitor Prospectus',
      'Speaker Invitation Letter', 'VIP Guest Invitation', 'Keynote Confirmation Letter', 'Panelist Briefing Document',
      'Volunteer Coordination Brief', 'Event Safety & Crowd Plan', 'Venue Booking Request Letter', 'Catering Requirements Brief',
      'AV & Stage Technical Rider', 'Post-Event Thank You Letter', 'Event Feedback Survey Cover', 'Charity Fundraising Appeal',
      'Annual Donor Impact Letter', 'Major Gift Proposal', 'Grant Cover Letter', 'Grant Progress Report',
      'Board Member Welcome Packet', 'Annual Gala Program Narrative', 'Workshop Curriculum Outline', 'Bootcamp Syllabus Brief',
      'Hackathon Rules & Judging Criteria', 'Award Nomination Letter', 'Scholarship Fund Announcement', 'Community Cleanup Notice',
    ],
  };

  // Combinatorial real-world templates for breadth without synthetic nonsense:
  // Each pair generates genuine, realistic domain document names across specialized scenarios
  const EXTRA_PACKS = [
    {
      group: 'flow_hr',
      prefixList: [
        ['Internship', 'onboarding', 'intern'],
        ['Apprenticeship', 'apprenticeship', 'apprentice'],
        ['Remote Employee', 'remote worker', 'remote staff'],
        ['Executive', 'leadership', 'executive'],
        ['Contract Staff', 'contractor', 'fixed-term contractor'],
        ['Sales Team', 'sales representative', 'account executive'],
        ['Engineering', 'engineer', 'technical staff'],
        ['Part-Time', 'part-time staff', 'part-time role'],
      ],
      suffixList: [
        'Offer Acceptance Letter',
        'Role Expectations Brief',
        'Quarterly Performance Review',
        'Goal Setting & OKR Summary',
        'Bonus Eligibility Confirmation',
        'Equipment Issuance Acknowledgment',
        'Travel Authorization Memo',
        'Training Completion Notice',
        'Renewal Terms Proposal',
        'Offboarding Instructions',
      ],
    },
    {
      group: 'flow_legal',
      prefixList: [
        ['SaaS', 'software subscription'],
        ['Consulting', 'advisory engagement'],
        ['Design', 'creative work'],
        ['Manufacturing', 'production supply'],
        ['Marketing', 'marketing campaign'],
        ['Logistics', 'freight & delivery'],
        ['Healthcare Clinic', 'clinical vendor'],
        ['Real Estate', 'property service'],
      ],
      suffixList: [
        'Compliance Addendum',
        'Confidentiality Undertaking',
        'Service Scope Amendment',
        'Renewal & Pricing Addendum',
        'Termination & Handover Notice',
        'Audit Rights Notice',
        'Data Protection Notice',
        'Liability Cap Clarification',
      ],
    },
    {
      group: 'flow_projects',
      prefixList: [
        ['Q1', 'first quarter'],
        ['Q2', 'second quarter'],
        ['Q3', 'third quarter'],
        ['Q4', 'fourth quarter'],
        ['Annual', 'yearly'],
        ['Monthly', 'monthly'],
        ['Product', 'product'],
        ['Operations', 'operations'],
        ['Customer Support', 'support'],
        ['Infrastructure', 'infrastructure'],
      ],
      suffixList: [
        'Status Report',
        'KPI Performance Summary',
        'Risk & Mitigation Brief',
        'Roadmap Review Memo',
        'Budget & Spend Review',
        'Retrospective Summary',
        'Action Plan',
        'Executive Briefing',
        'Compliance Checklist Summary',
      ],
    },
    {
      group: 'flow_sales',
      prefixList: [
        ['Enterprise', 'enterprise client'],
        ['SMB', 'small business'],
        ['Government', 'public sector'],
        ['Education', 'school/university'],
        ['Healthcare', 'hospital/clinic'],
        ['Retail', 'retail partner'],
        ['Fintech', 'financial institution'],
      ],
      suffixList: [
        'Onboarding Plan',
        'Implementation Proposal',
        'Security Questionnaire Cover',
        'Renewal Business Case',
        'Executive Sponsor Letter',
        'Annual Value Summary',
        'SLA Commitment Letter',
        'Partnership Launch Brief',
      ],
    },
    {
      group: 'flow_civic',
      prefixList: [
        ['Railway Parcel', 'parcel office'],
        ['Municipal Corporation', 'municipal office'],
        ['Electricity Board', 'power utility'],
        ['Water Supply Board', 'water authority'],
        ['Regional Transport (RTO)', 'transport authority'],
        ['Postal Service', 'postmaster'],
        ['Telecom Provider', 'telecom operator'],
        ['Bank Branch', 'branch manager'],
      ],
      suffixList: [
        'Formal Request Letter',
        'Authorisation Letter',
        'Service Complaint Letter',
        'Account Update Request',
        'Billing Dispute Letter',
        'Follow-Up Reminder Letter',
        'Inspection Request Letter',
        'No Objection Request',
      ],
    },
    {
      group: 'flow_academics',
      prefixList: [
        ['Undergraduate', 'undergraduate programme'],
        ['Postgraduate', 'graduate programme'],
        ['Doctoral (PhD)', 'doctoral research'],
        ['High School', 'high school'],
        ['Online Course', 'online programme'],
        ['Lab Research', 'laboratory research'],
      ],
      suffixList: [
        'Recommendation Request',
        'Study Plan Statement',
        'Extension Request Letter',
        'Attendance Condonation Application',
        'Project Approval Proposal',
        'Supervisor Consent Letter',
        'Scholarship Renewal Letter',
        'Department Clearance Letter',
      ],
    },
    {
      group: 'flow_finance',
      prefixList: [
        ['Vendor', 'vendor account'],
        ['Customer', 'customer account'],
        ['Corporate Card', 'corporate expense card'],
        ['Payroll', 'payroll disbursement'],
        ['Treasury', 'treasury operations'],
        ['Branch', 'branch office'],
      ],
      suffixList: [
        'Balance Reconciliation Note',
        'Audit Response Memo',
        'Payment Authorization Letter',
        'Dispute Explanation Note',
        'Limit Increase Request',
        'Monthly Variance Report',
        'Compliance Sign-Off Memo',
      ],
    },
    {
      group: 'flow_realestate',
      prefixList: [
        ['Apartment', 'residential unit'],
        ['Villa / House', 'house'],
        ['Office Space', 'commercial office'],
        ['Retail Shop', 'retail shop'],
        ['Warehouse', 'warehouse unit'],
        ['Co-Working Desk', 'coworking space'],
      ],
      suffixList: [
        'Handover Letter',
        'Maintenance Notice',
        'Renewal Proposal',
        'Security Deposit Summary',
        'Entry & Inspection Notice',
        'Rules & Occupancy Brief',
        'Sublet Authorization Letter',
      ],
    },
  ];

  const items = [];
  const seenTitles = new Set();
  const seenIds = new Set();

  function slugify(str) {
    return String(str || '').toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 64);
  }

  function addItem(entry) {
    const title = String(entry.title || '').trim();
    if (!title) return;
    const norm = title.toLowerCase();
    if (seenTitles.has(norm)) return;
    seenTitles.add(norm);
    let id = slugify(entry.id || title) || `flow_${items.length + 1}`;
    while (seenIds.has(id)) id = `${id}_${items.length + 1}`;
    seenIds.add(id);
    const cat = FLOW_CATEGORIES.find((c) => c.id === entry.group) || FLOW_CATEGORIES[0];
    items.push({
      id,
      title,
      group: cat.id,
      groupLabel: cat.label,
      desc: entry.desc || `Flow document · ${cat.hint}`,
      guidance: entry.guidance || cat.hint,
    });
  }

  // 1. Curated core titles first (cleanest human wording)
  Object.keys(CURATED).forEach((groupId) => {
    const cat = FLOW_CATEGORIES.find((c) => c.id === groupId);
    CURATED[groupId].forEach((title) => {
      addItem({
        title,
        group: groupId,
        desc: `Flow document · ${cat ? cat.hint : 'Describe recipient, purpose, and key details in AI chat.'}`,
        guidance: cat ? cat.hint : '',
      });
    });
  });

  // 2. Harvest any remaining flow templates (layout letter/memo) from existing catalogue files
  if (typeof DOC_TYPES !== 'undefined') {
    Object.keys(DOC_TYPES).forEach((k) => {
      const def = DOC_TYPES[k];
      if (!def || (def.layout !== 'letter' && def.layout !== 'memo')) return;
      const mappedGroup = LEGACY_GROUP_MAP[def.group] || 'flow_personal';
      addItem({
        id: k,
        title: def.label,
        group: mappedGroup,
        desc: def.desc ? `${def.desc} Describe your details in AI chat to generate.` : undefined,
      });
    });
  }

  // 3. Domain-specific scenario packs (clean combinations reaching 1,000+ unique flow documents)
  EXTRA_PACKS.forEach((pack) => {
    const cat = FLOW_CATEGORIES.find((c) => c.id === pack.group);
    pack.prefixList.forEach(([prefixLabel, contextHint]) => {
      pack.suffixList.forEach((suffixLabel) => {
        const title = `${prefixLabel} ${suffixLabel}`;
        addItem({
          title,
          group: pack.group,
          desc: `Flow document for ${contextHint} · ${cat ? cat.hint : 'Share details in AI chat.'}`,
          guidance: cat ? cat.hint : '',
        });
      });
    });
  });

  // 4. Industry × Document-type briefs (contracts, proposals, reports, notices, SOPs, plans)
  const INDUSTRIES = [
    'Retail', 'E-Commerce', 'Healthcare', 'Education', 'Manufacturing', 'Logistics',
    'Construction', 'Hospitality', 'Real Estate', 'Banking', 'Insurance', 'Telecom',
    'Media', 'Software', 'Energy', 'Agriculture', 'Travel', 'Consulting',
  ];
  const INDUSTRY_DOC_TYPES = [
    'Client Service Proposal',
    'Operations Policy Document',
    'Quarterly Compliance Report',
    'Vendor Service Agreement',
    'Incident Escalation Letter',
    'Annual Business Plan',
    'Staff Safety Guidelines',
    'Customer Onboarding Letter',
    'Audit Preparation Checklist Memo',
    'Partnership Memorandum',
  ];
  INDUSTRIES.forEach((ind) => {
    INDUSTRY_DOC_TYPES.forEach((docKind) => {
      addItem({
        title: `${ind} ${docKind}`,
        group: docKind.includes('Proposal') || docKind.includes('Onboarding') ? 'flow_sales'
          : docKind.includes('Agreement') || docKind.includes('Memorandum') ? 'flow_legal'
          : docKind.includes('Policy') || docKind.includes('Safety') ? 'flow_governance'
          : docKind.includes('Business Plan') ? 'flow_startups'
          : 'flow_projects',
        desc: `Flow document tailored for ${ind.toLowerCase()} · Share organisation, recipient, scope, and dates in AI chat.`,
      });
    });
  });

  const byGroup = {};
  FLOW_CATEGORIES.forEach((c) => { byGroup[c.id] = []; });
  items.forEach((it) => {
    if (!byGroup[it.group]) byGroup[it.group] = [];
    byGroup[it.group].push(it);
  });

  window.QDFlowCatalog = {
    categories: FLOW_CATEGORIES.filter((c) => (byGroup[c.id] || []).length > 0),
    items,
    byGroup,
    count: items.length,
    get(id) { return items.find((x) => x.id === id) || null; },
  };
})();
