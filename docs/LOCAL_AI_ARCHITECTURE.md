# QuikTools Local AI Architecture Guide

QuikTools is a **hosted web application with browser-based AI inference**. You do not need to install Ollama, Python, Docker, local API servers, or command-line tools, and you do not need any AI API keys.

## How It Works

1. **Visit QuikTools** in a modern browser. All non-AI utilities (PDF Studio, Image Studio, Document Generator, Presentations, Spreadsheets, File/ZIP tools, Invoicing) work immediately with no model download.
2. **Choose a Model** when you open Local AI chat or the Models & Storage sidebar. QuikTools checks your browser, GPU (WebGPU), memory, and free storage before offering compatible models:
   - **Lite (0.6B–2B):** Best for lighter devices, fast tool selection, short summaries, and CPU/WASM fallback.
   - **Standard (3B–4B):** Recommended default on compatible WebGPU laptops/desktops for document drafting, presentation outlines, spreadsheet help, and multi-step workflows.
   - **Advanced (7B–8B):** Optional for high-memory WebGPU devices needing longer-context planning or heavy writing.
3. **One-Time Browser Download:** Model files download directly into your browser's local cache (Cache API + device metadata). On future visits, QuikTools automatically detects and loads your cached model.
4. **Private Browser Execution:** Inference runs inside isolated Web Workers on your own CPU/GPU. Your prompts and attached files stay in your browser and are never uploaded to a remote LLM.

## Browser-Executed Tools vs. Hosted Services

- **Browser-Executed Tools:** PDF merge/split/extract/rotate/compress/OCR, image resize/crop/convert/compress/batch ZIP/background removal, document and presentation creation/export (DOCX, PPTX, PDF), spreadsheet formulas/export (XLSX, CSV), text formatting/keyword extraction, and ZIP archiving run directly in your browser.
- **Optional Hosted Services:** Optional features that require network access (such as account passkey sync, shared document links, or explicit live web lookup when enabled) are clearly separated and respect your selected Privacy Mode (`Air-gapped`, `Local-first`, or `Connected`).

## Managing Storage & Models

Open **Models & Storage** from the runtime status pill in the top bar to:
- View available browser storage and cached model usage.
- Download, switch, or update compatible models.
- **Offload** a model from GPU/RAM when you want to free memory while keeping its downloaded files cached on disk.
- **Delete from disk** whenever you want to remove cached model weights from your browser.
