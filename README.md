<div align="center">

<img src="assets/logo.png" alt="QuikTools logo" width="76" height="76" />

# QuikTools

**Documents, PDFs, Images, Email Signatures & Local AI — 100% inside your browser.**

*Zero uploads. Zero paywalls. Meet **Quik**, your local AI & document studio assistant.*

[![Live Domain](https://img.shields.io/badge/web-thequiktools.com-161605?style=for-the-badge)](https://thequiktools.com)
[![Privacy](https://img.shields.io/badge/privacy-100%25%20local%20in%20browser-16a34a?style=for-the-badge)](#-privacy--architecture)
[![AI Engine](https://img.shields.io/badge/Local%20AI-WebLLM%20%2B%20Transformers.js-2563eb?style=for-the-badge)](#-home-ai-chat--conversational-studio)
[![License & Free](https://img.shields.io/badge/access-Free%20for%20everyone-f59e0b?style=for-the-badge)](#-support-quiktools)

<p>
  <a href="https://buymeacoffee.com/Amloh" target="_blank" rel="noopener noreferrer">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="44" />
  </a>
</p>

</div>

---

## About This Project & Our Mission

> **We are a small team aiming to expand and make the internet better, simpler, and free for everyone.**

Too many everyday web tools lock basic tasks—making a clean payslip, signing a PDF, removing an image background, or generating a GST/VAT invoice—behind subscriptions, watermarks, or remote server uploads.

**QuikTools** ([thequiktools.com](https://thequiktools.com)) puts an entire office studio inside a single browser tab:

- **Zero AI setup & no file uploads** — QuikTools is a hosted web application whose AI models run directly inside your browser. Just visit, pick a compatible model (or use the device-recommended default), download once into browser storage, and start working—no Ollama, Python, Docker, local servers, or API keys needed. Non-AI tools work immediately even without downloading a model.
- **Instant guest mode** — Open and build right away with no mandatory sign-up. Optional WebAuthn passkeys add cross-device workspace sync when you want it.
- **Browser-executed utilities** — PDFs, scanned IDs, photos, CSVs, documents, presentations, spreadsheets, and AI prompts run directly on your own CPU/GPU using WebGPU, WebAssembly, Canvas, and browser storage.

---

## Screenshots & Feature Tour

### 1. Start Directly on the Landing Page or Inside Home AI Chat

Type a question, ask to build a document, or launch any subtool straight from the first screen—or enter the **Home · Chat** studio with **Quik**, our on-device assistant.

<p align="center">
  <img src="docs/screenshots/landing-hero.png" alt="QuikTools landing hero with direct Local AI composer" width="100%" />
</p>

<p align="center">
  <img src="docs/screenshots/home-local-ai.png" alt="QuikTools Home Local AI chat with WebLLM and WASM models" width="100%" />
</p>

---

### 2. Home AI Chat & Hosted Tool Harness (`#/local-ai`)

Powered by QuikTools' hosted AI harness and universal tool registry coupled with an in-browser **WebLLM (`@mlc-ai/web-llm`) WebGPU** + **Transformers.js / ONNX Runtime Web (WebGPU/WASM fallback)** inference engine running inside Dedicated Web Workers (`llm.worker.ts`, `onnx.worker.ts`), with curated device-checked tiers: **Lite (0.6B–2B)**, **Standard (3B–4B recommended)**, and **Advanced (7B–8B)**.

What you can do right inside the chat:

- **One-time browser download, automatic reuse** — First-time visitors get an inline compatibility-checked model setup inside chat; subsequent visits automatically detect and load your cached model from browser storage.
- **Create documents, presentations & spreadsheets** — Ask to build structured reports, 16:9 presentation decks, invoices, joining letters, payslips, email signatures, or formula-backed spreadsheets right in chat with live sidebar previews and DOCX / PPTX / PDF / XLSX export.
- **Operate QuikTools utilities via natural language** — Merge, split, extract, rotate, or compress PDFs; resize, crop, convert to WebP, batch-ZIP, or remove backgrounds on images; analyze/format text; or jump directly to any studio.
- **Guided sidebars & inline chat tools** — Draw signatures inline, edit content cleanly, inspect and manage models/storage in the **Models & Storage** sidebar (download, switch, update, offload GPU memory, or delete from disk).
- **Automatic recovery & CPU fallback** — Hardware and storage checks prevent downloading models that exceed device limits, and WebGPU issues gracefully fall back to CPU/WASM.

---

### 3. Document Generator — 312 Templates Across 14 Categories (`#/services`)

Every template renders cleanly onto print-ready A4 / A5 / Letter sheets with shared organization branding, 10 letterhead designs, fillable fields, seals/stamps, QR verification codes, watermarks, signatures, and direct **PDF / PNG / JPG / HTML / ZIP** export.

<p align="center">
  <img src="docs/screenshots/docs-generator.png" alt="QuikTools Docs Generator catalogue with 312 templates across 14 categories" width="100%" />
</p>

Includes Payroll, Joining/Relieving/Experience/Termination Letters, Bonafide & Salary Certificates, Commercial Quotations/Purchase Orders/Proforma Invoices, Legal NDAs & Rent Agreements, Marksheets & Degree Awards, and **Guided Setup** country-aware document packs (`#/guide`).

---

### 4. Email Signature Studio (`#/emailsig`)

Build responsive, inline-CSS table signatures across **26 layouts** (`Classic`, `Card`, `Stacked`, `Modern`, `Gradient`, `Dark panel`, etc.)—both in the standalone studio and conversationally inside Home AI Chat. Copy formatted output directly for Gmail / Outlook, raw HTML, or `.html` download.

<p align="center">
  <img src="docs/screenshots/email-signature.png" alt="QuikTools visual Email Signature builder with 26 layouts and live Gmail preview" width="100%" />
</p>

---

### 5. PDF Studio, File Tools & OCR Scanner (`#/pdftools`, `#/filetools`, `#/scan`)

Edit text/images/signatures on existing PDFs, compress to target file sizes, merge/split/reorder/crop pages, run true pixel-flattened redaction, strip hidden EXIF/PDF metadata, add password protection, or extract text from photos with client-side OCR.

<p align="center">
  <img src="docs/screenshots/pdf-studio.png" alt="QuikTools PDF Studio with editor, compression, true redactor, merge, split and sign" width="100%" />
</p>

---

### 6. Image Studio & Open-Source AI Background Remover (`#/imagestudio`)

Includes **AI Subject Background Removal** (`@imgly/background-removal` ISNet FP16/Quantized in a background worker + `briaai/RMBG-1.4` fallback) with foreground edge decontamination (de-halo), subject preservation tuning, solid color flood-fill mode, transparent PNG / custom backdrop export, plus stitching, passport/ID card sheets, perspective flattening, device mockups, resizing, and lossless/target-KB compression.

<p align="center">
  <img src="docs/screenshots/image-studio.png" alt="QuikTools Image Studio featuring open-source AI Background Remover" width="100%" />
</p>

---

### 7. Region-Aware Invoicing, Tax Books & Bank Reconciliation (`#/invoices`)

Self-contained invoicing ledger (`invoice.js`, `invoice-ui.js`) across **47 jurisdictions** (India GST CGST/SGST/IGST & TDS/TCS, US sales tax, Canada GST/HST/PST, EU/UK VAT, UAE, Australia, Singapore, and more), ageing reports (`receivables` / `payables`), statements of account, and CSV/TXT/PDF read-only bank statement reconciliation.

<p align="center">
  <img src="docs/screenshots/invoicing.png" alt="QuikTools Invoicing and Tax Books workbench" width="100%" />
</p>

---

## Support QuikTools

QuikTools is built and maintained independently by a small team committed to keeping core creative, legal, document, and AI utilities **free, fast, private, and accessible to everyone**.

If QuikTools saved you time or helped your work or business, consider supporting development so we can keep improving existing tools, adding new templates/AI capabilities, and covering infrastructure costs:

<p>
  <a href="https://buymeacoffee.com/Amloh" target="_blank" rel="noopener noreferrer">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee for QuikTools" height="48" />
  </a>
</p>

### Support Requests & Feature Ideas

Need a new document template, country tax preset, file utility, or bug fix?
- Open an issue on GitHub with the label **`support`** or **`template-request`**, including your use case and sample layout details.
- Check the Privacy & Architecture notes at `#/terms` inside the app for full transparency on how data stays on your device.

---

## Privacy & Architecture

| Storage / Key | Purpose | Where It Lives |
| :--- | :--- | :--- |
| `quickdoc-workspace-v1` | Organization brand, roster, documents, stamps & packs | Browser `localStorage` (+ optional user sync) |
| `quickdoc-invoicing-v1` | Invoices, bills, customers, payments & reconciliation | Browser `localStorage` |
| `quickdoc-emailsig-v1` | Email signature fields, layout & preferences | Browser `localStorage` |
| `quiktools-local-ai-prefs-v1` | Selected AI model, length, tone, style & WebGPU/WASM preference | Browser `localStorage` |
| WebLLM / ONNX Caches | Downloaded AI weights & background-removal ISNet masks | Browser Cache Storage / IndexedDB |

Everything runs client-side in your browser tab. Optional server sync (`server/index.js`) uses HttpOnly sessions, scrypt password hashing, and passkeys (`@simplewebauthn/server`). The optional cloud sync and the consent-gated ads are the only parts that talk to a server.

---

## Local Development

```bash
# Full app with server-rendered page metadata on http://localhost:8080
npm install
npm run build:harness
npm run test:harness
npm run check:app
npm run dev
```

A plain static file server does not work for deep links such as `/tools/pdf-studio`: use `npm run dev` (or `npm start`) so page routes get their title and canonical URL.

Production checks: `npm run release:check` runs every required check. The API health probe is `GET /api/health`; container and server steps are in [docs/RUNBOOK.md](docs/RUNBOOK.md) and [docs/VPS_SETUP.md](docs/VPS_SETUP.md).

Third-party scripts: Google Fonts and Google AdSense load only after the visitor accepts the consent banner. Ads are configured with the `GOOGLE_ADS_*` variables in `.env.example`.

### Architecture & Reference Docs

- [Local AI Architecture Guide](docs/LOCAL_AI_ARCHITECTURE.md) — Hosted harness, browser runtime, model tiers, and storage lifecycle
- [Harness Implementation Guide](docs/guide.md) — Detailed engineering architecture for the browser AI runtime, tool registry, and document/slide engines

---

<div align="center">
  Made with care for an open, private, and free web · <a href="https://thequiktools.com">thequiktools.com</a>
</div>
