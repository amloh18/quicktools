# QuickDoc tools

A document studio for payslips, employment letters, certificates, region-aware invoices, guided immigration and travel sets, scanning, PDF metadata and PDF passwords. The UI is a static SPA with no build step; an optional Node + PostgreSQL service adds guest sessions, password or passkey accounts and workspace sync on your own VPS.

Run the static app alone:

```bash
python3 -m http.server 4173
# then visit http://localhost:4173
```

Run the full app with guest sync and passkeys:

```bash
cp .env.example .env      # set DATABASE_URL, RP_ID and RP_ORIGIN
npm install
npm run migrate
npm run dev               # http://localhost:8080
```

> Internet is only needed for the CDN libraries used by **Scan & OCR** (Tesseract), **PDF statement import** (pdf.js) and **PDF metadata / passwords / recovery** (pdf-lib), and for the official form links you open yourself. Everything else, including invoicing, printing, guided sets and metadata cloning, runs from the files in this folder.

Deployment and operations:

- [VPS setup](docs/VPS_SETUP.md) — Ubuntu, PostgreSQL, systemd, nginx, TLS, backups, Docker
- [Document agent](docs/DOCUMENT_AGENT.md) — how the VPS agent discovers, versions and updates official forms
- [Hermes Telegram integration](docs/HERMES_TELEGRAM_INTEGRATION.md) — managing guided sets, official forms, and country/target-country link routing via Hermes on Telegram
- [Hermes skill specification](docs/HERMES_SKILL.md) — skill manifest and commands for the autonomous VPS agent
- [QuickDoc CLI ops](server/quickdoc_ops.py) — standalone CLI tool for inspecting and updating the PostgreSQL catalogue

Without a server the app stays fully usable: it boots as a local session, saves to `localStorage`, and the bundled official-form registry still renders.

## Design

The interface uses an Astryx-inspired light system: warm paper background, white surfaces, a single orange accent, large radii, soft shadows, and explicit **hover / focus-visible / active / disabled** states on every control. Motion is short and purposeful — page fades, card lifts, menu pop, progress shimmer — and is switched off under `prefers-reduced-motion: reduce`.

- `styles.css` keeps the layout and the A4 paper designs.
- `theme.css` is the design layer loaded after it. It overrides the chrome only; `.slip` paper styles are untouched, so print output stays exactly as designed.
- The landing page (`#/`) is a focused product page: hero, four document previews built from the real templates, the six most-used services, a four-step explainer and a privacy note. It never shows the workspace roster or a user's saved documents.
- The header keeps three primary destinations — Home, Services and Documents — and groups the rest by purpose: **Workspace** holds **People**, **Branding**, **Invoicing** and **Sessions**, while **Tools** holds **Scan & OCR** and **File tools**. People and Branding are the roster and letterhead every payslip, letter and invoice draws from, Invoicing issues from that same setup, and Sessions backs the whole workspace up.
- The full catalogue lives on **Services** (`#/services`): payroll, employment letters, certificates, academics, invoicing and the file tools, with search.

## Demo session (mock data only)

`session.js` stores one fictional session in `localStorage` under `quickdoc-session-v1`:

- user **Avery Chen** (`avery.chen@northwind.demo`), studio lead
- organisation **Northwind Design Co.**
- three mock teammates and a short activity log

Nothing is hard-coded into the page markup. The header chip, avatar, organisation and visit count are all rendered from that stored record. The session is seeded on first visit and updated as pages are used. **Reset the demo workspace** in the header menu clears the session, workspace, invoices and snapshots.

The workspace starts with a neutral Northwind brand and roster but **no sample documents**. The document previews on the landing page are fixed examples rendered from the same templates and never enter the workspace.

## Guest sessions, accounts and sync

`cloud.js` connects the SPA to the VPS API.

