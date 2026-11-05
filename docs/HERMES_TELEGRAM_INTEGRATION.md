# Hermes Telegram Integration & Guided Sets Catalogue

This document details how **Hermes** (the autonomous agent running on the VPS and connected to Telegram) inspects, manages, and updates QuickDoc's guided sets, official forms, and country/target-country links in PostgreSQL.

---

## 1. System Architecture

```
User on Telegram
       │
       ▼
Hermes Agent on VPS (~/.hermes/)
       │
       ├─► Skill: ~/.hermes/skills/quickdoc/SKILL.md
       └─► CLI:   ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py
                        │
                        ▼ (psql via docker exec / SQL)
                 PostgreSQL (quickdoc database)
                 ├── official_forms (metadata->links with target/country tags)
                 ├── official_form_sets (service_id, set_id, position)
                 ├── official_form_versions (append-only history)
                 ├── official_form_sources (crawled official portals)
                 └── regions (13 active jurisdictions)
                        │
                        ▼ (GET /api/forms, 60s cache)
                 QuickDoc Node API & Web App
                 (https://quickdocs.morigrid.com)
```

---

## 2. Infrastructure Details

| Component | VPS Location / Target | Notes |
| --- | --- | --- |
| **Server** | `morigridlabs` (`192.168.1.8`, Ubuntu 26.04) | Local LAN server |
| **QuickDoc Web App** | Dokploy Swarm: `quickdoc-fullapp-qvrlxi` | Live at `https://quickdocs.morigrid.com` |
| **Database** | Dokploy Postgres (`dokploy-postgres`) | DB: `quickdoc`, user: `dokploy` |
| **Hermes Agent** | `/home/amloh/.hermes/` | Connected to Telegram |
| **Telegram User ID** | `8015556547` (`Amloh`) | Admin user for Hermes |
| **CLI Script** | `~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py` | Local copy: `server/quickdoc_ops.py` |
| **Hermes Skill** | `~/.hermes/skills/quickdoc/SKILL.md` | Local copy: `docs/HERMES_SKILL.md` |

---

## 3. Country & Target-Country Link Resolution

QuickDoc distinguishes between:
1. **Origin Country (`countryCode()`):** The applicant's home country (e.g. `IN` for India, `US` for United States, `GB` for United Kingdom).
2. **Target / Destination Country (`targetCode()`):** Where the user is travelling, relocating, or applying (e.g. `DE` for Germany, `CA` for Canada, `AU` for Australia).

### Link Hierarchy in `guide.js`:
When a user views a guided set (such as **Student Visa**, **Work Visa**, **PR**, or **Tax**), `guide.js` evaluates all links associated with the form:

1. **Rank 0 (Exact Bilateral Match):** Both destination target and applicant origin country match the link tag (e.g., VFS Global India to Germany visa application centre).
2. **Rank 1 (Target Country Match):** The link explicitly tags the user's destination country (e.g. `target: 'DE'` for Germany's official portal).
3. **Rank 2 (Origin Country Match):** The link explicitly tags the applicant's issuing country for home-country documents (e.g. `origin: 'IN'` for Passport Seva or `origin: 'US'` for State Dept).
4. **Rank 3 (Target Keyword Match):** Link label contains target country name or keywords.
5. **Rank 4 (Origin Keyword Match):** Link label contains origin country name or keywords.
6. **Rank 5 (Regional Bloc Match):** Link matches regional bloc (e.g. EU / Schengen for Germany or France).
7. **Rank 6 (Default Fallback):** General portal URL.

The top-ranked link automatically sets `form.url` on the card and buttons (**"Official site ↗"** and **"Open ↗"**), directing the user straight to the authoritative portal.

---

## 4. Hermes Telegram Interaction

Whenever you send a request to Hermes on Telegram, Hermes uses its terminal tool to run `quickdoc_sets.py`.

### Example Telegram Prompts:

| You ask Hermes in Telegram | Hermes executes |
| --- | --- |
| *"Hermes, check the database status of QuickDoc"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py status` |
| *"Show me what forms are in the student visa set"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-set immigration student-visa` |
| *"Show me how links resolve for an Indian student going to Germany"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-set immigration student-visa --country IN --target DE` |
| *"Update the German student visa link to the Make it in Germany portal"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-link student-visa-application --label "Germany Student Visa" --url "https://www.make-it-in-germany.com/en/visa-residence/types/studying-training" --target DE` |
| *"Add VFS India-Germany biometrics appointment link"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-link biometrics-appointment --label "VFS Global India to Germany" --url "https://visa.vfsglobal.com/ind/en/deu/" --country IN --target DE` |
| *"Add a new form for France student visa"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py create-form --id france-student-visa --label "France Student Visa" --url "https://france-visas.gouv.fr/en/" --jurisdiction FR --sets "immigration/student-visa"` |
| *"Remove old link from biometrics-appointment"* | `python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py remove-link biometrics-appointment --target DE` |

---

## 5. CLI Command Reference (`quickdoc_sets.py`)

### `status`
Displays database connection, table counts, active forms, sets, sources, and regions.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py status
# With JSON output:
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py status --json
```

### `list-sets [service]`
Lists all sets (e.g. `immigration/student-visa`, `immigration/work-visa`, `travel/leisure`, `tax/in-itr`).
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py list-sets
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py list-sets immigration
```

### `get-set <service> <set> [--country <IN>] [--target <DE>]`
Inspects all forms in a set, shows order positions, and simulates exact link resolution for a given country pair.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-set immigration student-visa --country IN --target DE
```

### `get-form <form_id>`
Shows full details of a form: label, authority, primary URL, jurisdiction, notes, revision count, mapped sets, and all country links.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py get-form student-visa-application
```

### `add-link <form_id> --label <label> --url <url> [--target <target>] [--country <origin>] [--notes <notes>]`
Adds or updates a country/target-country link in the database. Appends a version record and updates timestamps.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-link student-visa-application \
  --label "Germany Student Visa" \
  --url "https://www.make-it-in-germany.com/en/visa-residence/types/studying-training" \
  --target DE
```

### `remove-link <form_id> [--url <url>] [--target <target>] [--label <label>]`
Removes a specific link from the form's links array.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py remove-link student-visa-application --target DE
```

### `add-to-set <service> <set> <form_id> [--position <pos>]`
Maps an official form into a guided set at a given position.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py add-to-set immigration student-visa apostille --position 4
```

### `remove-from-set <service> <set> <form_id>`
Removes an official form from a guided set.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py remove-from-set immigration student-visa apostille
```

### `update-form <form_id> [--label <label>] [--url <url>] [--authority <auth>] [--jurisdiction <jur>] [--notes <notes>] [--status <active|changed|retired>]`
Updates metadata or lifecycle status of an official form in the database.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py update-form student-visa-application \
  --status active \
  --authority "Immigration, Refugees and Citizenship Canada / Global Authorities"
```

### `create-form --id <id> --label <label> --url <url> [--authority <auth>] [--jurisdiction <jur>] [--notes <notes>] [--sets <service/set,...>]`
Creates a brand-new form record in PostgreSQL and maps it to sets.
```bash
python3 ~/.hermes/skills/quickdoc/scripts/quickdoc_sets.py create-form \
  --id "germany-blocked-account" \
  --label "Germany Blocked Bank Account (Sperrkonto)" \
  --url "https://www.make-it-in-germany.com/en/visa-residence/types/studying-training" \
  --authority "Federal Foreign Office (Germany)" \
  --jurisdiction "DE" \
  --sets "immigration/student-visa"
```

---

## 6. Persistence & Live Sync

1. **Database Source of Truth:** Everything resides in PostgreSQL tables `official_forms`, `official_form_sets`, `official_form_versions`, and `regions`.
2. **Immediate Visibility:** The QuickDoc Node server exposes `GET /api/forms` with a 60-second `Cache-Control` header. Whenever a browser client loads or refreshes the guided set, it downloads the updated database mappings.
3. **Zero Downtime:** Changes made by Hermes do not require rebuilding the app container or restarting services. They are pure database operations.
