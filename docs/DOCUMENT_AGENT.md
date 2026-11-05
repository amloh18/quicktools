# QuickDoc document agent — operating instructions

This runbook is for the AI agent running on your VPS. Its job is to keep the official-form catalogue current: discover government forms and portals, map them to guided sets, record checksums, and publish changes through the QuickDoc agent API.

QuickDoc **links to** official forms. It does not mirror, republish or submit them. The catalogue stores metadata, a stable link, and a version history.

---

## 1. Mission and hard boundaries

**Goal:** every guided set should list the official forms and portals a person actually needs, with a link that still works and points at an authoritative source.

**Allowed**

- Read public government and official-agency pages.
- Follow links from an official page to another page on the same official domain.
- Record title, authority, canonical URL, jurisdiction, notes, and alternate official links.
- Compute a SHA-256 checksum of the source content.
- Add or update records through `/api/agent/*`.

**Not allowed**

- Do not scrape, mirror, or store the actual government form PDFs or submitted personal data.
- Do not bypass logins, CAPTCHAs, paywalls, geo-blocks or rate limits.
- Do not use third-party “visa form” resellers, blogs or lead-generation sites as sources. If an official site links to an authorised visa centre (VFS, TLScontact, etc.), record only that official partner.
- Do not invent a URL. If you cannot verify a page on an official domain, leave the existing record untouched and report it.
- Do not publish a form as `active` if the page is a 404, a generic homepage, or a news article instead of an application/guidance page.
- Do not delete mappings or set a form to `retired` without evidence that the route is closed. Prefer `changed` and a note.

**Source quality order**

1. The destination country’s immigration ministry / border agency.
2. The applicant’s home-country issuing authority (passport, PCC, civil registry, apostille).
3. The official visa application centre named by the destination government.
4. The official health/panel-physician or biometrics partner named by the government.

Anything else is not a source.

---

## 2. What lives where

| Layer | Location | Editable by agent |
| --- | --- | --- |
| Static registry | `official-forms.js` | No — seed/reference only |
| Live catalogue | PostgreSQL `official_forms` | Yes, through API or Hermes CLI |
| Set mapping | PostgreSQL `official_form_sets` | Yes, through API or Hermes CLI |
| Version history | PostgreSQL `official_form_versions` | Append-only via API / CLI |
| Source list | PostgreSQL `official_form_sources` | Yes, through `/api/agent/sources` |
| Hermes Agent & Telegram | `~/.hermes/skills/quickdoc/` | Yes, interactive via Telegram |
| Hermes CLI Ops | `server/quickdoc_ops.py` | Executed by Hermes / admin |
| App display | `GET /api/forms` | Read-only, public, 1-minute cache |

For Telegram and interactive bot workflows, see the dedicated [Hermes Telegram Integration Guide](HERMES_TELEGRAM_INTEGRATION.md).

The app merges the live catalogue over the static registry. If the API is unreachable, the bundled registry still renders, so the product never depends on the agent being online.

A form is displayed in a set when:

- `official_forms.status = 'active'`, and
- there is a row in `official_form_sets` for the form, the service and the set.

Set order is `official_form_sets.position` (ascending).

---

## 3. Authentication

Every agent endpoint needs the bearer token from `.env`:

```bash
export QUICKDOC_URL="https://quickdoc.example.com"
export AGENT_TOKEN="$(grep '^AGENT_TOKEN=' /srv/quickdoc/.env | cut -d= -f2-)"

curl -s -H "Authorization: Bearer $AGENT_TOKEN" \
  "$QUICKDOC_URL/api/agent/forms?staleHours=24"
```

Rules:

- Keep the token in the VPS environment or a root-readable file. Never put it in the SPA, a public repo, a browser request or an LLM prompt that leaves the VPS.
- Rotate it by editing `.env`, restarting `quickdoc`, and updating the agent.
- If the endpoint returns `503 agent_token_not_configured`, the server has no token. `401` means the token is wrong.

---

## 4. The work queue

`GET /api/agent/forms?staleHours=24` returns every form plus:

