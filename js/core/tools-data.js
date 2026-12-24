/* ============================================================
   QuikTools — Public tool catalogue
   Shared by the landing showcase and the /tools pages.
   Each entry powers a full SEO detail page.
   ============================================================ */
'use strict';

const QDToolsCatalog = (function () {
  const tools = [
    {
      slug: 'local-ai',
      name: 'Quik Local AI',
      fullName: 'Quik Local AI Chat',
      icon: 'sparkle',
      route: '#/local-ai',
      kicker: 'AI assistant',
      tagline: 'Private AI chat that runs inside your browser.',
      summary: 'Ask questions, draft letters, summarize notes, edit copy, and build documents with an AI assistant that runs on your own device. Models load once into browser storage, then work offline with no account and no server uploads.',
      highlights: ['Private by default', 'WebGPU + WASM', 'Works offline after setup', 'Drafts and edits documents'],
      features: [
        { title: 'Chat with a local model', desc: 'Run small to large language models directly in the browser tab through WebGPU or WebAssembly.' },
        { title: 'Draft real documents', desc: 'Create invoices, joining letters, emails, and summaries from plain instructions without leaving the page.' },
        { title: 'Improve existing text', desc: 'Ask for a shorter version, a friendlier tone, a grammar pass, or a clear list of action points.' },
        { title: 'Pick the AI action', desc: 'Use built-in chips for summaries, rewrites, extraction, and document creation so you do not have to write long prompts.' },
        { title: 'Keep files on device', desc: 'Attached files are read locally in the browser. Nothing is sent to a remote AI API.' }
      ],
      steps: [
        { title: 'Open Local AI', desc: 'Start the private chat from the landing page or the workspace sidebar.' },
        { title: 'Download a model once', desc: 'Choose a model size that fits your device. The weights are cached in browser storage for offline use.' },
        { title: 'Type or attach', desc: 'Write a normal request or attach a supported document for a local summary, edit, or rewrite.' },
        { title: 'Use the result', desc: 'Copy the answer, continue the conversation, or send the draft into a document workflow.' }
      ],
      included: [
        { label: 'Private chat', href: '#/local-ai' },
        { label: 'Document drafting', href: '#/local-ai' },
        { label: 'Summaries and rewrites', href: '#/local-ai' },
        { label: 'Offline model cache', href: '#/local-ai' }
      ],
      bestFor: ['Drafting emails and letters from a short brief', 'Summarizing private notes without uploading them', 'Rewriting text when you do not want a cloud subscription', 'Editing on a laptop after the model has been cached'],
      faqs: [
        { q: 'Does Local AI send my text to a server?', a: 'No. The model runs inside the browser tab. Your prompt and attachments stay on your device.' },
        { q: 'Do I need an account?', a: 'No account is needed. You can download a model and chat as a guest. An optional account is only for syncing workspace data.' },
        { q: 'Can it work without internet?', a: 'Yes, after the model weights have downloaded once. The cached model can run offline in a supported browser.' },
        { q: 'Which devices work best?', a: 'A modern browser with WebGPU gives the fastest results. WebAssembly fallback works on more devices at a slower speed.' }
      ],
      related: ['writing-tools', 'doc-generator', 'prompt-generator']
    },
    {
      slug: 'doc-generator',
      name: 'Document Generator',
      fullName: 'Payslip, Letter & Document Generator',
      icon: 'docs',
      route: '#/services',
      kicker: 'Documents',
      tagline: '312 printable templates for work, money, and life.',
      summary: 'Create payslips, offer letters, joining letters, NDAs, rent agreements, invoices, certificates, and more with editable fields and print-ready formatting. Save your company details once and reuse them across every document.',
      highlights: ['312 templates', '14 categories', 'Print-ready PDF output', 'Brand details saved once'],
      features: [
        { title: 'Large template library', desc: 'Choose from templates for HR, payroll, business, legal, personal, tax, and immigration needs.' },
        { title: 'Fill and edit instantly', desc: 'Open a template, edit every field, add your logo and accent colour, then preview the page before export.' },
        { title: 'Brand consistency', desc: 'Set your name, address, logo, and brand colour once in Branding and apply them to every document.' },
        { title: 'Team and people records', desc: 'Keep employee details in one roster so payslips and letters do not need the same information typed twice.' },
        { title: 'Clean PDF export', desc: 'Download a print-ready PDF or use the browser print dialog with page layout already handled.' }
      ],
      steps: [
        { title: 'Pick a template', desc: 'Browse the catalogue by category or search for the document you need.' },
        { title: 'Fill the fields', desc: 'Enter names, dates, amounts, and notes. The live preview updates as you type.' },
        { title: 'Add your branding', desc: 'Apply your logo, letterhead, and accent colour from the saved workspace settings.' },
        { title: 'Export or print', desc: 'Download a clean PDF, print it, or keep it in the document library for later edits.' }
      ],
      included: [
        { label: 'Payslips', href: '#/services' },
        { label: 'Offer and joining letters', href: '#/services' },
        { label: 'NDAs and rent agreements', href: '#/services' },
        { label: 'Certificates and receipts', href: '#/services' },
        { label: 'Invoices and purchase orders', href: '#/invoices' }
      ],
      bestFor: ['Small businesses that need payslips and HR letters', 'Freelancers creating agreements and receipts', 'Families preparing rent, school, or travel documents', 'Teams that want consistent letterheads without design work'],
      faqs: [
        { q: 'Are the templates free to download?', a: 'Yes. You can fill, preview, and download documents without a watermark or subscription.' },
        { q: 'Do I need to upload anything?', a: 'No. The forms and preview stay in your browser. Nothing is sent to a server.' },
        { q: 'Can I edit a document after saving it?', a: 'Yes. Documents saved in your workspace can be reopened and edited later.' },
        { q: 'Can I use my own logo?', a: 'Yes. Add it once in Branding and it appears on the documents that support letterheads.' }
      ],
      related: ['invoicing', 'email-signature', 'guided-setup']
    },
    {
      slug: 'writing-tools',
      name: 'Writing Tools',
      fullName: 'Offline Writing Tools Suite',
      icon: 'pen',
      route: '#/writing',
      kicker: 'Writing',
      tagline: 'Paraphrase, correct, summarize, and cite in one studio.',
      summary: 'An offline writing workspace with a paraphraser, grammar checker, AI detector, humanizer, plagiarism checker, translator, summarizer, and citation generator. Keep drafts beside each output and compare modes without paying per word.',
      highlights: ['11 tools in one workspace', 'No word caps', 'Side-by-side editor', 'Runs in the browser'],
      features: [
        { title: 'Paraphraser with modes', desc: 'Rewrite in Standard, Fluency, Formal, Academic, Simple, Creative, Expand, Shorten, or Humanize styles.' },
        { title: 'Grammar and clarity', desc: 'Fix spelling, grammar, punctuation, repeated words, passive voice, and extra spacing in one pass.' },
        { title: 'Summarize long text', desc: 'Turn notes, articles, or reports into bullets, a paragraph, an executive brief, or action items.' },
        { title: 'Citations and translation', desc: 'Format APA, MLA, Chicago, IEEE, Harvard, and BibTeX references, and translate into multiple languages.' },
        { title: 'Local checks', desc: 'Run AI-risk, originality, and grammar analysis offline, then use the local model for deeper rewrites when cached.' }
      ],
      steps: [
        { title: 'Choose a writing tool', desc: 'Pick a tool from the left rail, such as Paraphraser, Grammar Checker, or Summarizer.' },
        { title: 'Paste your text', desc: 'Type or paste a paragraph, or import a TXT, DOCX, or text-based PDF file.' },
        { title: 'Pick a mode', desc: 'Choose a tone, length, language, or rewriting mode that fits the task.' },
        { title: 'Compare and export', desc: 'Review the output beside your source, apply changes, and export as TXT or Markdown.' }
      ],
      included: [
        { label: 'Paraphraser', href: '#/writing/paraphraser' },
        { label: 'Grammar checker', href: '#/writing/grammar' },
        { label: 'AI detector', href: '#/writing/ai_detector' },
        { label: 'Humanizer', href: '#/writing/humanizer' },
        { label: 'Summarizer', href: '#/writing/summarizer' },
        { label: 'Translator and citations', href: '#/writing' }
      ],
      bestFor: ['Students who want grammar and paraphrase help offline', 'Content writers editing long drafts', 'Job seekers polishing resumes and cover letters', 'Teams that need quick summaries and citations'],
      faqs: [
        { q: 'Are there word limits?', a: 'No. The writing tools do not charge by word or cut off long inputs.' },
        { q: 'Does it need an internet connection?', a: 'The page loads from the site once. Many checks run locally without any network request, and cached models can rewrite offline.' },
        { q: 'Can I compare two rewrite modes?', a: 'Yes. The compare view runs two paraphrase modes side by side on the same source text.' },
        { q: 'Is my draft stored on a server?', a: 'No. Your source text stays in the browser, and local history stays on your device.' }
      ],
      related: ['prompt-generator', 'local-ai', 'doc-generator']
    },
    {
      slug: 'prompt-generator',
      name: 'Prompt Generator',
      fullName: 'Prompt Generator with Inline Word Choices',
      icon: 'comment',
      route: '#/promptgen',
      kicker: 'Prompts',
      tagline: 'Turn any idea into a detailed prompt you can edit by clicking.',
      summary: 'Write a short idea and get a full prompt for photos, art, writing, marketing, code, video, music, business, or education. Every verb, noun, and setting in the result is clickable, so you can swap words and refine the prompt without rewriting it.',
      highlights: ['10 prompt categories', 'Auto category detection', 'Clickable verbs and nouns', 'One-click copy'],
      features: [
        { title: 'Any category', desc: 'Generate prompts for photos, illustrations, copy, ads, code, video, music, business plans, lessons, and general tasks.' },
        { title: 'Inline dropdown choices', desc: 'Click any highlighted verb, noun, or setting to see related words and pick the one you want.' },
        { title: 'Detailed by default', desc: 'Each prompt includes style, lighting, mood, structure, quality, and constraints that make the brief usable.' },
        { title: 'Smart category detection', desc: 'The tool reads your query and picks the right prompt structure automatically, or you can choose a category yourself.' },
        { title: 'Example chips', desc: 'Start from a ready-made query and see how the generator adapts to different kinds of work.' }
      ],
      steps: [
        { title: 'Write a short query', desc: 'Describe the subject, scene, product, or task in a few words.' },
        { title: 'Pick a category', desc: 'Keep Auto detect or choose a category such as Photo, Writing, Code, or Music.' },
        { title: 'Click highlighted words', desc: 'Open any dropdown in the prompt and swap a verb, noun, lens, length, or other setting.' },
        { title: 'Copy the prompt', desc: 'Copy the finished prompt with the exact words you selected.' }
      ],
      included: [
        { label: 'Photo and image prompts', href: '#/promptgen' },
        { label: 'Art and illustration prompts', href: '#/promptgen' },
        { label: 'Writing and marketing prompts', href: '#/promptgen' },
        { label: 'Code and video prompts', href: '#/promptgen' },
        { label: 'Music, business, and education prompts', href: '#/promptgen' }
      ],
      bestFor: ['Creating image prompts with camera and lighting details', 'Writing clear briefs for AI writing tools', 'Building ad or video prompt variations quickly', 'Teaching students how to write specific instructions'],
      faqs: [
        { q: 'How do the inline dropdowns work?', a: 'Click a highlighted word in the prompt. A small list opens with related verbs, nouns, or settings. Pick one and the prompt updates immediately.' },
        { q: 'Is this an AI model?', a: 'No. The generator uses structured templates and word banks, so it is instant and works without a model download.' },
        { q: 'Can I use the prompt in other tools?', a: 'Yes. Copy button copies the prompt as plain text ready to paste into any AI tool.' },
        { q: 'Does the copied prompt include all the options?', a: 'No. It copies the prompt with the words you selected, not the full dropdown list.' }
      ],
      related: ['writing-tools', 'local-ai', 'image-studio']
    },
    {
      slug: 'invoicing',
      name: 'Invoicing',
      fullName: 'Invoice, Bill & Reconciliation Generator',
      icon: 'invoice',
      route: '#/invoices',
      kicker: 'Business',
      tagline: 'Tax-ready invoices, bills, and statements across 47 regions.',
      summary: 'Create professional invoices with automatic GST, VAT, and sales tax calculation. Track purchase bills, customer statements, payables, receivables, and bank reconciliation without uploading your books.',
      highlights: ['47 tax regions', 'GST, VAT and sales tax', 'Bills and statements', 'Client-side books'],
      features: [
        { title: 'Region-aware tax', desc: 'Choose your jurisdiction and let the invoice calculate the right tax labels, rates, and totals.' },
        { title: 'Professional invoice layout', desc: 'Add your logo, client details, line items, notes, and payment terms, then export a clean PDF.' },
        { title: 'Purchase bills and payables', desc: 'Record vendor bills, track due dates, and review ageing from the same workspace.' },
        { title: 'Statements and reconciliation', desc: 'Generate customer statements with running balances and match bank statement rows against your records.' },
        { title: 'Local bookkeeping', desc: 'Invoices and ledgers stay in browser storage. Export a workspace backup when you need a copy.' }
      ],
      steps: [
        { title: 'Add your business details', desc: 'Set your name, address, tax number, logo, and default currency in Branding.' },
        { title: 'Create an invoice', desc: 'Add the client, line items, quantities, rates, and payment terms. Tax is calculated for your region.' },
        { title: 'Track payments', desc: 'Mark paid invoices, record purchase bills, and watch receivables and payables update.' },
        { title: 'Export and reconcile', desc: 'Download PDF invoices or statements, then match bank rows against your records.' }
      ],
      included: [
        { label: 'Tax invoices', href: '#/invoices' },
        { label: 'Purchase bills', href: '#/bills' },
        { label: 'Statements of account', href: '#/statement' },
        { label: 'Receivables and payables', href: '#/invoices' },
        { label: 'Bank reconciliation', href: '#/reconcile' }
      ],
      bestFor: ['Freelancers billing clients in different regions', 'Small businesses tracking invoices and vendor bills', 'Accountants preparing customer statements', 'Teams that want quick PDFs without accounting software'],
      faqs: [
        { q: 'Which tax regions are supported?', a: 'The invoice tool includes tax settings for 47 jurisdictions, including India GST, UK and EU VAT, US sales tax, UAE VAT, and Singapore GST.' },
        { q: 'Can I record purchase bills?', a: 'Yes. Use the Purchase bills section to record vendor bills and track payable ageing.' },
        { q: 'Are my invoices uploaded to a server?', a: 'No. In guest mode the data stays in your browser. Only data you explicitly save to an account or share link is stored online.' },
        { q: 'Can I export customer statements?', a: 'Yes. Generate a statement of account with a running balance and print or save it as PDF.' }
      ],
      related: ['doc-generator', 'bulk-create', 'email-signature']
    },
    {
      slug: 'bulk-create',
      name: 'Bulk Create',
      fullName: 'Bulk CSV & Batch Document Generator',
      icon: 'layers',
      route: '#/bulk',
      kicker: 'Automation',
      tagline: 'Turn one sheet into hundreds of documents, or a folder into a CSV.',
      summary: 'Upload a CSV or spreadsheet to create hundreds of numbered certificates, payslips, or custom PDFs in one ZIP. You can also drop a folder of PDFs and scans to extract structured rows into a CSV table.',
      highlights: ['CSV to PDF batches', 'Folder to CSV extract', 'ZIP download', 'Column mapping preview'],
      features: [
        { title: 'Batch document creation', desc: 'Map spreadsheet columns to template fields and generate one PDF per row in a single download.' },
        { title: 'Extract tables from files', desc: 'Add a set of PDFs or scans and pull common fields into a structured CSV spreadsheet.' },
        { title: 'Column mapping', desc: 'Preview how spreadsheet columns line up with document fields before you generate the batch.' },
        { title: 'ZIP packaging', desc: 'Receive every finished PDF in one clean ZIP file with numbered file names.' },
        { title: 'Local processing', desc: 'Files are read and built in the browser, so large batches do not need a server upload.' }
      ],
      steps: [
        { title: 'Pick a mode', desc: 'Choose CSV to PDF documents or extract data from files into CSV.' },
        { title: 'Upload your source', desc: 'Drop a CSV, XLSX sheet, or a folder of source PDFs.' },
        { title: 'Map the columns', desc: 'Match each column or extracted field to the target output.' },
        { title: 'Generate and download', desc: 'Create the batch, preview the row count, and download the ZIP or CSV.' }
      ],
      included: [
        { label: 'Certificates in bulk', href: '#/bulk' },
        { label: 'Payslip batches', href: '#/bulk' },
        { label: 'PDF and scan to CSV', href: '#/bulk' },
        { label: 'CSV column mapping', href: '#/bulk' }
      ],
      bestFor: ['Schools issuing certificates to many students', 'Offices printing payslips for a full team', 'Researchers extracting data from repeated PDFs', 'Event teams making customized passes or letters'],
      faqs: [
        { q: 'Can I use Excel files?', a: 'Yes. Upload a CSV or XLSX sheet and map the columns to the fields used by the batch template.' },
        { q: 'How are the PDFs delivered?', a: 'Each row produces one PDF, and the full set downloads as a ZIP archive.' },
        { q: 'Can I pull data from scanned PDFs?', a: 'Yes, the extraction mode can read supported PDFs and scans and place common fields into a CSV table. Check the preview before export.' },
        { q: 'Do batch files leave my device?', a: 'No. File reading and document generation happen in your browser.' }
      ],
      related: ['doc-generator', 'invoicing', 'file-tools']
    },
    {
      slug: 'guided-setup',
      name: 'Guided Setup',
      fullName: 'Guided Document Checklists',
      icon: 'award',
      route: '#/guide',
      kicker: 'Checklists',
      tagline: 'Country-aware checklists that turn into complete document packs.',
      summary: 'Pick a goal such as a work visa, relocation, onboarding, or tax filing. Guided Setup builds an ordered checklist for your destination and creates the matching documents with sample data ready to edit.',
      highlights: ['Country-aware steps', 'Ordered document packs', 'Sample data included', 'Works for visas, HR, travel, tax'],
      features: [
        { title: 'Goal-based journeys', desc: 'Start from a real task like a student visa, new hire onboarding, or annual tax filing.' },
        { title: 'Country-specific order', desc: 'The checklist adapts to the country you choose and puts forms in a sensible order.' },
        { title: 'Create every document', desc: 'Open each required letter, form, or checklist with sample content you can replace.' },
        { title: 'Progress tracking', desc: 'Tick off finished items and keep the pack together in your workspace.' },
        { title: 'Reusable packs', desc: 'Save the set and reuse it for another employee, traveler, or application.' }
      ],
      steps: [
        { title: 'Choose a journey', desc: 'Pick the outcome you need, such as a visa pack, onboarding set, or tax checklist.' },
        { title: 'Select the country', desc: 'Choose the destination or region so the checklist shows the right documents.' },
        { title: 'Review the steps', desc: 'Read the ordered list and open any document that needs to be prepared.' },
        { title: 'Complete the pack', desc: 'Fill the documents, export them, and mark each checklist item as done.' }
      ],
      included: [
        { label: 'Visa and travel packs', href: '#/guide' },
        { label: 'HR onboarding packs', href: '#/guide' },
        { label: 'Relocation checklists', href: '#/guide' },
        { label: 'Tax document packs', href: '#/guide' }
      ],
      bestFor: ['People preparing a visa or relocation file', 'HR teams onboarding a new employee', 'Families organizing travel or school paperwork', 'Freelancers collecting tax documents in order'],
      faqs: [
        { q: 'How is Guided Setup different from the document catalogue?', a: 'Guided Setup starts from a goal and tells you which documents to prepare and in what order. The catalogue lists every template on its own.' },
        { q: 'Are the documents ready to edit?', a: 'Yes. Each item opens a matching document with sample wording and fields you can replace.' },
        { q: 'Does it cover my country?', a: 'The checklist adapts to the destination you choose. Check the official requirements for your case before submitting.' },
        { q: 'Is my personal data uploaded?', a: 'No. Checklist progress and documents stay in your browser unless you choose to save them to an account.' }
      ],
      related: ['doc-generator', 'invoicing', 'local-ai']
    },
    {
      slug: 'email-signature',
      name: 'Email Signature',
      fullName: 'HTML Email Signature Generator',
      icon: 'mail',
      route: '#/emailsig',
      kicker: 'Outreach',
      tagline: 'Build a clean HTML signature for Gmail and Outlook.',
      summary: 'Create a responsive email signature with your logo, headshot, contact details, social links, and call-to-action button. Choose from 26 inline-CSS layouts and copy the formatted signature straight into Gmail or Outlook.',
      highlights: ['26 layouts', 'Inline CSS for email', 'Headshot and logo upload', 'Copy for Gmail and Outlook'],
      features: [
        { title: '26 signature layouts', desc: 'Pick a horizontal, stacked, card, or compact layout that fits your brand.' },
        { title: 'Logo and headshot', desc: 'Upload a company mark and photo, then adjust size and spacing with a live preview.' },
        { title: 'Contact and social links', desc: 'Add phone, email, website, address, and social icons with clickable links.' },
        { title: 'Inline-CSS output', desc: 'The copied HTML uses inline styles so it renders correctly inside email clients.' },
        { title: 'Rich copy and download', desc: 'Copy rich formatted HTML for Gmail or Outlook, copy the source, or download an HTML file.' }
      ],
      steps: [
        { title: 'Pick a layout', desc: 'Browse the layout gallery and choose a signature style.' },
        { title: 'Enter your details', desc: 'Fill your name, role, company, phone, email, and website.' },
        { title: 'Add images and links', desc: 'Upload your logo or headshot and add social or call-to-action links.' },
        { title: 'Copy to your email', desc: 'Copy the rich signature and paste it into Gmail or Outlook settings.' }
      ],
      included: [
        { label: 'HTML signature templates', href: '#/emailsig' },
        { label: 'Logo and headshot upload', href: '#/emailsig' },
        { label: 'Social icon links', href: '#/emailsig' },
        { label: 'Call-to-action button', href: '#/emailsig' }
      ],
      bestFor: ['Small teams that want matching signatures', 'Founders and freelancers adding a professional sign-off', 'Sales teams with booking or website links', 'Anyone moving away from plain text email signatures'],
      faqs: [
        { q: 'Will the signature work in Gmail?', a: 'Yes. The copied signature uses inline CSS and table-based layout so it holds its shape when pasted into Gmail.' },
        { q: 'Does it work in Outlook?', a: 'Yes. Paste the rich signature into Outlook settings. You can also download the HTML file for manual setup.' },
        { q: 'Are my logo and photo uploaded?', a: 'Images are read in the browser for the preview and export. Nothing is uploaded to a server.' },
        { q: 'Can I edit the signature later?', a: 'Keep the page data or save the HTML file. You can rebuild or tweak it any time.' }
      ],
      related: ['doc-generator', 'invoicing', 'local-ai']
    },
    {
      slug: 'pdf-studio',
      name: 'PDF Studio',
      fullName: 'PDF Editor, Compressor & Signing Studio',
      icon: 'pdf',
      route: '#/pdftools',
      kicker: 'PDF',
      tagline: 'Edit, compress, sign, redact, and merge PDFs with no watermark.',
      summary: 'A complete PDF workbench in your browser. Add text and images, whiteout mistakes, fill and sign forms, compress to an exact KB or MB target, merge or split pages, black out private text permanently, or convert a PDF to editable Word.',
      highlights: ['No watermark', 'Exact target file size', 'Permanent redaction', 'Files stay on device'],
      features: [
        { title: 'Edit PDF pages', desc: 'Place text boxes, whiteout blocks, images, stamps, and handwritten signatures on any page.' },
        { title: 'Compress to a size limit', desc: 'Shrink a PDF or fit it under an exact KB or MB limit for portals and email.' },
        { title: 'Merge, split, crop, rotate', desc: 'Combine files, extract page ranges, reorder pages, or fix sideways scans.' },
        { title: 'Fill and sign', desc: 'Draw or type a signature, add dates, fill form text, and export a flat signed PDF.' },
        { title: 'Redact and convert', desc: 'Permanently remove sensitive text or export a PDF into an editable DOCX file.' }
      ],
      steps: [
        { title: 'Open a PDF or pick a tool', desc: 'Drop a file into the studio or choose a task such as Compress, Merge, or Edit.' },
        { title: 'Make your changes', desc: 'Use the visual editor to edit pages, fill forms, add a signature, or set a compression target.' },
        { title: 'Check the preview', desc: 'Review the pages and confirm the output size or page order before export.' },
        { title: 'Download the result', desc: 'Save the clean PDF with no watermark and no server upload.' }
      ],
      included: [
        { label: 'PDF editor', href: '#/pdftools/editor' },
        { label: 'Compress PDF', href: '#/pdftools/compress' },
        { label: 'Compress to exact size', href: '#/pdftools/targetcompress' },
        { label: 'Merge PDF', href: '#/pdftools/merge' },
        { label: 'Split PDF', href: '#/pdftools/split' },
        { label: 'Fill and sign', href: '#/pdftools/fillsign' },
        { label: 'Permanent redaction', href: '#/pdftools/redact' },
        { label: 'PDF to Word', href: '#/pdftools/toword' }
      ],
      bestFor: ['Job applications that need a smaller PDF', 'Signing and filling official forms', 'Removing confidential details before sharing', 'Combining invoices, reports, and scans'],
      faqs: [
        { q: 'Is there a watermark on exported PDFs?', a: 'No. The PDF tools export clean files without adding a watermark.' },
        { q: 'Does compression keep the text readable?', a: 'The compressor targets file size while preserving page content. Review the result before sending it.' },
        { q: 'Is redaction permanent?', a: 'Yes. The redaction tool flattens pages to pixels so hidden text cannot be selected or recovered.' },
        { q: 'Are my PDFs uploaded?', a: 'No. Files are opened and changed inside the browser tab. Closing the tab clears them.' }
      ],
      related: ['file-tools', 'image-studio', 'scan-ocr']
    },
    {
      slug: 'image-studio',
      name: 'Image Studio',
      fullName: 'Image Editor, Background Remover & ID Photo Maker',
      icon: 'image',
      route: '#/imagestudio',
      kicker: 'Images',
      tagline: 'Remove backgrounds, make ID photos, and compress images exactly.',
      summary: 'A browser image studio with background removal, exact-KB compression, passport and ID card print sheets, resizing, cropping, collage stitching, format conversion, and metadata stripping. AI models run locally in the browser.',
      highlights: ['Local AI background removal', 'Exact KB compression', 'Passport and ID sheets', 'No image uploads'],
      features: [
        { title: 'AI background remover', desc: 'Cut out a subject to a transparent PNG, then clean edges or add a solid backdrop.' },
        { title: 'Compress to exact KB', desc: 'Fit a photo under a specific file-size limit for forms, portals, and applications.' },
        { title: 'Passport and ID sheets', desc: 'Crop to 35x45mm, 2x2 inch, or ID card sizes and tile them on a printable sheet.' },
        { title: 'Resize, crop, and stitch', desc: 'Change pixel dimensions, crop to a ratio, combine screenshots, or make a simple collage.' },
        { title: 'Strip metadata and convert', desc: 'Remove EXIF and GPS tags, or convert HEIC, WebP, PNG, and JPG files locally.' }
      ],
      steps: [
        { title: 'Choose an image tool', desc: 'Open Background Remover, Compress, Passport Photos, Resize, or another image task.' },
        { title: 'Drop an image', desc: 'Select a JPG, PNG, WebP, or supported HEIC file from your device.' },
        { title: 'Adjust the settings', desc: 'Pick the target size, crop ratio, backdrop colour, or print sheet layout.' },
        { title: 'Download the result', desc: 'Save the processed image as PNG, JPG, or a print-ready sheet.' }
      ],
      included: [
        { label: 'AI background remover', href: '#/imagestudio/bg' },
        { label: 'Compress image to KB', href: '#/imagestudio/compress' },
        { label: 'Passport photos', href: '#/imagestudio/passport' },
        { label: 'ID card sheets', href: '#/imagestudio/idsheet' },
        { label: 'Resize image', href: '#/imagestudio/resize' },
        { label: 'Strip EXIF metadata', href: '#/imagestudio/metadata' }
      ],
      bestFor: ['Applying for documents that demand a specific photo size', 'Sellers creating clean product photos', 'Designers making quick profile images or collages', 'Anyone removing GPS data before sharing a photo'],
      faqs: [
        { q: 'Does the background remover upload my photo?', a: 'No. The open-source model runs inside your browser and the image stays on your device.' },
        { q: 'How does exact-KB compression work?', a: 'The tool adjusts quality and dimensions to get under your target size such as 50 KB, 200 KB, or 2 MB.' },
        { q: 'What sizes are supported for passport photos?', a: 'It includes common formats such as 35x45mm and 2x2 inch, plus ID card sizes and printable sheets.' },
        { q: 'Can I remove hidden GPS data?', a: 'Yes. The metadata tool strips EXIF and location tags from supported image files.' }
      ],
      related: ['pdf-studio', 'scan-ocr', 'file-tools']
    },
    {
      slug: 'scan-ocr',
      name: 'Scan & OCR',
      fullName: 'Document Scanner & Online OCR',
      icon: 'scan',
      route: '#/scan',
      kicker: 'Capture',
      tagline: 'Photograph a page, clean it, and pull out editable text.',
      summary: 'Use a camera or file upload to capture a page, fix perspective and contrast, and extract text with offline OCR. Send the cleaned scan or text straight into a document workflow without uploading it to a server.',
      highlights: ['Camera or file capture', 'Edge and contrast cleanup', 'Offline OCR', 'Attach scans to documents'],
      features: [
        { title: 'Capture from camera or file', desc: 'Take a photo on a phone or add a JPG, PNG, or PDF page from your device.' },
        { title: 'Deskew and crop', desc: 'Find page edges, correct perspective, and remove the background for a cleaner scan.' },
        { title: 'Read text with OCR', desc: 'Extract editable text from receipts, printed pages, notes, and screenshots using local OCR.' },
        { title: 'Copy or send forward', desc: 'Copy the text, export it, or use the scan in a document or PDF workflow.' },
        { title: 'Private by design', desc: 'OCR runs in the browser, so sensitive documents are not sent to an OCR API.' }
      ],
      steps: [
        { title: 'Add a page', desc: 'Upload an image or PDF, or open the camera capture from a supported phone.' },
        { title: 'Clean the scan', desc: 'Crop to the page, adjust rotation, and boost contrast for clear text.' },
        { title: 'Run OCR', desc: 'Start the offline OCR pass and review the extracted text.' },
        { title: 'Use the text', desc: 'Copy it, download it, or continue in a document editor.' }
      ],
      included: [
        { label: 'Camera document scanner', href: '#/scan' },
        { label: 'Image to text OCR', href: '#/scan' },
        { label: 'Deskew and crop', href: '#/scan' },
        { label: 'Scan cleanup', href: '#/scan' }
      ],
      bestFor: ['Turning a photographed receipt into text', 'Copying text from a printed page or screenshot', 'Cleaning a phone photo before attaching it', 'Extracting notes from a scanned PDF when possible'],
      faqs: [
        { q: 'Does OCR work offline?', a: 'Yes. The scanner uses Tesseract OCR assets in the browser, and the language data can run locally after it loads.' },
        { q: 'Can I scan with my phone?', a: 'On a supported device, open the scan tool and use the camera capture option. You can also upload a photo.' },
        { q: 'Are scans uploaded?', a: 'No. Images and OCR text stay in the browser tab unless you choose to save a document to your workspace.' },
        { q: 'How accurate is OCR?', a: 'Clear, straight, well-lit text gives the best result. Use crop and contrast tools before running OCR.' }
      ],
      related: ['pdf-studio', 'image-studio', 'file-tools']
    },
    {
      slug: 'file-tools',
      name: 'File Tools',
      fullName: 'Metadata Editor, EXIF Stripper & PDF Security',
      icon: 'shield',
      route: '#/filetools',
      kicker: 'Security',
      tagline: 'Inspect metadata, remove hidden tags, and protect PDFs.',
      summary: 'Read and rewrite PDF and PNG metadata, clone metadata from one PDF onto another, strip EXIF data, and protect PDFs with AES-256 encryption or local password recovery. Files are opened and changed in your browser.',
      highlights: ['PDF and PNG metadata', 'EXIF and GPS removal', 'AES-256 PDF lock', 'Local password recovery'],
      features: [
        { title: 'Inspect and edit metadata', desc: 'View title, author, subject, keywords, creator, and timestamps inside PDF and PNG files.' },
        { title: 'Clone metadata', desc: 'Copy metadata from one PDF to another and choose which fields to carry over.' },
        { title: 'Strip private tags', desc: 'Remove PNG text fields, EXIF data, or hidden location details before sharing a file.' },
        { title: 'Encrypt with permissions', desc: 'Add an AES-256 password and set printing, copying, editing, and annotation permissions.' },
        { title: 'Local recovery', desc: 'Recover a forgotten PDF password on your own device with a dictionary, pattern, or PIN search.' }
      ],
      steps: [
        { title: 'Choose a file tool', desc: 'Open PDF metadata, PNG metadata, Password and permissions, or Password recovery.' },
        { title: 'Drop the file', desc: 'Select a PDF or PNG from your device. The contents are read locally.' },
        { title: 'Edit or protect', desc: 'Change fields, strip metadata, or set a password and permissions.' },
        { title: 'Download the copy', desc: 'Save the updated file with metadata or encryption applied.' }
      ],
      included: [
        { label: 'PDF metadata editor', href: '#/filetools' },
        { label: 'PNG metadata editor', href: '#/filetools' },
        { label: 'EXIF stripper', href: '#/imagestudio/metadata' },
        { label: 'PDF password protection', href: '#/filetools' },
        { label: 'Local password recovery', href: '#/filetools' }
      ],
      bestFor: ['Removing author details before sharing a draft', 'Stripping GPS data from a photo', 'Locking a PDF with a password and permissions', 'Recovering a password on a file you own'],
      faqs: [
        { q: 'Does metadata editing upload my file?', a: 'No. The tool reads and rewrites the file in the browser and downloads the result.' },
        { q: 'Which encryption does PDF protection use?', a: 'You can choose AES-256, AES-128, or legacy RC4-128. AES-256 is the recommended option for current readers.' },
        { q: 'Can I remove EXIF from a PNG?', a: 'Yes. The metadata editor lets you clear PNG text fields and custom chunks.' },
        { q: 'Is password recovery guaranteed?', a: 'No. It tries supported search patterns locally and only works on files you have permission to open.' }
      ],
      related: ['pdf-studio', 'image-studio', 'scan-ocr']
    }
  ];

  const groups = [
    {
      id: 'create-write',
      kicker: 'All tools · Create & write',
      title: ['Everything you need', 'to create and write.'],
      intro: 'Start with a private AI assistant, turn a rough idea into a detailed prompt, and move straight into letters, payslips, and polished writing. Every tool runs inside this browser tab.',
      ui: 'local-ai',
      features: ['doc-generator', 'writing-tools', 'prompt-generator']
    },
    {
      id: 'process-deliver',
      kicker: 'All tools · Process & deliver',
      title: ['Bill, batch, and organize', 'your work in one place.'],
      intro: 'Create tax-ready invoices, build documents in bulk, follow a country-aware checklist, and finish with a clean HTML email signature. No accounting login and no uploads.',
      ui: 'invoicing',
      features: ['bulk-create', 'guided-setup', 'email-signature']
    },
    {
      id: 'edit-convert',
      kicker: 'All tools · Edit & convert',
      title: ['Edit files and photos', 'without a watermark.'],
      intro: 'Change PDF pages, compress to a target size, sign forms, remove photo backgrounds, make passport photos, and strip hidden metadata. Files never leave your device.',
      ui: 'pdf-studio',
      features: ['image-studio', 'scan-ocr', 'file-tools']
    }
  ];

  const bySlug = {};
  tools.forEach((tool) => { bySlug[tool.slug] = tool; });
  const ordered = groups.reduce((list, group) => {
    list.push(group.ui);
    group.features.forEach((slug) => list.push(slug));
    return list;
  }, []);

  return { tools, groups, bySlug, ordered };
})();

if (typeof window !== 'undefined') window.QDToolsCatalog = QDToolsCatalog;
