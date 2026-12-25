'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pool, query, withTransaction } = require('./db');
const { FORMS, SET_FORMS } = require('../js/catalog/official-forms');

const checksum = (label, url) => crypto.createHash('sha256').update(`${label}\n${url}`).digest('hex');

const AGENCY_BY_HOST = {
  'passportindia.gov.in': 'Passport Seva (India)',
  'mea.gov.in': 'Ministry of External Affairs (India)',
  'crsorgi.gov.in': 'Registrar General of India',
  'egazette.gov.in': 'Department of Publication (India)',
  'esanad.nic.in': 'MEA e-Sanad',
  'canada.ca': 'Government of Canada — IRCC',
  'cic.gc.ca': 'Government of Canada — IRCC',
  'gov.uk': 'GOV.UK',
  'ceac.state.gov': 'US Department of State',
  'travel.state.gov': 'US Department of State',
  'uscis.gov': 'US Citizenship and Immigration Services',
  'fmjfee.com': 'SEVP (US)',
  'esta.cbp.dhs.gov': 'US Customs and Border Protection',
  'immi.homeaffairs.gov.au': 'Australian Department of Home Affairs',
  'home-affairs.ec.europa.eu': 'European Commission',
  'visa.vfsglobal.com': 'VFS Global',
  'make-it-in-germany.com': 'Federal Government of Germany',
  'u.ae': 'UAE Government',
  'ica.gov.sg': 'Singapore ICA',
  'eservices.ica.gov.sg': 'Singapore ICA',
  'cbic.gov.in': 'Central Board of Indirect Taxes and Customs (India)',
  'cbsa-asfc.gc.ca': 'Canada Border Services Agency',
  'abf.gov.au': 'Australian Border Force',
  'tdac.immigration.go.th': 'Thailand Immigration Bureau',
  'services.digital.go.jp': 'Digital Agency of Japan',
  'imigresen-online.imi.gov.my': 'Malaysia Immigration',
  'immigration.govt.nz': 'Immigration New Zealand',
};

const REGIONS = [
  { code: 'IN', name: 'India', short: 'India', flag: '🇮🇳', user: true, target: false, sort: 10 },
  { code: 'US', name: 'United States', short: 'the United States', flag: '🇺🇸', user: true, target: true, sort: 20 },
  { code: 'GB', name: 'United Kingdom', short: 'the United Kingdom', flag: '🇬🇧', user: true, target: true, sort: 30 },
  { code: 'CA', name: 'Canada', short: 'Canada', flag: '🇨🇦', user: true, target: true, sort: 40 },
  { code: 'AU', name: 'Australia', short: 'Australia', flag: '🇦🇺', user: true, target: true, sort: 50 },
  { code: 'AE', name: 'United Arab Emirates', short: 'the UAE', flag: '🇦🇪', user: true, target: true, sort: 60 },
  { code: 'SG', name: 'Singapore', short: 'Singapore', flag: '🇸🇬', user: true, target: true, sort: 70 },
  { code: 'DE', name: 'Germany', short: 'Germany', flag: '🇩🇪', user: true, target: true, sort: 80 },
  { code: 'NZ', name: 'New Zealand', short: 'New Zealand', flag: '🇳🇿', user: true, target: true, sort: 90 },
  { code: 'IE', name: 'Ireland', short: 'Ireland', flag: '🇮🇪', user: false, target: true, sort: 100 },
  { code: 'NL', name: 'Netherlands', short: 'the Netherlands', flag: '🇳🇱', user: false, target: true, sort: 110 },
  { code: 'FR', name: 'France', short: 'France', flag: '🇫🇷', user: false, target: true, sort: 120 },
  { code: 'EU', name: 'Europe (Schengen)', short: 'Europe', flag: '🇪🇺', user: false, target: true, sort: 130 },
  { code: 'JP', name: 'Japan', short: 'Japan', flag: '🇯🇵', user: true, target: true, sort: 140 },
  { code: 'CH', name: 'Switzerland', short: 'Switzerland', flag: '🇨🇭', user: true, target: true, sort: 150 },
  { code: 'ES', name: 'Spain', short: 'Spain', flag: '🇪🇸', user: false, target: true, sort: 160 },
  { code: 'IT', name: 'Italy', short: 'Italy', flag: '🇮🇹', user: false, target: true, sort: 170 },
  { code: 'PT', name: 'Portugal', short: 'Portugal', flag: '🇵🇹', user: false, target: true, sort: 180 },
  { code: 'SE', name: 'Sweden', short: 'Sweden', flag: '🇸🇪', user: false, target: true, sort: 190 },
  { code: 'SA', name: 'Saudi Arabia', short: 'Saudi Arabia', flag: '🇸🇦', user: true, target: true, sort: 200 },
  { code: 'QA', name: 'Qatar', short: 'Qatar', flag: '🇶🇦', user: true, target: true, sort: 210 },
  { code: 'MY', name: 'Malaysia', short: 'Malaysia', flag: '🇲🇾', user: true, target: true, sort: 220 },
  { code: 'TH', name: 'Thailand', short: 'Thailand', flag: '🇹🇭', user: false, target: true, sort: 230 },
  { code: 'PL', name: 'Poland', short: 'Poland', flag: '🇵🇱', user: false, target: true, sort: 240 },
  { code: 'AT', name: 'Austria', short: 'Austria', flag: '🇦🇹', user: false, target: true, sort: 250 },
  { code: 'BE', name: 'Belgium', short: 'Belgium', flag: '🇧🇪', user: false, target: true, sort: 260 },
  { code: 'ZA', name: 'South Africa', short: 'South Africa', flag: '🇿🇦', user: true, target: true, sort: 270 },
  { code: 'KR', name: 'South Korea', short: 'South Korea', flag: '🇰🇷', user: false, target: true, sort: 280 },
  { code: 'BR', name: 'Brazil', short: 'Brazil', flag: '🇧🇷', user: true, target: true, sort: 290 },
  { code: 'MX', name: 'Mexico', short: 'Mexico', flag: '🇲🇽', user: true, target: true, sort: 300 },
];