```json
{
  "checkedAt": "2026-11-05T12:00:00.000Z",
  "staleHours": 24,
  "forms": [
    {
      "id": "student-visa-application",
      "label": "Student visa / study permit application",
      "authority": "Destination immigration authority",
      "url": "https://www.canada.ca/...",
      "jurisdiction": "MULTI",
      "notes": "Apply on the destination government portal...",
      "language": "en",
      "status": "active",
      "sourceUrl": "https://www.canada.ca/...",
      "checksum": "…",
      "etag": "…",
      "metadata": { "links": [] },
      "sets": [
        { "serviceId": "immigration", "setId": "student-visa", "position": 0 }
      ],
      "versionCount": 3,
      "latestVersion": 3,
      "firstSeenAt": "…",
      "lastCheckedAt": "…",
      "lastChangedAt": "…",
      "stale": true,
      "staleHours": 24
    }
  ],
  "sources": [
    {
      "id": "canada-ca",
      "label": "Immigration, Refugees and Citizenship Canada",
      "baseUrl": "https://www.canada.ca/",
      "domain": "www.canada.ca",
      "notes": "Seeded from official-forms.js...",
      "enabled": true,
      "lastCrawledAt": "…"
    }
  ]
}
```

Process queue order:

1. `status = 'changed'`
2. `stale = true`, oldest `lastCheckedAt` first
3. never-checked records (`lastCheckedAt = null`)
4. `status = 'retired'` only to confirm or document the closure

Skip anything whose domain is not on the source list unless you are adding a new verified source first.

---

## 5. Refresh loop

For each queued form:

1. **Fetch** `sourceUrl` (fallback `url`) with an honest user agent and a timeout.
2. **Verify the final URL** is still HTTPS and on an official domain. Redirects to resellers are a failure.
3. **Check the page** is the right kind of page: an application, booking, guidance or document-requirements page. A homepage that no longer mentions the route is not a valid replacement.
4. **Compute a checksum** from the page content.
5. **Compare** with the stored `checksum`.
6. **Post** the record:
   - unchanged content → post the same checksum. This only refreshes `last_checked_at`.
   - changed content → post the new checksum and the corrected fields. This appends a version.
   - gone content → set `status: "changed"` with a note, or `status: "retired"` when the route is demonstrably closed.
7. **Map** to sets only when the mapping actually changes.

### Checksum recipe

Use a stable hash of the meaningful source, not the whole page chrome:

```text
sha256( canonical_url + "\n" + normalized_title + "\n" + normalized_relevant_text )
```

- Normalize whitespace, lowercase the title, and remove volatile chrome (menus, cookie banners, timestamps, CSRF tokens, session ids).
- For a downloadable PDF, hash the raw bytes.
- Never use `Date`, request ids, or HTML that changes on every load.
- Keep the checksum stable across fetches of the same content.

The server accepts any string up to 128 characters. A SHA-256 hex digest is the expected format.

---

## 6. Publishing a form

`POST /api/agent/forms` with `Authorization: Bearer …` and:

```json
{
  "forms": [
    {
      "id": "student-visa-application",
      "label": "Student visa / study permit application",
      "authority": "Immigration, Refugees and Citizenship Canada",
      "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html",
      "jurisdiction": "CA",
      "notes": "Apply for a study permit on the IRCC portal. QuickDoc supplies the supporting letters.",
      "language": "en",
      "status": "active",
      "sourceUrl": "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html",
      "checksum": "9f2c…",
      "etag": "W/\"abc123\"",
      "links": [
        {
          "label": "IRCC study permit",
          "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html"
        },
        {
          "label": "Apply on IRCC",
          "url": "https://www.canada.ca/en/immigration-refugees-citizenship/services/study-canada/study-permit.html"
        }
      ],
      "metadata": {
        "checkedBy": "vps-document-agent",
        "sourceNote": "IRCC study permit page"
      },
      "sets": [
        { "serviceId": "immigration", "setId": "student-visa", "position": 0 },
        { "serviceId": "immigration", "setId": "extensions", "position": 3 }
      ]
    }
  ]
}
```

Field rules:

| Field | Required | Notes |
| --- | --- | --- |
| `id` | yes | Stable slug: lowercase letters, digits, `.`, `_`, `:`, `-` |
| `label` | yes | 1–200 chars, the human title |
| `url` | yes | HTTPS only; primary official page |
| `authority` | recommended | Issuing body, ≤160 chars |
| `jurisdiction` | recommended | ISO country code or `MULTI` |
| `notes` | recommended | What the person must do, ≤1200 chars |
| `status` | no | `active` (default), `changed`, `retired` |
| `sourceUrl` | no | Defaults to `url`; the page the agent read |
| `checksum` | recommended | Defaults to `sha256(label + url)` |
| `etag` | no | Last HTTP ETag, ≤300 chars |
| `links` | no | Up to 12 `{label, url}` HTTPS links |
| `metadata` | no | Extra JSON; `links` is always merged in |
| `sets` | no | **When supplied, replaces all mappings for that form** |

