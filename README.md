<div align="center">

<img src="logo.png" alt="QuikTools logo" width="76" height="76" />

# QuikTools

**Documents, PDFs, Images, Email Signatures & Local AI — 100% inside your browser.**

*Zero uploads. Zero paywalls. Meet **Quik**, your local AI & document studio assistant.*

[![Live Domain](https://img.shields.io/badge/web-thequiktools.com-161605?style=for-the-badge)](https://thequiktools.com)
[![Privacy](https://img.shields.io/badge/privacy-100%25%20local%20in%20browser-16a34a?style=for-the-badge)](#-privacy--architecture)
[![AI Engine](https://img.shields.io/badge/Local%20AI-WebLLM%20%2B%20Transformers.js-2563eb?style=for-the-badge)](#-home-ai-chat--conversational-studio)
[![License & Free](https://img.shields.io/badge/access-Free%20for%20everyone-f59e0b?style=for-the-badge)](#-support-quiktools)

<p>
  <a href="https://buymeacoffee.com/quiktools" target="_blank" rel="noopener noreferrer">
    <img src="https://cdn.buymeacoffee.com/buttons/v2/default-yellow.png" alt="Buy Me A Coffee" height="44" />
  </a>
</p>

</div>

---

## About This Project & Our Mission

> **We are a small team aiming to expand and make the internet better, simpler, and free for everyone.**

Too many everyday web tools lock basic tasks—making a clean payslip, signing a PDF, removing an image background, or generating a GST/VAT invoice—behind subscriptions, watermarks, or remote server uploads.

**QuikTools** ([thequiktools.com](https://thequiktools.com)) puts an entire office studio inside a single browser tab:

- **No file uploads** — PDFs, scanned IDs, photos, CSVs, and AI prompts run directly on your own CPU/GPU using WebGPU, WebAssembly, Canvas, and IndexedDB / Cache Storage.
- **Instant guest mode** — Open and build right away with no mandatory sign-up. Optional Node.js + PostgreSQL + WebAuthn passkeys add cross-device encrypted workspace sync when you want it.
- **No build step required** — Pure HTML/CSS/Vanilla JS SPA that runs on any static server, Docker container, or VPS.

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

### 2. Home AI Chat & Conversational Studio (`#/local-ai`)

Powered by a hybrid **WebLLM (`@mlc-ai/web-llm`) WebGPU** + **Transformers.js ONNX (WASM/WebGPU)** worker (`ai-worker.js`), supporting both fast small models (`Qwen3 0.6B`) and higher-parameter WebGPU models (`Qwen3 1.7B`, `Qwen2.5 3B`, `Qwen3 4B`, `Qwen2.5 7B`).

What you can do right inside the chat:

- **Create one document or email signature at a time** — Say *"I want to create an invoice"*, *"Create an email signature"*, *"Create a joining letter"*, or *"Create a payslip"*.
- **Guided sidebars without cluttering chat** — Templates/layouts open in the right sidebar and close automatically on selection; branding, line-item forms, stamps, and live scaled previews stay cleanly in the sidebar even if you refresh the preview ten times.
- **Inline chat interactions** — Draw or apply signatures directly inside the interactive chat signature pad, edit headers/bodies inline, format AI responses cleanly, and one-click apply generated copy onto your open document.
- **Call any subtool** — Jump directly to PDF Studio, Scan & OCR, Image Studio, Writing Tools, Bulk CSV Generator, File Tools, or Saved Documents by asking in chat.
- **Auto-troubleshoot & one-time setup** — First-time visitors get inline model setup right inside chat, and stalled WebGPU/download runs automatically recover or fall back cleanly to CPU WASM.

---

### 3. Document Generator — 312 Templates Across 18 Categories (`#/services`)

Every template renders cleanly onto print-ready A4 / A5 / Letter sheets with shared organization branding, 10 letterhead designs, fillable fields, seals/stamps, QR verification codes, watermarks, signatures, and direct **PDF / PNG / JPG / HTML / ZIP** export.

<p align="center">
  <img src="docs/screenshots/docs-generator.png" alt="QuikTools Docs Generator catalogue with 312 templates across 18 categories" width="100%" />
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
  <a href="https://buymeacoffee.com/quiktools" target="_blank" rel="noopener noreferrer">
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

Everything runs client-side in your browser tab. Optional server sync (`server/index.js`) uses HttpOnly sessions, scrypt password hashing, and passkeys (`@simplewebauthn/server`).

---

## Quick Start (Self-Hosting / Development)

### Option 1: Zero-Backend Static Mode

Run directly from any static HTTP server with zero dependencies:

```bash
python3 -m http.server 8080
# Open http://localhost:8080
```

### Option 2: Full Stack with Node.js, PostgreSQL & Passkeys

```bash
cp .env.example .env      # Configure DATABASE_URL, RP_ID, and RP_ORIGIN
npm install
npm run migrate
npm run dev               # Runs on http://localhost:8080
```

### Documentation & Ops Guides

- [VPS Setup Guide](docs/VPS_SETUP.md) — Ubuntu, PostgreSQL, systemd, nginx, TLS, backups, Docker
- [Document Agent](docs/DOCUMENT_AGENT.md) — Form registry discovery and versioning
- [Hermes Telegram Integration](docs/HERMES_TELEGRAM_INTEGRATION.md) & [Hermes Skill Spec](docs/HERMES_SKILL.md)
- [QuickDoc CLI Ops](server/quickdoc_ops.py)

---

<div align="center">
  Made with care for an open, private, and free web · <a href="https://thequiktools.com">thequiktools.com</a>
</div>
