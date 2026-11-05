/* ============================================================
   QuickDoc tools — official form registry
   Forms, portals and appointment pages that QuickDoc links to
   but cannot generate. Shared by the browser and the VPS seed
   script so the catalogue and the database start in sync.
   ============================================================ */
(function (root) {
  'use strict';

  const FORMS = {
    'passport-in': {
      label: 'Passport application or renewal',
      authority: 'Passport Seva, Ministry of External Affairs (India)',
      url: 'https://www.passportindia.gov.in/AppOnlineProject/welcomeLink',
      jurisdiction: 'IN',
      category: 'application',
      notes: 'Apply, renew or reissue a passport on the official Passport Seva portal. QuickDoc prepares the covering letter only.',
      sourceUrl: 'https://www.passportindia.gov.in/AppOnlineProject/welcomeLink',
      links: [
        { label: 'Passport Seva', url: 'https://www.passportindia.gov.in/AppOnlineProject/welcomeLink' },
        { label: 'MEA passport services', url: 'https://www.mea.gov.in/passport.htm' },
      ],
    },
    'pcc-in': {
      label: 'Police Clearance Certificate (PCC)',
      authority: 'Passport Seva (India)',
      url: 'https://www.passportindia.gov.in/AppOnlineProject/online/pccOnlineApp',
      jurisdiction: 'IN',
      category: 'application',
      notes: 'Book a PCC appointment on Passport Seva. Many destinations also require a local police verification.',
      links: [
        { label: 'Passport Seva PCC', url: 'https://www.passportindia.gov.in/AppOnlineProject/online/pccOnlineApp' },
      ],
    },
    'birth-cert-in': {
      label: 'Birth certificate registration',
      authority: 'Registrar General of India — CRS',
      url: 'https://crsorgi.gov.in/',
      jurisdiction: 'IN',
      category: 'application',
      notes: 'Birth and death registrations run through the state civil registration portal linked from CRS.',
      links: [
        { label: 'CRS portal', url: 'https://crsorgi.gov.in/' },
      ],
    },
    'marriage-cert-in': {
      label: 'Marriage certificate registration',
      authority: 'State registrar / CRS (India)',
      url: 'https://crsorgi.gov.in/',
      jurisdiction: 'IN',
      category: 'application',
      notes: 'Marriage registration is handled by the state registrar. Use the CRS directory to find your state portal.',
      links: [
        { label: 'CRS portal', url: 'https://crsorgi.gov.in/' },
      ],
    },
    'gazette-in': {
      label: 'Name-change gazette notification',
      authority: 'Department of Publication, Government of India',
      url: 'https://egazette.gov.in/',
      jurisdiction: 'IN',
      category: 'application',
      notes: 'A name change usually needs an affidavit plus a gazette notification before passports and certificates are updated.',
      links: [
        { label: 'eGazette', url: 'https://egazette.gov.in/' },
      ],
    },
    apostille: {
      label: 'Document apostille or attestation',
      authority: 'Ministry of External Affairs (India)',
      url: 'https://www.mea.gov.in/apostille.htm',
      jurisdiction: 'IN',
      category: 'application',
      notes: 'Degrees, birth certificates and PCCs often need an MEA apostille before they are accepted abroad.',
      links: [
        { label: 'MEA apostille', url: 'https://www.mea.gov.in/apostille.htm' },
        { label: 'e-Sanad', url: 'https://esanad.nic.in/' },
      ],
    },
    'visa-application': {
      label: 'Visa application (destination government)',
      authority: 'Destination immigration authority',
      url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides.html',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Lodge the visa form on the destination government portal. Pick your country below — every link is an official government site.',
      links: [
        { label: 'Canada', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/application/application-forms-guides.html' },
        { label: 'United Kingdom', url: 'https://www.gov.uk/apply-to-come-to-the-uk' },
        { label: 'United States', url: 'https://ceac.state.gov/genniv/' },
        { label: 'Australia', url: 'https://immi.homeaffairs.gov.au/' },
        { label: 'Schengen', url: 'https://home-affairs.ec.europa.eu/policies/schengen-borders-and-visa/short-stay-visas-schengen_en' },
      ],
    },
    'student-visa-application': {
      label: 'Student visa / study permit application',
      authority: 'Destination immigration authority',
      url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Apply on the destination government portal and follow its document checklist. QuickDoc supplies the supporting letters.',
      links: [
        { label: 'Canada study permit', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html' },
        { label: 'UK Student visa', url: 'https://www.gov.uk/student-visa' },
        { label: 'USA F-1', url: 'https://travel.state.gov/content/travel/en/us-visas/study/student-visa.html' },
        { label: 'Australia Student 500', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/student-500' },
        { label: 'SEVIS I-901 fee', url: 'https://www.fmjfee.com/' },
      ],
    },
    'work-permit-application': {
      label: 'Work visa / permit application',
      authority: 'Destination immigration authority',
      url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada/permit.html',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Most work routes need an employer sponsor or job offer before the government application is filed.',
      links: [
        { label: 'Canada work permit', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/work-canada/permit.html' },
        { label: 'UK Skilled Worker', url: 'https://www.gov.uk/skilled-worker-visa' },
        { label: 'USA H-1B', url: 'https://www.uscis.gov/working-in-the-united-states/h-1b-specialty-occupations' },
        { label: 'Australia 482', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/temporary-skill-shortage-482' },
      ],
    },
    'business-visa-application': {
      label: 'Business visitor visa application',
      authority: 'Destination immigration authority',
      url: 'https://www.gov.uk/standard-visitor',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Business visitor routes cover meetings, conferences and supplier visits — paid local work usually needs a work permit.',
      links: [
        { label: 'UK Standard Visitor', url: 'https://www.gov.uk/standard-visitor' },
        { label: 'Canada business visitors', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/business-visitors.html' },
        { label: 'USA B-1', url: 'https://travel.state.gov/content/travel/en/us-visas/tourism-visit/business.html' },
        { label: 'Australia Visitor 600', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/visitor-600' },
      ],
    },
    'family-visa-application': {
      label: 'Family / dependent visa application',
      authority: 'Destination immigration authority',
      url: 'https://www.gov.uk/uk-family-visa',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Sponsorship, relationship evidence and the sponsor’s income rules are set by the destination country.',
      links: [
        { label: 'UK family visa', url: 'https://www.gov.uk/uk-family-visa' },
        { label: 'Canada family sponsorship', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/family-sponsorship.html' },
        { label: 'USA family immigration', url: 'https://travel.state.gov/content/travel/en/us-visas/immigrate/family-immigration.html' },
        { label: 'Australia partner visa', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/partner-onshore' },
      ],
    },
    'pr-application': {
      label: 'Permanent residency application',
      authority: 'Destination immigration authority',
      url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry.html',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Points tests, expression-of-interest pools and document checklists vary by country. Start with the official route.',
      links: [
        { label: 'Canada Express Entry', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/immigrate-canada/express-entry.html' },
        { label: 'UK indefinite leave', url: 'https://www.gov.uk/indefinite-leave-to-remain' },
        { label: 'USA green card', url: 'https://www.uscis.gov/green-card' },
        { label: 'Australia 189', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/skilled-independent-189' },
        { label: 'New Zealand SMC', url: 'https://www.immigration.govt.nz/new-zealand-visas/visas/visa/skilled-migrant-category-resident-visa' },
      ],
    },
    'visa-extension': {
      label: 'Visa extension or change of status',
      authority: 'Destination immigration authority',
      url: 'https://www.gov.uk/extend-visa',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Apply before the current leave expires. Overstaying can trigger re-entry bans.',
      links: [
        { label: 'UK extend visa', url: 'https://www.gov.uk/extend-visa' },
        { label: 'Canada extend stay', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/extend-stay.html' },
        { label: 'USA extend stay', url: 'https://www.uscis.gov/visit-the-united-states/extend-your-stay' },
        { label: 'Australia visa listing', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing' },
      ],
    },
    'biometrics-appointment': {
      label: 'Biometrics / visa application centre appointment',
      authority: 'VFS Global and destination visa services',
      url: 'https://visa.vfsglobal.com/',
      jurisdiction: 'MULTI',
      category: 'appointment',
      notes: 'Book the biometrics or document-submission slot only on the visa partner named by the destination government.',
      links: [
        { label: 'VFS Global', url: 'https://visa.vfsglobal.com/' },
        { label: 'Canada biometrics', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/biometrics.html' },
        { label: 'USA appointment', url: 'https://travel.state.gov/content/travel/en/us-visas/visa-information-resources/visa-appointment.html' },
      ],
    },
    'eta-travel': {
      label: 'Electronic travel authorisation (eTA / ESTA)',
      authority: 'Destination border agency',
      url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/eta.html',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Visa-exempt travellers may still need an electronic authorisation before boarding. Apply only on the government site.',
      links: [
        { label: 'Canada eTA', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/eta.html' },
        { label: 'US ESTA', url: 'https://esta.cbp.dhs.gov/' },
        { label: 'UK ETA', url: 'https://www.gov.uk/guidance/apply-for-an-electronic-travel-authorisation-eta' },
        { label: 'Australia ETA 601', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/electronic-travel-authority-601' },
      ],
    },
    'medical-exam': {
      label: 'Approved medical examination',
      authority: 'Destination panel physician network',
      url: 'https://secure.cic.gc.ca/pp-approved-medical-exam/',
      jurisdiction: 'MULTI',
      category: 'guidance',
      notes: 'Immigration medicals must be done by an approved panel physician in your country.',
      links: [
        { label: 'Canada panel physicians', url: 'https://secure.cic.gc.ca/pp-approved-medical-exam/' },
        { label: 'UK TB test', url: 'https://www.gov.uk/tb-test-visa' },
        { label: 'Australia health exams', url: 'https://immi.homeaffairs.gov.au/help-support/meeting-our-requirements/health/undergo-health-examinations' },
      ],
    },
    'residence-permit': {
      label: 'Residence permit registration',
      authority: 'Destination residence authority',
      url: 'https://www.make-it-in-germany.com/en/visa-residence/residence-permit',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Register your address and apply for a residence permit within the deadline set on arrival.',
      links: [
        { label: 'Germany residence', url: 'https://www.make-it-in-germany.com/en/visa-residence/residence-permit' },
        { label: 'UAE residence visas', url: 'https://u.ae/en/information-and-services/visa-and-emirates-id/residence-visas' },
        { label: 'Singapore ICA reside', url: 'https://www.ica.gov.sg/reside' },
        { label: 'Canada PR card', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/permanent-residents/pr-card.html' },
      ],
    },
    'customs-declaration': {
      label: 'Customs and goods declaration',
      authority: 'Destination customs authority',
      url: 'https://www.cbic.gov.in/entities/customs',
      jurisdiction: 'MULTI',
      category: 'guidance',
      notes: 'Declare cash, medicines, food and household goods at the border. Keep receipts for anything you are carrying for someone else.',
      links: [
        { label: 'India Customs', url: 'https://www.cbic.gov.in/entities/customs' },
        { label: 'Canada CBSA', url: 'https://www.cbsa-asfc.gc.ca/travel-voyage/declare-eng.html' },
        { label: 'UK personal goods', url: 'https://www.gov.uk/bringing-goods-into-uk-personal-use' },
        { label: 'Australia ABF', url: 'https://www.abf.gov.au/entering-and-leaving-australia/can-you-bring-it-in' },
      ],
    },
    'arrival-card': {
      label: 'Arrival card / pre-arrival registration',
      authority: 'Destination immigration authority',
      url: 'https://eservices.ica.gov.sg/sgarrivalcard/',
      jurisdiction: 'MULTI',
      category: 'application',
      notes: 'Some countries require an electronic arrival card before landing. Fill it in the official app or portal.',
      links: [
        { label: 'Singapore SGAC', url: 'https://eservices.ica.gov.sg/sgarrivalcard/' },
        { label: 'Thailand TDAC', url: 'https://tdac.immigration.go.th/' },
        { label: 'Japan Visit Japan Web', url: 'https://services.digital.go.jp/en/visit-japan-web/' },
        { label: 'Malaysia MDAC', url: 'https://imigresen-online.imi.gov.my/mdac/main' },
      ],
    },
    'minor-travel-rules': {
      label: 'Rules for minors travelling',
      authority: 'Destination immigration authority',
      url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/minor-children-travelling-canada.html',
      jurisdiction: 'MULTI',
      category: 'guidance',
      notes: 'A child travelling with one parent, a guardian or alone usually needs consent letters and sometimes a notarised affidavit.',
      links: [
        { label: 'Canada minors', url: 'https://www.canada.ca/en/immigration-refugees-citizenship/services/visit-canada/minor-children-travelling-canada.html' },
        { label: 'UK under 18', url: 'https://www.gov.uk/standard-visitor/if-youre-under-18' },
        { label: 'Australia Visitor 600', url: 'https://immi.homeaffairs.gov.au/visas/getting-a-visa/visa-listing/visitor-600' },
      ],
    },
  };

  /* Ordered form ids for each guided set. */
  const SET_FORMS = {
    'immigration/student-visa': ['student-visa-application', 'passport-in', 'biometrics-appointment', 'medical-exam', 'apostille'],
    'immigration/work-visa': ['work-permit-application', 'passport-in', 'pcc-in', 'medical-exam', 'biometrics-appointment'],
    'immigration/business-visa': ['business-visa-application', 'passport-in', 'biometrics-appointment', 'eta-travel'],
    'immigration/family-visa': ['family-visa-application', 'passport-in', 'medical-exam', 'biometrics-appointment'],
    'immigration/pr': ['pr-application', 'passport-in', 'pcc-in', 'medical-exam', 'apostille'],
    'immigration/extensions': ['visa-extension', 'passport-in'],
    'immigration/passport': ['passport-in', 'pcc-in', 'birth-cert-in', 'marriage-cert-in', 'gazette-in', 'apostille'],
    'travel/leisure': ['visa-application', 'passport-in', 'eta-travel', 'arrival-card'],
    'travel/family-visit': ['visa-application', 'passport-in', 'eta-travel'],
    'travel/first-week': ['residence-permit', 'arrival-card', 'customs-declaration'],
    'travel/minor-travel': ['passport-in', 'minor-travel-rules', 'eta-travel'],
    'travel/relocation': ['residence-permit', 'customs-declaration', 'medical-exam'],
  };

  root.QD_OFFICIAL_FORMS = FORMS;
  root.QD_SET_FORMS = SET_FORMS;

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { FORMS, SET_FORMS };
  }
})(typeof window !== 'undefined' ? window : globalThis);