- **Guest first.** On first visit the app creates a guest session and saves the workspace to PostgreSQL immediately. Guests expire after 30 days of inactivity (`GUEST_DAYS`).
- **Email + password.** Sign up or sign in at `#/login` and `#/signup`. Passwords are hashed with scrypt and compared in constant time; sessions are HttpOnly cookies.
- **Passkeys.** “Create a passkey” registers a discoverable WebAuthn credential (Face ID, Touch ID, Windows Hello or a security key). The server stores only the public key. Signing in on another device uses a synced platform passkey, and an existing password account can add passkeys from `#/account`.
- **Migration.** Creating an account upgrades the current guest session and moves its workspace to the account owner.
- **Concurrency.** Workspaces use a `revision` counter. A conflict returns `409` with the remote copy; the client reconciles newer edits by timestamp and keeps a dirty flag for offline work.
- **Offline.** The static app still boots and saves locally. The next successful sync pushes local changes; the account chip reports guest, user, or local mode.
- **Extras.** Invoices and named snapshots travel inside the workspace payload as `__extras`, so signing in on a second device brings them along.
- **Official forms.** `official-forms.js` is the bundled registry. `GET /api/forms` overlays live records maintained by the VPS document agent, including links and version metadata.

### Storage keys

| Key | Contents |
| --- | --- |
| `quickdoc-session-v1` | demo user, organisation, team and activity |
| `quickdoc-workspace-v1` | brand, roster, documents and sets (offline cache + sync source) |
| `quickdoc-invoicing-v1` | invoices, bills, payments and reconciliation |
| `quickdoc-sessions-v1` | named workspace snapshots |
| `quickdoc-cloud-dirty` | unsynced local edits, cleared after a successful push |

The old `ream-*` keys are read once and migrated where present. Signed-in users can reset their local cache; resetting never deletes the VPS copy.

## What it does

- **One profile, many months** — company and employee details are entered once; statutory fields (PAN, PF No, PF UAN, ESI No, bank, DOJ) are supported.
- **Bulk generation** — pick a start month and a count to create a run of payslips, each with its own editable amounts.
- **Edit per month** — paid days, days worked, LOP, earnings heads, deduction heads and a per-slip note.
- **Amount in words** — Indian numbering (lakh / crore) with paise.
- **Print / Save as PDF** — print one slip, a run, or the whole library, one document per A4 page.
- **Export / Import JSON** — move the whole dataset between machines; work is autosaved in `localStorage`.
- **Named snapshots** — save a point in time before a payroll run and roll back in one click.

## Templates

1. **Classic Statement** — navy heading, two-column emoluments/deductions grid, navy net-pay band.
2. **Corporate Ledger** — restrained rules, full employee/statutory meta block, net pay with amount in words.
3. **Formal / Government** — serif type, boxed detail grid, signature lines, monospace amounts.
4. **Modern Minimal** — teal net-pay hero, detail chips, earnings and deductions cards.
5. **Compact (2 per page)** — dense layout with a perforation line, two slips per A4 sheet.

### Notes

- Printing uses the browser dialog: choose **Save as PDF**, A4, and keep “Background graphics” enabled so coloured headers and bands render.
- Editing a slip's month is allowed as long as that month is not already taken.
- “Apply to all” copies the current earnings/deductions structure to every month; individual months can still be tuned afterwards.

## Invoicing & books (`invoice.js`, `invoice-ui.js`)

A self-contained module with its own store (`quickdoc-invoicing-v1`). It never touches the document workspace.

Open **Invoicing** under **Workspace** in the header, or the *Invoicing & books* group on **Services** (`#/services`): sales invoices, purchase bills, receivables, payables, bank reconciliation, statement of account, and tax & issuer settings.

- **Region-aware invoicing** — pick a country and the form reconfigures itself: tax system, currency, tax-ID field, date order, numbering series and whether prices are quoted tax-inclusive. 47 jurisdictions ship as presets, including India, US, Canada, UK, UAE, Australia, New Zealand, Singapore, Japan, Saudi Arabia, South Africa, Switzerland, Mexico, Brazil, Nigeria, Kenya, Pakistan, Bangladesh, Sri Lanka, Nepal and the EU.
- **Tax engine**
  - India: CGST + SGST for intra-state, IGST otherwise, HSN/SAC per line, rupee round-off, optional reverse charge.
  - Canada: GST/HST plus PST/QST by province.
  - US: state base rate with an editable combined rate for local levies.
  - VAT jurisdictions: per-line standard/reduced/zero rates, exclusive or inclusive pricing.