async function seedRegions() {
  let inserted = 0;
  for (const region of REGIONS) {
    const result = await query(
      `insert into regions (code, name, short_name, flag, user_region, target_region, sort_order, active)
       values ($1,$2,$3,$4,$5,$6,$7,true)
       on conflict (code) do nothing`,
      [region.code, region.name, region.short, region.flag, region.user, region.target, region.sort]
    );
    inserted += result.rowCount;
  }
  console.log(`Regions seeded: ${inserted} new region(s).`);
}

function splitSet(key) {
  const slash = key.indexOf('/');
  if (slash < 0) return null;
  return { service: key.slice(0, slash), set: key.slice(slash + 1) };
}

async function seedForms() {
  const ids = Object.keys(FORMS);
  let inserted = 0;
  let refreshed = 0;
  let mapped = 0;

  await withTransaction(async (client) => {
    for (const id of ids) {
      const form = FORMS[id];
      const hash = checksum(form.label, form.url);
      const result = await client.query(
        `insert into official_forms
           (id, label, authority, url, jurisdiction, notes, language, status,
            source_url, checksum, metadata)
         values ($1,$2,$3,$4,$5,$6,'en','active',$7,$8,$9)
         on conflict (id) do update
           set label = excluded.label,
               authority = excluded.authority,
               url = excluded.url,
               jurisdiction = excluded.jurisdiction,
               notes = excluded.notes,
               source_url = excluded.source_url,
               checksum = excluded.checksum,
               metadata = excluded.metadata,
               updated_at = now()
           where official_forms.metadata is distinct from excluded.metadata
              or official_forms.checksum is distinct from excluded.checksum
         returning id, (xmax = 0) as created`,
        [
          id,
          form.label,
          form.authority || '',
          form.url,
          form.jurisdiction || '',
          form.notes || '',
          form.sourceUrl || form.url,
          hash,
          JSON.stringify({ links: form.links || [], category: form.category || 'application' }),
        ]
      );
      if (result.rowCount && result.rows[0].created) {
        inserted += 1;
        await client.query(
          `insert into official_form_versions (form_id, version, url, label, checksum, snapshot)
           values ($1, 1, $2, $3, $4, $5)
           on conflict (form_id, version) do nothing`,
          [id, form.url, form.label, hash, JSON.stringify({ links: form.links || [] })]
        );
      } else if (result.rowCount) {
        refreshed += 1;
      }
    }

    for (const [key, formIds] of Object.entries(SET_FORMS)) {
      const target = splitSet(key);
      if (!target) continue;
      for (let i = 0; i < formIds.length; i += 1) {
        const formId = formIds[i];
        if (!FORMS[formId]) continue;
        const result = await client.query(
          `insert into official_form_sets (form_id, service_id, set_id, position)
           values ($1,$2,$3,$4)
           on conflict (form_id, service_id, set_id) do nothing
           returning form_id`,
          [formId, target.service, target.set, i]
        );
        if (result.rowCount) mapped += 1;
      }
    }

    const hosts = new Set();
    for (const form of Object.values(FORMS)) {
      for (const link of [form.url, ...(form.links || []).map((l) => l.url)]) {
        try {
          const u = new URL(link);
          if (u.protocol === 'https:') hosts.add(u.hostname.replace(/^www\./, ''));
        } catch { /* ignore a malformed seed link */ }
      }
    }
    for (const host of hosts) {
      await client.query(
        `insert into official_form_sources (id, label, base_url, domain, notes)
         values ($1,$2,$3,$4,$5)
         on conflict (id) do nothing`,
        [
          host.replace(/[^a-z0-9]+/gi, '-'),
          AGENCY_BY_HOST[host] || host,
          `https://${host}/`,
          host,
          'Seeded from official-forms.js. Verify robots.txt and terms before crawling.',
        ]
      );
    }
  });

  console.log(`Forms seeded: ${inserted} new form(s), ${refreshed} refreshed, ${mapped} new set link(s).`);
}

async function applySchema() {
  const sql = fs.readFileSync(path.join(__dirname, 'schema.sql'), 'utf8');
  await query(sql);
  console.log('Schema applied.');
}

async function main() {
  const seedOnly = process.argv.includes('--seed-only');
  if (!seedOnly) await applySchema();
  await seedForms();
  await seedRegions();
  const counts = await query(
    `select
       (select count(*)::int from official_forms) as forms,
       (select count(*)::int from official_form_sets) as links,
       (select count(*)::int from official_form_sources) as sources,
       (select count(*)::int from regions where active) as regions`
  );
  console.log('Registry:', counts.rows[0]);
  await pool.end();
}

main().catch(async (err) => {
  console.error('Migration failed:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
