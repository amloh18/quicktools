---
name: quickdoc
description: Inspect and update QuickDoc official forms, guided sets, and country/target-country links in PostgreSQL.
version: 1.0.0
author: Morigrid Labs, Hermes Agent
license: MIT
platforms: [linux]
metadata:
  hermes:
    tags: [QuickDoc, Official Forms, Guided Sets, Immigration, Document Generator, Database, PostgreSQL]
---

# QuickDoc Guided Sets & Official Forms Management Skill

Use this skill whenever the user asks you (via Telegram or terminal) to:
- Check the QuickDoc database or verify official forms and guided sets.
- Update set links so they point to official government portals depending on origin country and target/destination country.
- Add or modify country-specific links for study permits, work visas, visitor visas, passports, PCCs, or tax portals.
- Map forms to guided sets or change the documents included in a set.
- Add new official government forms or portals to the catalogue.

All changes are written directly to the QuickDoc PostgreSQL database and are served to the live web app at `https://quickdocs.morigrid.com`.

---

## Quick Reference CLI Commands

Run the CLI tool directly from the terminal tool:

### 1. Check Database Status & Counts
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py status
```

### 2. List All Sets or Sets for a Service
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py list-sets
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py list-sets immigration
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py list-sets travel
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py list-sets tax
```

### 3. View a Set with Country Link Resolution
Shows all forms in a set in order, and simulates which links the user will see based on their origin country and target destination:
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-set immigration student-visa --country IN --target DE
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-set immigration work-visa --country IN --target CA
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-set travel leisure --country US --target FR
```

### 4. Inspect a Form and All Its Country Links
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-form student-visa-application
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-form passport-in
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-form biometrics-appointment
```

### 5. Add or Update a Country / Target-Country Link
Add or update an official destination link for a target country:
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-link student-visa-application \
  --label "Germany Student Visa" \
  --url "https://www.make-it-in-germany.com/en/visa-residence/types/studying-training" \
  --target DE
```

Add a bilateral link (e.g. VFS Global India to Germany visa application centre):
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-link biometrics-appointment \
  --label "VFS Global India to Germany" \
  --url "https://visa.vfsglobal.com/ind/en/deu/" \
  --country IN --target DE
```

### 6. Remove a Link
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py remove-link student-visa-application --target DE
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py remove-link biometrics-appointment --url "https://old-url.com"
```

### 7. Add or Remove Forms in a Set
```bash
# Add form to set at position 0 (first)
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-to-set immigration student-visa student-visa-application --position 0

# Remove form from set
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py remove-from-set immigration student-visa old-form-id
```

### 8. Update Form Information
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py update-form student-visa-application \
  --authority "Immigration, Refugees and Citizenship Canada / Global Visa Authorities" \
  --notes "Apply on the destination government portal. QuickDoc supplies supporting letters."
```

### 9. Create a New Official Form
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py create-form \
  --id "france-student-visa" \
  --label "France Student Visa Application" \
  --url "https://france-visas.gouv.fr/en/web/france-visas/etudiants" \
  --authority "France-Visas (Ministry of the Interior)" \
  --jurisdiction "FR" \
  --sets "immigration/student-visa"
```

---

## Operating Principles
- **Only official authoritative domains:** Always use official government portals (e.g. `.gov`, `.gov.uk`, `.canada.ca`, `make-it-in-germany.com`, `state.gov`, `passportindia.gov.in`, or authorised appointment partners like `visa.vfsglobal.com`). Never link to commercial visa agents, lead-generation blogs, or third-party resellers.
- **Bilateral Matching:** When users move between countries, bilateral links (matching both origin and destination) rank highest in the app, followed by destination-specific links, then general links.
- **Permanent Persistence:** All changes are executed in the live PostgreSQL container `quickdoc` database. The frontend cache expires after 60 seconds.