- **Withholding** — TDS sections 194C / 194J / 194I / 194H and TCS 194Q, computed on the taxable value or the invoice total, with a net-payable line.
- **Line items** — quantity, unit, rate, per-line discount, invoice-level discount, shipping (taxable or not), and a live A4 preview that recalculates on every keystroke.
- **Payments** — record part or full payments; status (draft, sent, partly paid, paid, overdue) is derived, never typed.
- **Receivables / payables** — ageing into not-yet-due, 1–30, 31–60, 61–90 and 90+ days.
- **Bank reconciliation** — import a statement as **CSV, TXT or PDF**. The PDF reader is loaded from a CDN on first use, extracts the text layer with x-coordinates, and works out which column is debit, credit and balance — falling back to the running-balance difference when the columns cannot be identified. Statements printed newest-first are detected from the balance column and flipped. Auto-match receipts to invoices by amount, reference and date, or match by hand. Imported statement lines are **read-only**: matching creates a payment in your books and never alters a bank figure. A scanned PDF with no text layer is rejected with a hint to export CSV instead.
- **Statement of account** — a bank-style columnar statement for one customer or vendor: `Date · Particulars · Reference · Debit · Credit · Balance`, with opening balance brought forward, every invoice/bill and payment in the period, and closing balance carried forward. This is a statement of **your own ledger**, printed on your letterhead — it is not a bank document and imitates no bank's layout. The opening figure can be typed if it came from a previous system; the closing figure is always computed, and a tie-out check reports whether `opening + credits − debits = closing` agrees with the ledger. Period presets, print to PDF, and a self-contained HTML download are included.
- **Sample statement builder** — the reconciliation page's **Sample statement** button opens a builder for a watermarked PDF from a fictional *QuickDoc Test Bank* (IFSC `QDTB0000001`), so the importer and matcher can be exercised end to end. Every row is editable — date, particulars, reference, debit and credit — and the running balance, totals, closing balance and live preview update as you type. Add rows by hand, generate a set from an opening balance with a row count / date range / seed, or upload your own transactions as CSV or TXT. Closing is always opening + deposits − withdrawals; there is no field for it. Every page carries a diagonal `SAMPLE` watermark and a footer saying it is not a bank statement.
- **Compliance hints** — missing GSTIN, missing HSN, invalid tax-ID format, due date before invoice date, reverse charge without a customer VAT number.
- **Output** — print to PDF, or download a self-contained HTML file.

Invoices, bills, statements and reconciliation all live in `localStorage` under `quickdoc-invoicing-v1`; clearing that key resets the books without touching the document workspace.

Rates in the region presets are editable starting points, not a substitute for checking the current statutory rate.

## File tools (`filetools.js`, `filetools-ui.js`)

Reached from **File tools** under **Tools** in the header or `#/filetools`. It keeps nothing in storage: the selected file is read into memory, changed in the tab and handed back as a download. No file is uploaded, and no copy is left behind after the page closes.

### PDF metadata + cloning

- Read and rewrite Title, Author, Subject, Keywords, Creator, Producer, Created and Modified.
- Both the Info dictionary and the XMP packet are updated, so Acrobat, Preview, Windows Explorer, `pdfinfo` and `exiftool` agree. Flate-compressed XMP is decompressed, patched and recompressed; XML-sensitive characters are escaped; non-Latin text is written as UTF-16.
- The original file is never touched. The download is a fresh, fully rewritten PDF.
- A password-protected PDF can be edited: the tool asks for the password, then re-applies it by default. Uncheck “Keep this PDF password-protected” to save an unprotected copy.
- **Clone metadata from another PDF** — with the output PDF open, choose a *source* PDF, tick the fields you want, and either copy them into the form or **Copy & download** in one step. Only the selected metadata is copied; the source's pages, text and structure are never touched. If the source is encrypted, QuickDoc asks for its password in the clone panel and reads it with that password — the source is still never modified.

### PNG metadata