Important:

- **Omit `sets`** when you only want to refresh content. Otherwise you can accidentally remove the form from sets.
- **Supply `sets`** (the full desired list) when adding or moving a form.
- Position `0` renders first. Keep the template documents in the app; forms are extra checklist items after them.
- `status: "retired"` hides the form from the public catalogue but preserves its history and mappings.

Response:

```json
{
  "ok": true,
  "created": 0,
  "updated": 1,
  "versions": 1,
  "count": 1,
  "checkedAt": "2026-11-05T12:00:00.000Z"
}
```

`versions` is `1` only when label, URL, checksum or status changed.

---

## 7. Mapping forms to sets

Current set identifiers (from `official-forms.js`):

| Service | Set | `serviceId` / `setId` |
| --- | --- | --- |
| Immigration | Student visa | `immigration` / `student-visa` |
| Immigration | Work visa or permit | `immigration` / `work-visa` |
| Immigration | Business visa | `immigration` / `business-visa` |
| Immigration | Family or dependent visa | `immigration` / `family-visa` |
| Immigration | Permanent residency | `immigration` / `pr` |
| Immigration | Extensions & changes | `immigration` / `extensions` |
| Immigration | Passport & civil papers | `immigration` / `passport` |
| Travel | Leisure trip | `travel` / `leisure` |
| Travel | Visiting family | `travel` / `family-visit` |
| Travel | First week abroad | `travel` / `first-week` |
| Travel | A minor travelling alone | `travel` / `minor-travel` |
| Travel | Relocation abroad | `travel` / `relocation` |

Mapping guidance:

- Map the **government application** itself, plus anything the applicant must obtain before it: passport, PCC, medical, biometrics, apostille, residence permit, arrival card.
- Do not map generic “visa information” pages that add no action.
- A form can belong to several sets. Supply the complete list each time.
- Keep set docs and official forms complementary: the set’s template documents are the letters QuickDoc writes; the official forms are what the applicant files elsewhere.

To add a new domain (Tax, Work, HR), first add the service and journeys to `catalog-immigration.js` / `QD_GUIDES` and the set ids to `official-forms.js`, then seed, then map the agent records with the same ids. The API will accept any valid `serviceId`/`setId`, but the app only displays mappings whose set exists in the UI.

---

## 8. Sources

List sources:

```bash
curl -s -H "Authorization: Bearer $AGENT_TOKEN" \
  "$QUICKDOC_URL/api/agent/forms" | jq '.sources'
```

Add or update sources:

```bash
curl -s -X POST "$QUICKDOC_URL/api/agent/sources" \
  -H "Authorization: Bearer $AGENT_TOKEN" \
  -H 'Content-Type: application/json' \
  -d '{
    "sources": [
      {
        "id": "home-office-uk",
        "label": "UK Home Office / GOV.UK visas",
        "baseUrl": "https://www.gov.uk/",
        "domain": "www.gov.uk",
        "notes": "Official UK visa and immigration guidance.",
        "enabled": true
      }
    ]
  }'
```

Mark a source as crawled after a successful pass:

```bash
curl -s -X POST "$QUICKDOC_URL/api/agent/sources/home-office-uk/crawled" \
  -H "Authorization: Bearer $AGENT_TOKEN"
```

A source should be an official agency homepage or a stable section root. Keep the list small and purposeful.

---

## 9. Cadence

| Job | Frequency | Notes |
| --- | --- | --- |
| Stale refresh | daily | `staleHours=24`; fetch only stale records |
| Link health | weekly | HEAD/GET every active form, record redirects and 404s |
| Discovery | weekly | Look for new routes, new set needs, closed routes |
| Mapping review | monthly | Confirm every set still lists the right forms |
| Version audit | monthly | Inspect forms with many versions or sudden changes |

Spread requests. Add delays between hosts, honour `Retry-After`, and stop on repeated `429`/`403` responses.

When an official site changes its URL, update `url`; keep `sourceUrl` pointing at what you actually read. The server appends a version automatically.

