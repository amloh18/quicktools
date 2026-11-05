'use strict';

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { pool, query, withTransaction } = require('./db');
const { FORMS, SET_FORMS } = require('../official-forms');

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

function splitSet(key) {
  const slash = key.indexOf('/');
  if (slash < 0) return null;
  return { service: key.slice(0, slash), set: key.slice(slash + 1) };
}

async function seedForms() {
  const ids = Object.keys(FORMS);
  let inserted = 0;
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
         on conflict (id) do nothing
         returning id`,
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
      if (result.rowCount) {
        inserted += 1;
        await client.query(
          `insert into official_form_versions (form_id, version, url, label, checksum, snapshot)
           values ($1, 1, $2, $3, $4, $5)
           on conflict (form_id, version) do nothing`,
          [id, form.url, form.label, hash, JSON.stringify({ links: form.links || [] })]
        );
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

  console.log(`Forms seeded: ${inserted} new form(s), ${mapped} new set link(s).`);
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
  const counts = await query(
    `select
       (select count(*)::int from official_forms) as forms,
       (select count(*)::int from official_form_sets) as links,
       (select count(*)::int from official_form_sources) as sources`
  );
  console.log('Registry:', counts.rows[0]);
  await pool.end();
}

main().catch(async (err) => {
  console.error('Migration failed:', err.message);
  await pool.end().catch(() => {});
  process.exit(1);
});