- Read and edit the standard text chunks: Title, Description, Author, Copyright, Software, Creation Time, Disclaimer, Source, Comment, plus any custom key.
- Existing chunks with the same keyword are replaced; every other chunk — image data, colour profile, EXIF, physical dimensions — is copied byte for byte, so pixels are never re-encoded.
- Text is written as `tEXt` when it fits Latin-1 and as `iTXt` (UTF-8) otherwise; `zTXt` is read. New chunks are placed before the image data, where readers expect them.
- “Download with no metadata” strips every text chunk while leaving the pixels intact.
- An EXIF block inside a PNG is reported but not modified; it is a separate structure from the text chunks.

### PDF passwords & permissions

- **Protect** — set an open password, an optional owner password, choose AES-256 (default), AES-128 or RC4-128, and allow or deny printing, copying, editing, annotating, form filling, accessibility extraction and page assembly. AES-256 is the only cipher ISO 32000-2 still recommends; RC4 is offered for legacy viewers with a clear warning.
- **Remove a password** — open the file with its current password and download an unprotected copy.
- **Password recovery** — an automatic local guess-check for a file you own. **Smart scan** (the default) needs no list: it derives words from the file name, adds a built-in list of the most common passwords, then tries case, digit, punctuation and year variants plus a 4-digit PIN range. Wordlist and exact PIN-range modes are still there for targeted searches. Each candidate is tried in this tab and the scan can be stopped at any time; if **unlock and download automatically** is ticked, the unlocked copy is produced the moment a password is found. It is honest about limits: a short or common password is findable, a long random one is not, and it does not attack the AES key. A permission checkbox is required before it starts.
- Encryption runs inside the tab with the browser's crypto generator; the password never leaves the page. Keep it somewhere safe.
- Permissions are advisory. A reader that chooses to ignore them can; they discourage casual reuse, not a determined reader.
- Rewriting a PDF (for metadata or encryption) invalidates any existing digital signature. Signing and editing do not mix.

## Paper finishes (`effects.css`)

The finishes live in the **Download** dialog: choose **⇩** on a document row, or select rows and use **Download ZIP**. The dialog shows a live A4 preview, the eleven paper choices (Clean paper plus ten finishes) and the final **Download** / **Print / Save PDF** actions, so picking a look and taking the file happen in one place. Ten finishes are layered over the rendered document using CSS filters and SVG texture layers:

1. **Photocopied** — toner grey, hard contrast and speckled edges.
2. **Aged** — sepia paper, foxing spots and a darkened rim.
3. **Water damaged** — damp blotches, tide marks and cool paper.
4. **Coffee ring** — a dried cup ring on a lightly brewed page.
5. **Creased** — folded in three with soft crease shadows.
6. **Fax** — harsh black and white with thermal banding.
7. **Carbon copy** — blue carbon ink on thin copy paper.
8. **Sun-faded** — bleached ink and a washed-out edge.
9. **Ink smudged** — roller smears and blurred ink.
10. **Worn edges** — rubbed brown edges and a dog-eared corner.

The finish is stored on the document (`effect`), so the preview, print/PDF, ZIP export and the downloaded HTML all keep the same look. Choosing a finish for a multi-document download applies it to every selected document. Like the coloured headers, effects print with **Background graphics** enabled.

### Downloads and “Where from”

Files are written through the browser's save picker (`showSaveFilePicker`) when it is available, rather than through the download manager. A file saved this way carries no **Where from** URL in Finder's Get Info. Browsers without the picker (or when it is blocked) fall back to a normal download.

## Scanning (`scan.js`)

Camera or file input, crop, perspective flattening, brightness/contrast clean-up and Tesseract OCR. The resulting image can be attached to any document as an annexure; JPEG exports carry EXIF metadata. The OCR engine is fetched on first use.

## Privacy

- No account, no server, no upload.
- Files are read with the File API, changed in memory and downloaded again.
- The demo session and workspace live in `localStorage` and can be cleared from the header menu.
- “Sample data” is fictional. The sample bank statement is watermarked `SAMPLE` and states that it is not a bank statement.