---

## 10. New-form discovery

1. Start from an enabled source on the official domain.
2. Find the current application/booking/guidance page for a route that one of our sets covers.
3. Verify the action a user must take and where they do it.
4. Create a stable id. Prefer the existing id if this is the same form with a new URL.
5. Add it with the full `sets` list.
6. Keep the primary `url` as the action page, and add up to a few alternate official links (other destinations, appointment partner, fee page).
7. Never add a form that only repeats information already in the templates.

If you discover a route that no set covers, record it in your report. Do not create a new service/set mapping until the UI has that set.

---

## 11. Validation before posting

Reject your own update if any of these are true:

- URL is not `https://`
- host is not an official government/agency domain (or the government-named visa partner)
- the page returns 404/410, a login wall, a CAPTCHA, or a generic homepage
- `label` describes a different route than the set it is mapped to
- `sets` is present and does not include the form’s current important mappings
- the checksum was computed from volatile content (timestamps, nonces, session data)
- the form duplicates another record with the same URL and same action

When in doubt, leave the row untouched and report it. A stale correct link is better than a fresh wrong one.

---

## 12. Agent prompt (copy to your VPS agent)

```text
You maintain the QuickDoc official-form catalogue on this VPS.

Endpoints (bearer token in /srv/quickdoc/.env as AGENT_TOKEN):
  GET  $QUICKDOC_URL/api/agent/forms?staleHours=24
  POST $QUICKDOC_URL/api/agent/forms
  POST $QUICKDOC_URL/api/agent/sources
  POST $QUICKDOC_URL/api/agent/sources/:id/crawled

Hard rules:
- Only official government, border-agency, ministry, civil-registry or government-named
  visa-centre sources. Never resellers, blogs, or third-party form sites.
- Never download, mirror or store the actual government form; link to it only.
- Never bypass logins, CAPTCHAs, paywalls or rate limits. Honour robots.txt and Retry-After.
- Never invent URLs or set records active without a successful fetch.
- Omit "sets" when refreshing content. Supply the complete "sets" array only when the
  mapping changes.
- Mark closed routes "retired"; never delete history.
- Do not print or transmit AGENT_TOKEN.

Loop:
1. Fetch the agent forms list.
2. Process status="changed", then stale and never-checked records, oldest first.
3. For each, fetch sourceUrl with a timeout, verify the final URL is HTTPS and official,
   verify the page still matches the form, compute a stable SHA-256 checksum, and post the
   record with its checksum and current metadata.
4. For every update, report: id, old/new URL, what changed, checksum, sets affected,
   and your confidence.
5. Then run link health on active forms and report 404s, redirects to non-official hosts,
   and pages that no longer describe the route.
6. Mark a source crawled only after a successful pass.
7. End with a summary: checked, unchanged, changed, retired, failed, and anything needing
   a human decision.

Never change more than one set mapping per form without recording the previous mapping.
```

---

## 13. Verification

After an agent run:

```bash
# What the app now serves
curl -s "$QUICKDOC_URL/api/forms?service=immigration&set=student-visa" | jq '.forms[] | {id,label,url}'

# Version history and freshness (agent API)
curl -s -H "Authorization: Bearer $AGENT_TOKEN" \
  "$QUICKDOC_URL/api/agent/forms?staleHours=720" \
  | jq '.forms[] | select(.stale == true) | {id,lastCheckedAt,versionCount}'
```

Then open a guided set in the browser. The “Official forms & portals” section should show the new link, open it in a new tab, and keep the set’s progress count in sync.

---

## 14. Failure handling

| Result | Meaning | Action |
| --- | --- | --- |
| `401` | Bad or missing token | Check `Authorization` header and `.env` |
| `503 agent_token_not_configured` | Server token empty | Set `AGENT_TOKEN`, restart `quickdoc` |
| `400 invalid_form` | Missing label or non-HTTPS URL | Fix the payload |
| `409`/`500` | Server or database problem | Retry once, then report; check `journalctl -u quickdoc` |
| Fetch `403`/`429` | Source is blocking | Stop that host for the run; do not evade |
| Redirect off-domain | Source moved to a reseller | Keep the old record, mark `changed`, report |
| Page 404 | Route closed or moved | Search the official source; if gone, set `retired` |

Every run should leave an audit trail outside the database (agent log or report) with the IDs it touched, so a human can reverse a bad mapping.
