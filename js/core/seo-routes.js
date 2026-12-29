/* ============================================================
   QuikTools — Isomorphic SEO & Structured Data Registry
   Shared between server/index.js (SSR head metadata injection)
   and app.js (client route canonical, meta & JSON-LD updates).
   ============================================================ */
(function (root, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  if (root) root.QDSeo = api;
}(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const SITE_URL = 'https://howbowdat.com';
  const SITE_NAME = 'QuikTools';
  const LOGO_URL = `${SITE_URL}/assets/logo.png`;

  /* routes whose second segment is data (document id, invite token, country)
     and not a page name, so an unknown sub-path is not a 404 */
  const DYNAMIC_ROOTS = new Set(['doc', 'docs', 'new', 'pack', 'set', 'invoice', 'share', 'join', 'guide']);
  /* client-only workspace views that belong to a public parent page */
  const PARENT_VIEWS = { receivables: 'invoices', payables: 'invoices', sample: 'invoices', regions: 'invoices', privacy: 'terms' };

  const DEFAULT_META = {
    path: '/',
    title: 'QuikTools — Free Online PDF Editor, Invoice & Payslip Generator, AI Background Remover & Local AI',
    description: 'Free online PDF editor, compressor, merger & e-sign tool (no watermark), AI background remover, invoice & payslip generator, bulk CSV maker, email signature builder, OCR scanner, and private Local AI chat running 100% in your browser. Zero uploads.',
    keywords: 'free online PDF editor no watermark, compress PDF online free, free invoice generator, payslip generator free download, free AI background remover, HTML email signature generator, online OCR image to text converter, AI paraphraser free, bulk CSV generator, private local AI browser',
    category: 'UtilitiesApplication, BusinessApplication',
    indexable: true,
    features: [
      'Free online PDF editor, compressor, permanent redactor, merger, splitter & signature tool',
      'Free AI background remover, image compressor to exact KB, passport & ID card print sheets',
      'Free payslip generator, offer letters & 312 printable document templates across 14 categories',
      'Region-aware GST, VAT & sales tax invoice generator across 47 jurisdictions',
      'Free offline AI paraphraser, grammar checker, AI humanizer & citation generator',
      'Free HTML email signature generator for Gmail and Outlook',
      'Bulk CSV to PDF generator, Tesseract OCR scanner, EXIF stripper & AES-256 PDF encryption',
      'Private WebGPU & WebAssembly Local AI assistant (Quik) with zero file uploads',
    ],
  };

  const ROUTE_META = {
    home: DEFAULT_META,
    'local-ai': {
      path: '/local-ai',
      title: 'Quik Local AI Chat — Private In-Browser AI & Document Assistant | QuikTools',
      description: 'Chat with private offline AI in your browser via WebGPU & WebAssembly. Draft letters, create invoices, payslips, and email signatures, edit copy inline, and draw signatures with zero uploads.',
      keywords: 'local AI chat in browser, WebGPU LLM online free, private AI document assistant, offline AI chatbot, create invoice with AI, draft business letters AI',
      category: 'ProductivityApplication',
      indexable: true,
    },
    services: {
      path: '/services',
      title: 'Free Document & Payslip Generator — 312 Printable Templates | QuikTools',
      description: 'Online payslip generator, salary slip maker, offer letter, joining letter, relieving letter, NDA, rent agreement, and 312 printable PDF templates across 14 categories. Free download, no watermark.',
      keywords: 'online payslip generator free download, salary slip maker, free offer letter generator, joining letter template PDF, NDA generator online, free document templates',
      category: 'BusinessApplication',
      indexable: true,
    },
    pdftools: {
      path: '/pdftools',
      title: 'Free Online PDF Editor, Compressor, Merger & Sign Tool (No Watermark) | QuikTools',
      description: 'Best free PDF editor with no watermark: compress PDF to target KB/MB, permanently redact text, merge, split, crop, rotate, fill & sign PDF, or convert PDF to Word locally in your browser.',
      keywords: 'free online PDF editor no watermark, compress PDF online free, fill and sign PDF online free, merge PDF free, permanent PDF redactor, PDF to Word converter free',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/editor': {
      path: '/pdftools/editor',
      title: 'Free Online PDF Editor (Edit Text, Whiteout & Images, No Watermark) | QuikTools',
      description: 'Edit PDF text online free without watermarks or uploads. Add text boxes, whiteout annotations, stamps, images, and handwritten signatures, then export a clean flat PDF.',
      keywords: 'edit PDF text online free, free online PDF editor no watermark, annotate PDF in browser, whiteout PDF free',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/compress': {
      path: '/pdftools/compress',
      title: 'Compress PDF Online Free Without Losing Quality | QuikTools',
      description: 'Reduce PDF file size cleanly right in your browser without uploading private documents. Compress PDFs for email, government portals, and job applications.',
      keywords: 'compress PDF online free, reduce PDF file size without losing quality, shrink PDF browser tool',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/targetcompress': {
      path: '/pdftools/targetcompress',
      title: 'Compress PDF to Exact KB or MB Size Online Free | QuikTools',
      description: 'Fit any PDF under an exact size limit such as 200 KB, 500 KB, or 2 MB automatically. Runs offline in your browser with zero uploads.',
      keywords: 'compress PDF to 200kb, compress PDF to 2mb online, fit PDF to size limit free',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/redact': {
      path: '/pdftools/redact',
      title: 'Permanent PDF Redactor — Black Out Text Securely Offline | QuikTools',
      description: 'Permanently black out confidential names, IDs, and figures in PDF files. Flattens pages to pixels so hidden text can never be selected or recovered.',
      keywords: 'permanent PDF redactor online free, black out text in PDF securely, redact PDF client side',
      category: 'SecurityApplication',
      indexable: true,
    },
    'pdftools/merge': {
      path: '/pdftools/merge',
      title: 'Merge PDF Online Free — Combine Multiple PDF Files in Browser | QuikTools',
      description: 'Combine and reorder multiple PDF documents into one clean file instantly in your browser. Unlimited pages, no watermarks, zero server uploads.',
      keywords: 'merge PDF online free, combine PDF files no upload, join PDF pages free',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/split': {
      path: '/pdftools/split',
      title: 'Split PDF Online Free — Extract Pages by Range, Bookmark or Size | QuikTools',
      description: 'Split PDF files by page range, bookmarks, A3 two-up scan halves, file size, or marker text directly in your browser.',
      keywords: 'split PDF online free, extract PDF pages free, split PDF by size browser',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/fillsign': {
      path: '/pdftools/fillsign',
      title: 'Fill and Sign PDF Online Free — Electronic Signature Tool | QuikTools',
      description: 'Draw, type, or place saved signatures and fill dates or form text onto any PDF online for free with no account required.',
      keywords: 'fill and sign PDF online free, e-sign PDF without account, add signature to PDF browser',
      category: 'BusinessApplication',
      indexable: true,
    },
    'pdftools/toword': {
      path: '/pdftools/toword',
      title: 'PDF to Word Converter Free — Editable DOCX in Browser | QuikTools',
      description: 'Extract PDF content into an editable Word document directly in your browser with zero file uploads or email sign-up.',
      keywords: 'PDF to Word converter free, convert PDF to editable DOCX online, extract PDF to Word no upload',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    imagestudio: {
      path: '/imagestudio',
      title: 'Free AI Background Remover, Image Compressor & Passport Photo Maker | QuikTools',
      description: 'Free online image studio with 15 browser tools: AI background remover, compress image to exact KB, 35x45mm & 2x2 passport photo sheets, ID card sheets, HEIC converter, and EXIF stripper.',
      keywords: 'free AI background remover, compress image to under 50kb, passport photo maker online free, ID card print sheet, HEIC to JPG, strip EXIF GPS metadata',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/bg': {
      path: '/imagestudio/bg',
      title: 'Free AI Background Remover — Transparent PNG Maker Online | QuikTools',
      description: 'Remove image backgrounds automatically with open-source AI inside your browser. Fine edge de-halo cleanup, transparent PNG or custom backdrop export, zero uploads.',
      keywords: 'free AI background remover, remove background from image online free, transparent PNG maker AI, erase photo background in seconds',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/compress': {
      path: '/imagestudio/compress',
      title: 'Compress Image to Exact KB / MB Free (JPG, PNG, WebP) | QuikTools',
      description: 'Reduce image file size to under 50 KB, 100 KB, or any custom KB/MB limit without losing sharpness. Batch compress client-side.',
      keywords: 'compress image to under 50kb, compress JPEG PNG online free, reduce image size to specific KB',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'imagestudio/passport': {
      path: '/imagestudio/passport',
      title: 'Passport Photo Maker Free — Printable 35x45mm & 2x2 Inch Sheets | QuikTools',
      description: 'Create printable 4x6 or A4 passport photo sheets with 35x45mm, US 2x2 inch, and 50x70mm visa sizes plus cut guides locally in your browser.',
      keywords: 'passport photo maker free, 35x45mm visa photo sheet, US 2x2 passport photo printable',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/idsheet': {
      path: '/imagestudio/idsheet',
      title: 'ID Card Front & Back Print Sheet Maker (A4 / Letter) | QuikTools',
      description: 'Place front and back photos of any ID card, driver license, or health card onto one clean printable A4 or US Letter page with alignment guides.',
      keywords: 'ID card front and back A4 print sheet, print both sides of ID card on one page free',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'imagestudio/resize': {
      path: '/imagestudio/resize',
      title: 'Resize Image in Pixels, cm, Inches & 300 DPI Free | QuikTools',
      description: 'Resize photos cleanly to exact pixels, millimeters, centimeters, inches, or percentage presets at 72 or 300 DPI offline.',
      keywords: 'resize image pixels cm inches DPI free, bulk photo resizer online',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/metadata': {
      path: '/imagestudio/metadata',
      title: 'EXIF Metadata Stripper — Remove GPS & Camera Data From Photos | QuikTools',
      description: 'Strip hidden GPS coordinates, camera model, and timestamps from JPG, PNG, and WebP photos cleanly in your browser before sharing.',
      keywords: 'EXIF metadata stripper online free, remove GPS location from photo, clear camera metadata',
      category: 'SecurityApplication',
      indexable: true,
    },
    writing: {
      path: '/writing',
      title: 'Free AI Paraphraser, Grammar Checker, Humanizer & Summarizer | QuikTools',
      description: '8 offline AI writing tools inside your browser: paraphraser (10 modes), grammar checker, AI content detector, AI humanizer, plagiarism checker, translator, summarizer, and APA/MLA/IEEE citations.',
      keywords: 'AI text paraphraser free, humanize AI text tool, free grammar checker offline, AI content detector online, APA MLA citation generator',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'writing/paraphraser': {
      path: '/writing/paraphraser',
      title: 'Free AI Paraphraser Online (10 Rewrite Modes) | QuikTools',
      description: 'Paraphrase essays, emails, and articles offline across 10 modes including Standard, Fluency, Humanize, Formal, Academic, Simple, and Shorten.',
      keywords: 'AI text paraphraser free, sentence rephraser online, paragraph rewriter tool',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'writing/humanizer': {
      path: '/writing/humanizer',
      title: 'Free AI Humanizer — Make Stiff AI Text Sound Natural | QuikTools',
      description: 'Rewrite robotic AI drafts into natural human cadence across Natural, Conversational, Editorial, Academic, and Concise modes right in your browser.',
      keywords: 'humanize AI text tool free, rewrite AI text to sound human, natural cadence paraphraser',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'writing/grammar': {
      path: '/writing/grammar',
      title: 'Free Offline Grammar, Spelling & Passive Voice Checker | QuikTools',
      description: 'Fix grammar, spelling, punctuation, clarity, and passive voice locally with zero word caps or cloud tracking.',
      keywords: 'free grammar checker online, spelling and passive voice fixer, proofread text offline',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'writing/ai_detector': {
      path: '/writing/ai_detector',
      title: 'Free AI Content Detector — Scan Burstiness & Synthetic Patterns | QuikTools',
      description: 'Analyze writing for sentence uniformity, AI cliché markers, and likelihood indicators across Standard, Forensic, and Academic modes offline.',
      keywords: 'free AI detector online, check text for AI patterns offline, sentence burstiness analyzer',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'writing/summarizer': {
      path: '/writing/summarizer',
      title: 'Free AI Text Summarizer — Bullet Takeaways & Executive Briefs | QuikTools',
      description: 'Distill articles, reports, and meeting notes into scannable bullets, executive briefs, or action items locally in your browser.',
      keywords: 'free text summarizer online, summarize notes into bullet points offline',
      category: 'ProductivityApplication',
      indexable: true,
    },
    promptgen: {
      path: '/promptgen',
      title: 'Free Prompt Generator — Detailed Prompts for Any Category | QuikTools',
      description: 'Turn any idea into a detailed, ready-to-use prompt for photos, art, writing, marketing, code, video, music, business, and education. Click inline noun and verb choices to refine it instantly in your browser.',
      keywords: 'free prompt generator, detailed AI prompt generator, photo prompt generator, image prompt maker, writing prompt generator, clickable prompt builder',
      category: 'ProductivityApplication',
      indexable: true,
    },
    invoices: {
      path: '/invoices',
      title: 'Free Online Invoice Generator with GST, VAT & Tax Calculation | QuikTools',
      description: 'Create professional PDF invoices with automatic tax calculation across 47 jurisdictions (India GST/TDS, US sales tax, EU/UK VAT, UAE, Singapore), track receivables, and export clean PDFs.',
      keywords: 'free online invoice generator, invoice generator with tax calculation, PDF invoice creator GST VAT, simple invoice generator for freelancers',
      category: 'BusinessApplication',
      indexable: true,
    },
    bills: {
      path: '/bills',
      title: 'Purchase Bills & Accounts Payable Tracker | QuikTools',
      description: 'Record vendor purchase bills, track due dates and payable ageing, and keep tax ledgers organized locally in your browser.',
      keywords: 'purchase bill tracker free, accounts payable ledger in browser',
      category: 'BusinessApplication',
      indexable: true,
    },
    statement: {
      path: '/statement',
      title: 'Customer Statement of Account & Ageing Generator | QuikTools',
      description: 'Generate print-ready customer and vendor statements of account with running balances and ageing summaries.',
      keywords: 'statement of account generator PDF, customer ledger statement free',
      category: 'BusinessApplication',
      indexable: true,
    },
    reconcile: {
      path: '/reconcile',
      title: 'Free Bank Statement Reconciliation Tool (CSV / TXT / PDF) | QuikTools',
      description: 'Match imported bank statement rows against your invoices and purchase bills client-side without uploading financial records.',
      keywords: 'free bank reconciliation tool, match bank CSV against invoices offline',
      category: 'BusinessApplication',
      indexable: true,
    },
    bulk: {
      path: '/bulk',
      title: 'Bulk CSV to PDF Generator & Batch File Data Extractor | QuikTools',
      description: 'Upload a CSV or Excel sheet to batch-generate numbered payslips, certificates, and custom PDFs into a ZIP—or extract structured CSVs from folders of PDFs and scans.',
      keywords: 'bulk CSV data generator, CSV to PDF batch certificate generator, extract PDFs to CSV spreadsheet, generate numbered certificates ZIP',
      category: 'BusinessApplication',
      indexable: true,
    },
    emailsig: {
      path: '/emailsig',
      title: 'Free HTML Email Signature Generator for Gmail & Outlook | QuikTools',
      description: 'Build responsive HTML email signatures across 26 inline-CSS layouts with logo, headshot, social icons, and CTA button. Copy formatted signatures directly into Gmail and Outlook.',
      keywords: 'free email signature generator, HTML email signature maker Gmail Outlook, create custom email signature with logo',
      category: 'DesignApplication',
      indexable: true,
    },
    scan: {
      path: '/scan',
      title: 'Free Online OCR — Image to Text Converter & Document Scanner | QuikTools',
      description: 'Extract editable text from images, screenshots, and scanned pages using offline Tesseract OCR. Clean contrast and attach scans directly to your documents.',
      keywords: 'free online OCR converter, image to text converter no upload, extract text from screenshot online, scanned PDF OCR browser',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    filetools: {
      path: '/filetools',
      title: 'PDF & PNG Metadata Editor, EXIF Stripper & AES-256 Password Protect | QuikTools',
      description: 'Inspect, edit, clone, or wipe PDF and PNG metadata, encrypt PDFs with AES-256 permissions, or run local PDF password recovery directly in your browser.',
      keywords: 'PDF metadata editor free, strip EXIF PNG metadata, AES-256 password protect PDF online, recover PDF password locally',
      category: 'SecurityApplication',
      indexable: true,
    },
    'pdftools/toimages': {
      path: '/pdftools/toimages',
      title: 'PDF to JPG / PNG Converter Free — Export Pages as Images | QuikTools',
      description: 'Convert PDF pages to high-quality JPG or PNG images directly in your browser. Pick pages, resolution, and format with no uploads.',
      keywords: 'PDF to JPG converter free, PDF to PNG online, export PDF pages as images',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/crop': {
      path: '/pdftools/crop',
      title: 'Crop PDF Pages Online Free — Trim Margins & Whitespace | QuikTools',
      description: 'Crop PDF pages by dragging a box or entering exact margins. Remove scans borders and whitespace locally in your browser.',
      keywords: 'crop PDF online free, trim PDF margins, remove white space from PDF',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/extract': {
      path: '/pdftools/extract',
      title: 'Extract Text & Data From PDF Free | QuikTools',
      description: 'Pull text, tables, and key details out of any PDF locally in your browser, then copy or export the result.',
      keywords: 'extract text from PDF free, PDF data extractor, copy text from PDF online',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/organize': {
      path: '/pdftools/organize',
      title: 'Organize PDF Pages — Reorder, Delete & Rotate Free | QuikTools',
      description: 'Reorder, delete, duplicate, and rotate PDF pages with a visual page grid, then save the clean file in your browser.',
      keywords: 'reorder PDF pages free, delete PDF pages online, organize PDF browser tool',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/forms': {
      path: '/pdftools/forms',
      title: 'Fill PDF Forms Online Free — Create & Complete Fields | QuikTools',
      description: 'Fill existing PDF form fields or turn a flat PDF into a fillable form, then export a clean flattened copy locally.',
      keywords: 'fill PDF form online free, create fillable PDF, PDF form filler browser',
      category: 'BusinessApplication',
      indexable: true,
    },
    'pdftools/rotate': {
      path: '/pdftools/rotate',
      title: 'Rotate PDF Pages Online Free — Fix Sideways Scans | QuikTools',
      description: 'Rotate one page or the whole PDF by 90, 180, or 270 degrees and save it instantly without uploading the file.',
      keywords: 'rotate PDF online free, turn PDF pages, fix sideways PDF scan',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'pdftools/stamp': {
      path: '/pdftools/stamp',
      title: 'Add Stamp, Seal or Watermark to PDF Free | QuikTools',
      description: 'Place a company stamp, seal, or custom watermark on PDF pages and adjust its position, size, and opacity before export.',
      keywords: 'add stamp to PDF free, PDF watermark stamp, company seal on PDF',
      category: 'BusinessApplication',
      indexable: true,
    },
    'pdftools/clausediff': {
      path: '/pdftools/clausediff',
      title: 'Compare PDF Contracts & Clause Changes Free | QuikTools',
      description: 'Compare two contract PDFs, highlight changed clauses, and export a clean summary of the differences in your browser.',
      keywords: 'compare PDF contracts free, contract clause diff, PDF text comparison tool',
      category: 'BusinessApplication',
      indexable: true,
    },
    'imagestudio/crop': {
      path: '/imagestudio/crop',
      title: 'Crop Image Online Free — Aspect Ratios & Circle Crop | QuikTools',
      description: 'Crop photos to common aspect ratios, exact pixels, or a circle, then export JPG, PNG, or WebP locally.',
      keywords: 'crop image online free, circle crop photo, crop picture to aspect ratio',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/convert': {
      path: '/imagestudio/convert',
      title: 'Convert Image Format Free — JPG, PNG, WebP & HEIC | QuikTools',
      description: 'Convert photos between JPG, PNG, WebP, and HEIC in your browser with quality control and batch export.',
      keywords: 'convert image format free, JPG to PNG online, HEIC to JPG converter, WebP converter',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'imagestudio/stitch': {
      path: '/imagestudio/stitch',
      title: 'Stitch Images Together Free — Join Photos Horizontally or Vertically | QuikTools',
      description: 'Combine several photos into one clean image with the order, gap, and alignment you choose, right in your browser.',
      keywords: 'stitch images together free, combine photos into one, merge images online',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/mockup': {
      path: '/imagestudio/mockup',
      title: 'Phone Mockup Generator Free — Put Screenshots on Device Frames | QuikTools',
      description: 'Drop a screenshot or poster into a clean phone or device frame and export a share-ready mockup image.',
      keywords: 'phone mockup generator free, screenshot mockup, device frame mockup online',
      category: 'DesignApplication',
      indexable: true,
    },
    'imagestudio/perspective': {
      path: '/imagestudio/perspective',
      title: 'Flatten Perspective in Photos Free — Straighten Document Scans | QuikTools',
      description: 'Correct skewed photos of documents, receipts, and ID cards with a four-corner perspective fix in your browser.',
      keywords: 'perspective correction photo free, straighten document scan, flatten skewed image',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'imagestudio/watermark': {
      path: '/imagestudio/watermark',
      title: 'Add Text or Logo Watermark to Images Free | QuikTools',
      description: 'Place a text or logo watermark on photos and choose its position, size, opacity, and tiling before export.',
      keywords: 'add watermark to photo free, image watermark generator, logo watermark online',
      category: 'DesignApplication',
      indexable: true,
    },
    'writing/plagiarism': {
      path: '/writing/plagiarism',
      title: 'Free Originality & Repetition Checker (Offline) | QuikTools',
      description: 'Scan text for repeated phrases, copied-looking passages, and similarity patterns entirely in your browser.',
      keywords: 'free plagiarism checker offline, originality checker, text repetition checker',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'writing/translate': {
      path: '/writing/translate',
      title: 'Free Text Translator (11 Languages, Offline) | QuikTools',
      description: 'Translate text between 11 languages inside your browser with no uploads and no account.',
      keywords: 'free text translator online, offline translator browser, translate text privately',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'writing/citation': {
      path: '/writing/citation',
      title: 'Free Citation Generator — APA, MLA, Chicago, IEEE & BibTeX | QuikTools',
      description: 'Build accurate citations for books, journals, and websites in APA, MLA, Chicago, IEEE, and BibTeX formats.',
      keywords: 'free citation generator, APA citation maker, MLA citation generator, BibTeX builder',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'filetools/pdf': {
      path: '/filetools/pdf',
      title: 'PDF Metadata Editor & Viewer Free | QuikTools',
      description: 'Inspect, edit, clone, or wipe PDF title, author, subject, keywords, and producer metadata locally in your browser.',
      keywords: 'PDF metadata editor free, view PDF properties, remove PDF metadata',
      category: 'SecurityApplication',
      indexable: true,
    },
    'filetools/png': {
      path: '/filetools/png',
      title: 'PNG Metadata Editor & EXIF Stripper Free | QuikTools',
      description: 'View, edit, or remove PNG text chunks and hidden metadata before sharing the image online.',
      keywords: 'PNG metadata editor, remove PNG metadata, strip PNG text chunks',
      category: 'SecurityApplication',
      indexable: true,
    },
    'filetools/protect': {
      path: '/filetools/protect',
      title: 'Password Protect PDF Free — AES-256 Encryption & Permissions | QuikTools',
      description: 'Lock a PDF with a user password and permissions using AES-256 encryption without uploading the file.',
      keywords: 'password protect PDF free, encrypt PDF AES-256, lock PDF online',
      category: 'SecurityApplication',
      indexable: true,
    },
    'filetools/recover': {
      path: '/filetools/recover',
      title: 'PDF Password Recovery (Local, For Your Own Files) | QuikTools',
      description: 'Recover a forgotten password on PDF files you own with a local browser-based recovery tool.',
      keywords: 'PDF password recovery, unlock own PDF, recover PDF password locally',
      category: 'SecurityApplication',
      indexable: true,
    },
    guide: {
      path: '/guide',
      title: 'Guided Document Checklists — Visa, HR, Travel & Tax Packs | QuikTools',
      description: 'Country-aware document checklists for visas, relocation, HR onboarding, and tax filing. Generate complete ordered document packs with sample data ready to edit.',
      keywords: 'visa document checklist generator, onboarding document pack builder, country tax document checklist',
      category: 'BusinessApplication',
      indexable: true,
    },
    terms: {
      path: '/terms',
      title: 'Terms & Zero-Upload Browser Privacy Architecture | QuikTools',
      description: 'Learn how QuikTools processes PDFs, images, AI models, and documents offline in your browser and what stays strictly on your device.',
      keywords: 'QuikTools privacy policy, zero upload browser tools terms',
      category: 'WebApplication',
      indexable: true,
    },
    privacy: {
      path: '/privacy',
      title: 'Privacy Policy — Cookies, Ads & Local Processing | QuikTools',
      description: 'Read the QuikTools privacy policy for howbowdat.com: files stay in your browser, Google AdSense ads use cookies only after consent, and you can opt out of personalised ads.',
      keywords: 'QuikTools privacy policy, cookies and ads policy, Google AdSense cookies, local file processing privacy',
      category: 'WebApplication',
      indexable: true,
    },
    /* Public tool directory + SEO detail pages for each tool */
    tools: {
      path: '/tools',
      title: 'All QuikTools Tools — Free PDF, Document, Image & AI Tools in Your Browser | QuikTools',
      description: 'Explore every QuikTools tool: local AI chat, document generator, writing tools, prompt generator, invoicing, bulk create, guided setup, email signatures, PDF studio, image studio, OCR scanner, and file security. Free with zero uploads.',
      keywords: 'QuikTools tools, free online PDF editor, free invoice generator, payslip generator, local AI chat, AI background remover, OCR image to text, bulk CSV to PDF, email signature generator',
      category: 'ProductivityApplication, BusinessApplication, UtilitiesApplication',
      indexable: true,
    },
    'tools/local-ai': {
      path: '/tools/local-ai',
      title: 'Quik Local AI Chat — Private Browser AI Assistant for Drafting & Editing | QuikTools',
      description: 'Learn how Quik Local AI runs private AI chat inside your browser with WebGPU and WebAssembly. Draft emails, letters, and documents, rewrite copy, and summarize files with zero uploads.',
      keywords: 'local AI chat in browser, private AI assistant, offline AI chatbot, WebGPU WebAssembly AI, no upload AI drafting',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'tools/doc-generator': {
      path: '/tools/doc-generator',
      title: 'Document Generator — 312 Free Printable Templates for Work & Life | QuikTools',
      description: 'Create payslips, offer letters, joining letters, NDAs, rent agreements, invoices, and certificates from 312 print-ready templates. Save brand details once and reuse them across every document.',
      keywords: 'free document generator, payslip generator, offer letter template, joining letter format, rent agreement maker, printable document templates',
      category: 'BusinessApplication',
      indexable: true,
    },
    'tools/writing-tools': {
      path: '/tools/writing-tools',
      title: 'Offline Writing Tools — Paraphraser, Grammar Checker, Summarizer & Citations | QuikTools',
      description: 'Rewrite text, fix grammar, humanize stiff drafts, summarize long passages, translate, and format citations in one private browser studio with no word caps or uploads.',
      keywords: 'free paraphraser online, grammar checker browser, AI humanizer, text summarizer, citation generator, offline writing studio',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'tools/prompt-generator': {
      path: '/tools/prompt-generator',
      title: 'Prompt Generator — Build Detailed AI Prompts with Clickable Word Choices | QuikTools',
      description: 'Turn a short idea into a clear, detailed AI prompt. Pick roles, tones, formats, and constraints by clicking word options, then copy the finished prompt for any AI chat.',
      keywords: 'prompt generator, AI prompt builder, detailed prompt writer, clickable prompt editor, free prompt maker',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'tools/invoicing': {
      path: '/tools/invoicing',
      title: 'Invoicing — Free GST & VAT Invoice, Bill & Reconciliation Generator | QuikTools',
      description: 'Create tax-ready invoices, purchase bills, account statements, and bank reconciliations across 47 regions. Add tax rules, discounts, and shipping, then download a clean PDF.',
      keywords: 'free invoice generator, GST invoice maker, VAT invoice template, purchase bill generator, bank reconciliation tool, account statement maker',
      category: 'BusinessApplication',
      indexable: true,
    },
    'tools/bulk-create': {
      path: '/tools/bulk-create',
      title: 'Bulk Create — CSV to PDF Batch Generator & Folder to CSV Extractor | QuikTools',
      description: 'Turn one spreadsheet into hundreds of numbered PDFs in a ZIP, or extract structured CSV tables from a folder of PDFs and scans. Everything runs locally in your browser.',
      keywords: 'bulk PDF generator from CSV, CSV to PDF batch, extract PDF folder to CSV, bulk certificate maker, batch payslip generator',
      category: 'BusinessApplication',
      indexable: true,
    },
    'tools/guided-setup': {
      path: '/tools/guided-setup',
      title: 'Guided Setup — Country-Aware Document Checklists & Pack Builder | QuikTools',
      description: 'Follow country-aware checklists for visas, relocation, HR onboarding, and tax filing. Turn each checklist into a complete ordered document pack with editable sample data.',
      keywords: 'visa document checklist, relocation checklist generator, HR onboarding document pack, tax filing checklist, document pack builder',
      category: 'BusinessApplication',
      indexable: true,
    },
    'tools/email-signature': {
      path: '/tools/email-signature',
      title: 'Email Signature — Free HTML Signature Generator for Gmail & Outlook | QuikTools',
      description: 'Build a clean HTML email signature across 26 layouts. Add a logo, headshot, social links, and CTA button, then copy the formatted signature straight into Gmail or Outlook.',
      keywords: 'free email signature generator, HTML signature maker, Gmail signature template, Outlook email signature, signature with logo and social icons',
      category: 'DesignApplication',
      indexable: true,
    },
    'tools/pdf-studio': {
      path: '/tools/pdf-studio',
      title: 'PDF Studio — Edit, Compress, Sign & Merge PDFs with No Watermark | QuikTools',
      description: 'Edit PDF text with no watermark, compress to an exact KB or MB size, fill and sign, redact, merge, split, convert to Word, and organize pages entirely in your browser.',
      keywords: 'free PDF editor no watermark, compress PDF to exact size, fill and sign PDF, merge PDF online, split PDF, redact PDF, PDF to Word',
      category: 'ProductivityApplication',
      indexable: true,
    },
    'tools/image-studio': {
      path: '/tools/image-studio',
      title: 'Image Studio — Background Remover, ID Photos & Exact-Size Compressor | QuikTools',
      description: 'Remove image backgrounds to transparent PNG, build passport and ID print sheets, compress photos to an exact size, resize, split, and strip metadata inside your browser.',
      keywords: 'free background remover, transparent PNG maker, passport photo online, ID card sheet maker, compress image to exact KB, strip EXIF',
      category: 'DesignApplication',
      indexable: true,
    },
    'tools/scan-ocr': {
      path: '/tools/scan-ocr',
      title: 'Scan & OCR — Free Online Document Scanner & Image to Text Converter | QuikTools',
      description: 'Photograph or upload a page, clean contrast, and extract editable text with offline Tesseract OCR. Send the result directly into document workflows with no uploads.',
      keywords: 'free online OCR, image to text converter, document scanner browser, scan to text, offline OCR tool',
      category: 'UtilitiesApplication',
      indexable: true,
    },
    'tools/file-tools': {
      path: '/tools/file-tools',
      title: 'File Tools — Metadata Editor, EXIF Stripper & AES-256 PDF Security | QuikTools',
      description: 'Inspect, edit, clone, or wipe PDF and PNG metadata, remove hidden EXIF tags from photos, and lock PDFs with AES-256 passwords and permissions in your browser.',
      keywords: 'PDF metadata editor, strip EXIF metadata, remove PNG metadata, AES-256 password protect PDF, secure PDF browser tool',
      category: 'SecurityApplication',
      indexable: true,
    },
    docs: {
      path: '/docs',
      title: 'Documentation — Guides, Architecture, Local AI & Reference | QuikTools',
      description: 'Public documentation for QuikTools: user guide, Local AI architecture, agent harness, tool authoring, privacy threat model, commands reference, and operations runbook.',
      keywords: 'QuikTools documentation, Local AI architecture, agent harness docs, privacy threat model, tool authoring, commands reference',
      category: 'DeveloperApplication',
      indexable: true,
    },
    /* Private / user-session / transient routes stay noindex */
    documents: { path: '/documents', title: 'Documents — QuikTools', description: 'Your local document workspace.', indexable: false },
    team: { path: '/team', title: 'People — QuikTools', description: 'Manage people and teams in your workspace.', indexable: false },
    brand: { path: '/brand', title: 'Branding — QuikTools', description: 'Your organization branding for generated documents.', indexable: false },
    invoice: { path: '/invoices', title: 'Invoice — QuikTools', description: 'Edit a saved invoice.', indexable: false },
    login: { path: '/login', title: 'Log in — QuikTools', description: 'Sign in to sync your QuikTools workspace across devices.', indexable: false },
    signup: { path: '/signup', title: 'Create account — QuikTools', description: 'Create an optional passkey account for QuikTools sync.', indexable: false },
    account: { path: '/account', title: 'Account — QuikTools', description: 'Manage passkeys, password, and synced teams in QuikTools.', indexable: false },
    sessions: { path: '/sessions', title: 'Sessions & Backups — QuikTools', description: 'Inspect and restore local browser backups.', indexable: false },
    share: { path: '/', title: 'Shared Document — QuikTools', description: 'View and sign a shared document copy.', indexable: false },
    join: { path: '/', title: 'Join Shared Workspace — QuikTools', description: 'Join a shared QuikTools team workspace.', indexable: false },
  };

  /* ---------------- Public page copy (server-rendered, FAQ and footer) ---------------- */

  const HOME_FAQ = [
    { q: 'Is QuikTools free to use?', a: 'Yes. Every tool on QuikTools at howbowdat.com is free, with no watermark and no paywall. An optional account is only needed if you want to sync your workspace across devices.' },
    { q: 'Are my files uploaded to a server?', a: 'No. PDFs, images, CSV files, scans and generated documents are processed inside your browser tab. QuikTools does not upload your files to any server.' },
    { q: 'Does the Local AI work offline?', a: 'Yes. Quik runs open-weight AI models inside your browser with WebGPU or WebAssembly. The model downloads once, then chat and writing tools work offline.' },
    { q: 'Which PDF tools are included?', a: 'PDF Studio can edit text, compress a PDF to an exact KB or MB size, merge, split, crop, rotate, redact, convert to Word or images, and fill and sign forms without a watermark.' },
    { q: 'Do I need an account to use the tools?', a: 'No. Guest mode works immediately and keeps your documents in your own browser storage. Sign in with a passkey only when you want to sync across devices.' },
    { q: 'How do I make a payslip or invoice?', a: 'Open Documents to choose from 312 printable templates such as payslips, offer letters and certificates. Open Invoices for GST, VAT or sales tax invoices across 47 regions, then save the result as a PDF.' },
    { q: 'Does QuikTools show ads?', a: 'Yes. Google AdSense ads keep QuikTools free. Google and its partners can use cookies for ads only after you accept the consent banner. Your files and documents are never shared with advertisers.' },
    { q: 'Which browsers are supported?', a: 'QuikTools works in current versions of Chrome, Edge, Firefox and Safari. WebAssembly tools run in all of them, and WebGPU makes Local AI faster where it is available.' },
    { q: 'How do I report a problem?', a: 'Report a bug or request a tool through the project GitHub repository at github.com/amloh18/DocumentGenerator.' },
  ];

  const PRIVACY_SECTIONS = [
    { h: 'Files and documents stay on your device', p: 'QuikTools runs in your browser. PDFs, images, scans, CSV files, invoices, payslips and letters are processed on your device and are never uploaded to our server. Generated files are saved directly from your browser.' },
    { h: 'Advertising, cookies and Google AdSense', p: 'howbowdat.com shows ads from Google AdSense to keep the tools free. Google and its partners may use cookies and similar technologies to show ads that are relevant to you. These cookies do not give advertisers access to the files or documents you work on.' },
    { h: 'Your consent choice', p: 'A consent banner controls ad cookies. QuikTools uses Google Consent Mode with ad storage, ad user data and ad personalisation set to denied until you click Accept. If you click Decline, personalised ads do not load. You can clear your choice at any time by clearing site data in your browser.' },
    { h: 'Opting out of personalised ads', p: 'You can turn off personalised advertising from Google in Google Ads Settings at https://www.google.com/settings/ads. You can also opt out of third-party vendor cookies at https://www.aboutads.info/choices/ or https://www.youronlinechoices.eu/.' },
    { h: 'Local storage and optional accounts', p: 'Guest workspaces, settings and saved documents live in your browser storage. An account with a passkey or password is optional. If you create one, we store only the data you choose to sync, such as workspace settings and documents.' },
    { h: 'Third-party links and fonts', p: 'Some pages link to official government or authority websites. Those sites have their own privacy policies. Google Fonts load only after you accept the consent banner.' },
    { h: 'Contact', p: 'For privacy questions about howbowdat.com, open an issue in the project repository at github.com/amloh18/DocumentGenerator.' },
  ];

  const ROUTE_GUIDE = {
    pdftools: {
      intro: [
        'PDF Studio is a free online PDF editor that runs fully in your browser. You can edit text, compress to an exact size, merge, split, crop, rotate, redact and sign PDF files with no watermark.',
        'Your PDF never leaves your device. Open a file, pick a tool, apply the change and download the result. No install and no account are needed.',
      ],
      steps: ['Open PDF Studio and drop in your PDF file.', 'Choose the edit, compress, merge, split, redact or sign tool.', 'Adjust the settings and preview the result.', 'Download the finished PDF without a watermark.'],
      faqs: [
        { q: 'Is the PDF editor really free with no watermark?', a: 'Yes. Every PDF tool on QuikTools is free and exports files without a watermark.' },
        { q: 'Can I compress a PDF to an exact size like 200 KB?', a: 'Yes. The target compressor fits a PDF under a size limit such as 200 KB, 500 KB or 2 MB.' },
      ],
      sections: ['editor', 'compress', 'targetcompress', 'redact', 'merge', 'split', 'fillsign', 'toword', 'toimages', 'crop', 'extract', 'organize', 'forms', 'rotate', 'stamp', 'clausediff'],
    },
    imagestudio: {
      intro: [
        'Image Studio is a free online image toolbox that works inside your browser. Remove backgrounds with AI, compress a photo to an exact KB size, make passport or ID card print sheets, resize, crop, convert and strip metadata.',
        'Photos are processed on your device, so private pictures and ID documents are not uploaded to a server.',
      ],
      steps: ['Open Image Studio and choose a tool.', 'Select or drop your image.', 'Set the size, background or format options.', 'Download the processed image.'],
      faqs: [
        { q: 'Is the AI background remover free?', a: 'Yes. The background remover runs an open-source AI model in your browser and exports a transparent PNG for free.' },
        { q: 'Can I make a 35x45mm passport photo sheet?', a: 'Yes. The passport photo maker lays out 35x45mm, US 2x2 inch and other sizes on a printable sheet with cut guides.' },
      ],
      sections: ['bg', 'compress', 'passport', 'idsheet', 'resize', 'metadata', 'crop', 'convert', 'stitch', 'mockup', 'perspective', 'watermark'],
    },
    writing: {
      intro: [
        'Writing Tools gives you eight free AI writing helpers that run offline in your browser. Paraphrase text, check grammar, summarise notes, translate, check originality and build APA, MLA or IEEE citations.',
        'The tools use small language models that run on your own device, so your drafts stay private and work without sending text to a cloud service.',
      ],
      steps: ['Open Writing Tools and pick a helper.', 'Paste or type your text.', 'Choose a mode such as Formal, Simple or Academic.', 'Copy or download the result.'],
      faqs: [
        { q: 'Do the writing tools send my text to a server?', a: 'No. The writing tools run local AI models inside your browser, so your text stays on your device.' },
        { q: 'Can I use the paraphraser offline?', a: 'Yes. After the small model downloads once, the paraphraser, summariser and grammar checker work offline.' },
      ],
      sections: ['paraphraser', 'humanizer', 'grammar', 'ai_detector', 'summarizer', 'plagiarism', 'translate', 'citation'],
    },
    filetools: {
      intro: [
        'File Tools inspects and protects your files locally. View, edit or wipe PDF and PNG metadata, strip EXIF data, and lock a PDF with AES-256 encryption and permissions.',
        'All work happens in your browser, which keeps sensitive documents off any server.',
      ],
      steps: ['Open File Tools and pick a PDF or PNG tool.', 'Load the file you want to inspect or protect.', 'Edit the metadata or set a password.', 'Save the cleaned or encrypted file.'],
      faqs: [
        { q: 'Is it safe to remove PDF metadata here?', a: 'Yes. The file is processed in your browser and is not uploaded, so confidential metadata stays on your device.' },
        { q: 'Can I password protect a PDF for free?', a: 'Yes. File Tools can encrypt a PDF with AES-256 and set permissions without a watermark.' },
      ],
      sections: ['pdf', 'png', 'protect', 'recover'],
    },
    'local-ai': {
      intro: [
        'Quik is a private Local AI assistant that runs inside your browser. Use it to draft letters, create invoices and payslips, edit text and ask questions without sending data to a cloud AI service.',
        'Models use WebGPU or WebAssembly. The first use downloads the model once into your browser cache, then the assistant works offline.',
      ],
      steps: ['Open Local AI and start a chat.', 'Let the small model download on first use.', 'Ask for a document or paste text to edit.', 'Save or print the result from the studio.'],
      faqs: [
        { q: 'Does Quik Local AI upload my prompts?', a: 'No. Prompts and answers run on your device and are not sent to a cloud AI service.' },
        { q: 'Does Local AI work without a GPU?', a: 'Yes. WebGPU is faster, and the WebAssembly fallback runs on CPU in most modern browsers.' },
      ],
    },
    services: {
      intro: [
        'Documents is a free generator for 312 printable templates across 14 categories. Create payslips, offer letters, joining letters, relieving letters, NDAs, rent agreements, certificates and more.',
        'Pick a template, fill the fields and export a clean PDF or print it. Generated files are made in your browser with no watermark.',
      ],
      steps: ['Open Documents and search or browse a category.', 'Pick a template and fill in the details.', 'Preview the document layout.', 'Download the PDF or print it.'],
      faqs: [
        { q: 'How many document templates are available?', a: 'QuikTools includes 312 printable templates across 14 categories, from payslips and offer letters to NDAs and certificates.' },
        { q: 'Are generated documents watermarked?', a: 'No. Every document exports without a watermark and can be used for personal or business work.' },
      ],
    },
    invoices: {
      intro: [
        'The Invoice Generator creates professional GST, VAT and sales tax invoices for 47 regions. Add your logo, line items, tax rates and payment terms, then save a clean PDF.',
        'It also tracks receivables and payables, so you can keep simple books in one place without uploading financial data.',
      ],
      steps: ['Open Invoices and select your region and tax type.', 'Add your business details, client details and line items.', 'Check tax totals and payment terms.', 'Download the invoice PDF or save it to your workspace.'],
      faqs: [
        { q: 'Does the invoice generator calculate GST and VAT?', a: 'Yes. It applies region-aware GST, VAT or sales tax rules for 47 jurisdictions.' },
        { q: 'Is my invoice data private?', a: 'Yes. Invoice data is stored and processed in your browser unless you choose to sync it to an account.' },
      ],
    },
    emailsig: {
      intro: [
        'The Email Signature Generator builds responsive HTML signatures for Gmail and Outlook across 26 layouts. Add a logo, headshot, social links and a call-to-action button.',
        'Copy the signature with one click as formatted text or HTML, then paste it into your mail settings.',
      ],
      steps: ['Open Email Signature and choose a layout.', 'Add your name, role, contact details and logo.', 'Adjust colours and social links.', 'Copy the signature into Gmail or Outlook.'],
      faqs: [
        { q: 'Will the signature work in Gmail and Outlook?', a: 'Yes. The generator uses inline CSS so the signature keeps its layout in Gmail, Outlook and Apple Mail.' },
        { q: 'Is the email signature generator free?', a: 'Yes. All 26 layouts are free and there is no watermark.' },
      ],
    },
    bulk: {
      intro: [
        'Bulk Create turns a CSV or Excel sheet into many numbered PDFs, payslips or certificates in one ZIP download. It can also extract tables from PDFs and scans into a spreadsheet.',
        'The whole batch runs in your browser, which keeps payroll and student data private.',
      ],
      steps: ['Open Bulk Create and upload a CSV or Excel file.', 'Map columns to the document fields.', 'Generate the batch and check the preview.', 'Download the ZIP file.'],
      faqs: [
        { q: 'Can I generate hundreds of certificates at once?', a: 'Yes. Upload a CSV with names, generate the whole batch and download every PDF in one ZIP file.' },
        { q: 'Where is my spreadsheet data stored?', a: 'The CSV or Excel file is read in your browser and is not uploaded to a server.' },
      ],
    },
    scan: {
      intro: [
        'Scan & OCR extracts editable text from images, screenshots and scanned pages with offline Tesseract OCR. Clean contrast and attach the result to your documents.',
        'The OCR engine runs in your browser, so scanned IDs or papers are never uploaded.',
      ],
      steps: ['Open Scan & OCR and add an image or scan.', 'Adjust contrast and crop if needed.', 'Run OCR and review the extracted text.', 'Copy the text or send it to a document.'],
      faqs: [
        { q: 'Is the OCR tool free?', a: 'Yes. OCR runs offline in your browser with no account and no limit.' },
        { q: 'Which languages does OCR support?', a: 'Tesseract OCR supports many common languages, including English and several regional languages.' },
      ],
    },
    promptgen: {
      intro: [
        'Prompt Generator turns a simple idea into a detailed, ready-to-use prompt for photos, art, writing, marketing, code, video, music, business and education.',
        'Pick words inline to refine the prompt, then copy it to use with your favourite AI tool.',
      ],
      steps: ['Open Prompt Generator and choose a category.', 'Type your idea in a few words.', 'Click suggested nouns and verbs to refine it.', 'Copy the finished prompt.'],
      faqs: [
        { q: 'Is the prompt generator free?', a: 'Yes. It runs in your browser and is free to use with no sign-up.' },
      ],
    },
    tools: {
      intro: [
        'This page lists every free QuikTools tool in one place. Browse PDF, image, document, writing, invoice, email signature, bulk and Local AI tools, each with its own detail page.',
        'Every tool works in your browser with zero uploads and no watermark.',
      ],
      steps: ['Browse the tool list on this page.', 'Open the tool detail page to see features and FAQs.', 'Launch the tool and work on your file.'],
      faqs: [
        { q: 'Are all QuikTools tools free?', a: 'Yes. Every tool listed here is free, without a watermark or paywall.' },
      ],
    },
    guide: {
      intro: [
        'Guided Setup builds a complete document checklist for a life event such as a student visa, work move, HR onboarding or tax filing.',
        'Answer a few questions about your country and situation, then generate an ordered pack of documents to edit and print.',
      ],
      steps: ['Open Guided Setup and choose a journey.', 'Select your country and situation.', 'Review the generated checklist.', 'Open each document in the editor to fill and print.'],
      faqs: [
        { q: 'Does Guided Setup submit government forms for me?', a: 'No. It links to official authority websites and helps you prepare documents. You always submit forms yourself.' },
      ],
    },
    terms: {
      intro: [
        'These terms, conditions and privacy notes explain how QuikTools at howbowdat.com processes files locally, what stays on your device, and the rules for using the tools.',
      ],
      steps: [],
      faqs: [
        { q: 'Do I keep ownership of the documents I create?', a: 'Yes. You keep full ownership and responsibility for every document, image, PDF and spreadsheet you create or edit.' },
      ],
    },
    privacy: {
      intro: [
        'This Privacy Policy explains how QuikTools at howbowdat.com handles your files, accounts, cookies and ads. In short: your files are processed in your browser and are never uploaded to our server.',
      ],
      steps: [],
      faqs: [
        { q: 'Does QuikTools sell my personal data?', a: 'No. QuikTools does not sell your data. Google AdSense may use cookies for ads after you consent.' },
        { q: 'How do I opt out of personalised ads?', a: 'Open Google Ads Settings at google.com/settings/ads and turn off personalised ads. You can also clear your consent choice by clearing site data.' },
      ],
    },
    bills: {
      intro: ['Purchase Bills records vendor bills, due dates and payable ageing in your browser.', 'Add a bill, track what is due and export a summary for your bookkeeping without uploading ledger data.'],
      steps: ['Open Purchase Bills.', 'Add a vendor bill with date and amount.', 'Track due dates and ageing.', 'Export or print the ledger.'],
      faqs: [{ q: 'Is my accounting data uploaded?', a: 'No. Bills and ledgers stay in your browser storage.' }],
    },
    statement: {
      intro: ['Statement of Account creates customer and vendor statements with running balances and ageing summaries.', 'Pick a party, review the entries and print a clean statement for payment follow-up.'],
      steps: ['Open Statement of Account.', 'Choose the customer or vendor.', 'Review balances and ageing.', 'Print or save the statement.'],
      faqs: [{ q: 'Can I share a statement as PDF?', a: 'Yes. Use the print action to save the statement as a PDF.' }],
    },
    reconcile: {
      intro: ['Reconciliation matches imported bank statement rows against your invoices and purchase bills.', 'Import a CSV, TXT or PDF bank statement and let the browser line up payments with your ledger.'],
      steps: ['Open Reconciliation.', 'Import your bank statement file.', 'Review the matched and unmatched rows.', 'Fix differences in your books.'],
      faqs: [{ q: 'Is my bank statement uploaded?', a: 'No. The statement is read and matched inside your browser.' }],
    },
  };

  const SECTION_STEPS = {
    pdftools: ['Open the PDF tool page.', 'Drop in your PDF file.', 'Adjust the settings and preview the result.', 'Download the finished PDF.'],
    imagestudio: ['Open the image tool page.', 'Drop in your image.', 'Adjust the settings and preview the result.', 'Download the processed image.'],
    writing: ['Open the writing tool page.', 'Paste or type your text.', 'Choose a mode or option.', 'Copy or download the result.'],
    filetools: ['Open the file tool page.', 'Load your PDF or PNG.', 'Change the metadata or security settings.', 'Save the updated file.'],
    tools: ['Read the features and FAQs on this page.', 'Open the linked tool to start.', 'Work on your file in the browser.'],
  };

  function escHtml(value) {
    return String(value == null ? '' : value)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function faqHtml(items) {
    return (items || []).map((item, idx) => `<details class="qd-faq"${idx === 0 ? ' open' : ''}><summary>${escHtml(item.q)}</summary><p>${escHtml(item.a)}</p></details>`).join('');
  }

  function footerHtml(prefix) {
    const pre = prefix === '#' ? '#/' : '/';
    const year = new Date().getFullYear();
    return `<footer class="qd-land-footer">
      <div class="qd-land-footer-inner">
        <div class="qd-land-footer-brand">
          <strong>QuikTools</strong>
          <p>Free browser tools for PDFs, images, documents, invoices and private Local AI. Files stay on your device. Website: howbowdat.com.</p>
        </div>
        <nav class="qd-land-footer-links" aria-label="Footer">
          <div>
            <p class="qd-land-footer-h">Tools</p>
            <a href="${pre}pdftools">PDF Studio</a>
            <a href="${pre}imagestudio">Image Studio</a>
            <a href="${pre}writing">Writing Tools</a>
            <a href="${pre}services">Documents</a>
            <a href="${pre}invoices">Invoices</a>
          </div>
          <div>
            <p class="qd-land-footer-h">More</p>
            <a href="${pre}emailsig">Email Signature</a>
            <a href="${pre}bulk">Bulk Create</a>
            <a href="${pre}scan">Scan &amp; OCR</a>
            <a href="${pre}filetools">File Tools</a>
            <a href="${pre}local-ai">Local AI</a>
          </div>
          <div>
            <p class="qd-land-footer-h">Legal</p>
            <a href="${pre}privacy">Privacy Policy</a>
            <a href="${pre}terms">Terms &amp; Conditions</a>
            <a href="${pre}docs">Documentation</a>
            <a href="${pre}tools">All Tools</a>
          </div>
        </nav>
        <p class="qd-land-footer-note">© ${year} QuikTools (howbowdat.com). Your files are processed in your browser and are never uploaded. <a href="${pre}privacy">Privacy Policy</a> · <a href="${pre}terms">Terms</a></p>
      </div>
    </footer>`;
  }

  function routeFaqs(meta) {
    const guide = ROUTE_GUIDE[meta.key];
    if (guide && guide.faqs) return guide.faqs;
    return [
      { q: `Is ${meta.title.replace(/\s*\|\s*QuikTools$/, '').split(' — ')[0]} free on QuikTools?`, a: 'Yes. This tool is free to use in your browser on howbowdat.com, with no watermark.' },
      { q: 'Are my files uploaded when I use this tool?', a: 'No. QuikTools processes files inside your browser, so your documents and images stay on your device.' },
    ];
  }

  function buildStaticContent(meta) {
    const m = meta || resolveSeoMeta('home');
    const key = m.key;
    if (key === 'home') {
      return `<section class="qd-static-intro">
        <h1>QuikTools — Free Online PDF Editor, Invoice &amp; Payslip Generator, AI Background Remover &amp; Local AI</h1>
        <p>${escHtml(m.description)}</p>
        <p>QuikTools at howbowdat.com is a free browser studio. Edit and compress PDFs, remove image backgrounds, create payslips, invoices and email signatures, run OCR, and chat with private Local AI. Every tool runs on your device, so your files are never uploaded.</p>
        <h2>Free tools on QuikTools</h2>
        <ul>
          <li><a href="/pdftools">PDF Studio — edit, compress, merge, split, redact and sign PDFs</a></li>
          <li><a href="/imagestudio">Image Studio — AI background remover, compressor, passport and ID photo sheets</a></li>
          <li><a href="/services">Documents — payslips, offer letters, certificates and 312 printable templates</a></li>
          <li><a href="/invoices">Invoices — GST, VAT and sales tax invoices for 47 regions</a></li>
          <li><a href="/writing">Writing Tools — paraphraser, grammar checker, summariser and citations</a></li>
          <li><a href="/emailsig">Email Signature Generator — HTML signatures for Gmail and Outlook</a></li>
          <li><a href="/bulk">Bulk Create — CSV to PDF batches and batch data extraction</a></li>
          <li><a href="/scan">Scan &amp; OCR — image to text converter</a></li>
          <li><a href="/filetools">File Tools — metadata editor, EXIF stripper and AES-256 PDF protection</a></li>
          <li><a href="/local-ai">Local AI — private in-browser assistant</a></li>
        </ul>
        <h2>Frequently asked questions</h2>
        <div class="qd-faq-list">${faqHtml(HOME_FAQ)}</div>
        ${footerHtml('')}
      </section>`;
    }

    const guide = ROUTE_GUIDE[key];
    const section = (m.canonicalUrl || '').replace(SITE_URL, '').split('/').filter(Boolean)[0] || key;
    const steps = (guide && guide.steps && guide.steps.length) ? guide.steps : (SECTION_STEPS[section] || []);
    const title = m.title.replace(/\s*\|\s*QuikTools$/, '');
    const intros = (guide && guide.intro) ? guide.intro : [
      m.description,
      `Use ${title.split(' — ')[0]} on howbowdat.com. The tool runs in your browser, so your files stay on your device and are not uploaded to a server.`,
    ];
    const privacy = key === 'privacy' || key === 'terms'
      ? `<h2>Privacy Policy for howbowdat.com</h2>${PRIVACY_SECTIONS.map((s) => `<h3>${escHtml(s.h)}</h3><p>${escHtml(s.p)}</p>`).join('')}`
      : '';
    const legalTerms = key === 'terms'
      ? `<h2>Terms of Use</h2><p>Use QuikTools only for lawful work. PDF password recovery must be used only on files you own or have permission to access. Templates and AI drafts are provided as-is, so review tax, legal and official documents before use. You keep ownership of the documents you create.</p>`
      : '';
    return `<section class="qd-static-intro">
      <h1>${escHtml(title)}</h1>
      <p>${escHtml(m.description)}</p>
      ${intros.map((p) => `<p>${escHtml(p)}</p>`).join('')}
      ${steps.length ? `<h2>How it works</h2><ol>${steps.map((s) => `<li>${escHtml(s)}</li>`).join('')}</ol>` : ''}
      ${privacy}${legalTerms}
      <h2>Frequently asked questions</h2>
      <div class="qd-faq-list">${faqHtml(routeFaqs(m))}</div>
      <p><a href="/">Explore all QuikTools tools</a> · <a href="/privacy">Privacy Policy</a> · <a href="/terms">Terms</a></p>
    </section>`;
  }

  function notFoundMeta(cleanPath) {
    const path = cleanPath && cleanPath !== '/' ? `${SITE_URL}${cleanPath}` : `${SITE_URL}/`;
    return {
      key: 'not-found',
      siteUrl: SITE_URL,
      siteName: SITE_NAME,
      logoUrl: LOGO_URL,
      title: 'Page not found | QuikTools',
      description: 'This page does not exist. Browse all QuikTools tools to find a free PDF, document, image, writing, or AI tool that runs in your browser.',
      keywords: 'QuikTools, free online tools',
      category: 'WebApplication',
      indexable: false,
      robots: 'noindex, follow',
      canonicalUrl: path,
      features: DEFAULT_META.features,
      notFound: true,
    };
  }

  function resolveSeoMeta(routeOrPath) {
    let key = 'home';
    let cleanPath = '/';
    let notFound = false;
    if (typeof routeOrPath === 'string') {
      const cleaned = routeOrPath.split('?')[0].split('#')[0].replace(/^\/+|\/+$/g, '');
      cleanPath = cleaned ? `/${cleaned}` : '/';
      if (!cleaned || cleaned === 'index.html') key = 'home';
      else if (ROUTE_META[cleaned]) key = cleaned;
      else {
        const first = cleaned.split('/')[0];
        const hasSub = cleaned.includes('/');
        if (ROUTE_META[first]) {
          if (!hasSub || DYNAMIC_ROOTS.has(first)) key = first;
          else notFound = true;
        } else if (DYNAMIC_ROOTS.has(first)) {
          key = 'home';
        } else {
          notFound = true;
        }
      }
    } else if (routeOrPath && typeof routeOrPath === 'object') {
      const view = String(routeOrPath.view || 'home');
      const sub = String(routeOrPath.sub || '');
      const joined = sub ? `${view}/${sub}` : view;
      if (ROUTE_META[joined]) key = joined;
      else if (DYNAMIC_ROOTS.has(view)) key = ROUTE_META[view] ? view : 'home';
      else if (ROUTE_META[view]) { key = view; notFound = Boolean(sub); }
      else if (PARENT_VIEWS[view]) key = PARENT_VIEWS[view];
      else notFound = true;
      cleanPath = notFound ? `/${view}${sub ? `/${sub}` : ''}` : (ROUTE_META[key] ? ROUTE_META[key].path : '/');
    }

    if (notFound) return notFoundMeta(cleanPath);

    const base = ROUTE_META[key] || DEFAULT_META;
    const isIndexable = base.indexable !== false;
    const canonicalPath = base.path || cleanPath || '/';
    const canonicalUrl = canonicalPath === '/' ? `${SITE_URL}/` : `${SITE_URL}${canonicalPath}`;

    return {
      key,
      siteUrl: SITE_URL,
      siteName: SITE_NAME,
      logoUrl: LOGO_URL,
      title: base.title || DEFAULT_META.title,
      description: base.description || DEFAULT_META.description,
      keywords: base.keywords || DEFAULT_META.keywords,
      category: base.category || DEFAULT_META.category,
      indexable: isIndexable,
      robots: isIndexable
        ? 'index, follow, max-image-preview:large, max-snippet:-1, max-video-preview:-1'
        : 'noindex, nofollow',
      canonicalUrl,
      features: base.features || DEFAULT_META.features,
    };
  }

  function buildJsonLd(meta) {
    const m = meta || resolveSeoMeta('home');
    const graph = [
      {
        '@type': 'Organization',
        '@id': `${SITE_URL}/#organization`,
        name: SITE_NAME,
        url: `${SITE_URL}/`,
        logo: {
          '@type': 'ImageObject',
          url: LOGO_URL,
        },
        sameAs: ['https://buymeacoffee.com/quiktools'],
      },
      {
        '@type': 'WebSite',
        '@id': `${SITE_URL}/#website`,
        url: `${SITE_URL}/`,
        name: SITE_NAME,
        description: DEFAULT_META.description,
        publisher: { '@id': `${SITE_URL}/#organization` },
        potentialAction: {
          '@type': 'SearchAction',
          target: {
            '@type': 'EntryPoint',
            urlTemplate: `${SITE_URL}/services?q={search_term_string}`,
          },
          'query-input': 'required name=search_term_string',
        },
      },
      {
        '@type': 'SoftwareApplication',
        '@id': `${m.canonicalUrl}#app`,
        name: m.key === 'home' ? SITE_NAME : m.title.replace(/\s*\|\s*QuikTools$/, ''),
        url: m.canonicalUrl,
        applicationCategory: m.category,
        operatingSystem: 'Any (Web Browser: Chrome, Edge, Firefox, Safari)',
        isAccessibleForFree: true,
        browserRequirements: 'Requires JavaScript, HTML5 Canvas, WebAssembly; WebGPU optional for Local AI acceleration',
        description: m.description,
        featureList: m.features,
        offers: {
          '@type': 'Offer',
          price: '0',
          priceCurrency: 'USD',
          availability: 'https://schema.org/InStock',
        },
        publisher: { '@id': `${SITE_URL}/#organization` },
      },
    ];

    if (m.key !== 'home' && m.indexable) {
      const crumbs = [
        { '@type': 'ListItem', position: 1, name: 'QuikTools', item: `${SITE_URL}/` },
      ];
      const parts = m.canonicalUrl.replace(SITE_URL, '').split('/').filter(Boolean);
      const shortTitle = m.title.replace(/\s*\|\s*QuikTools$/, '').replace(/\s+—\s+.*$/, '');
      const CRUMB_NAMES = {
        tools: 'All tools', pdftools: 'PDF Studio', imagestudio: 'Image Studio', writing: 'Writing tools',
        filetools: 'File tools', services: 'Document generator', invoices: 'Invoicing', emailsig: 'Email signature',
        bulk: 'Bulk create', scan: 'Scan & OCR', guide: 'Guided setup', 'local-ai': 'Local AI', promptgen: 'Prompt generator', docs: 'Documentation',
      };
      let acc = SITE_URL;
      parts.forEach((seg, idx) => {
        acc += `/${seg}`;
        const isLast = idx === parts.length - 1;
        const name = isLast
          ? shortTitle
          : (CRUMB_NAMES[seg] || seg.replace(/[-_]/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase()));
        crumbs.push({
          '@type': 'ListItem',
          position: idx + 2,
          name,
          item: acc,
        });
      });
      graph.push({
        '@type': 'BreadcrumbList',
        itemListElement: crumbs,
      });
    } else if (m.key === 'home') {
      graph.push({
        '@type': 'FAQPage',
        mainEntity: HOME_FAQ.map((f) => ({
          '@type': 'Question',
          name: f.q,
          acceptedAnswer: { '@type': 'Answer', text: f.a },
        })),
      });
      graph.push({
        '@type': 'ItemList',
        name: 'QuikTools Free Browser Utilities',
        itemListElement: [
          { '@type': 'ListItem', position: 1, name: 'Free Online PDF Editor & Compressor', url: `${SITE_URL}/pdftools` },
          { '@type': 'ListItem', position: 2, name: 'AI Background Remover & Image Studio', url: `${SITE_URL}/imagestudio` },
          { '@type': 'ListItem', position: 3, name: 'Payslip & 312 Document Templates', url: `${SITE_URL}/services` },
          { '@type': 'ListItem', position: 4, name: 'GST & VAT Invoice Generator', url: `${SITE_URL}/invoices` },
          { '@type': 'ListItem', position: 5, name: 'Offline AI Paraphraser & Humanizer', url: `${SITE_URL}/writing` },
          { '@type': 'ListItem', position: 6, name: 'HTML Email Signature Generator', url: `${SITE_URL}/emailsig` },
          { '@type': 'ListItem', position: 7, name: 'Bulk CSV to PDF Generator', url: `${SITE_URL}/bulk` },
          { '@type': 'ListItem', position: 8, name: 'Online OCR Image to Text Converter', url: `${SITE_URL}/scan` },
          { '@type': 'ListItem', position: 9, name: 'Quik Private Local AI Chat', url: `${SITE_URL}/local-ai` },
        ],
      });
    }

    return {
      '@context': 'https://schema.org',
      '@graph': graph,
    };
  }

  function escAttr(v) {
    return String(v == null ? '' : v)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  function safeJsonLdString(schema) {
    return JSON.stringify(schema).replace(/<\/script/gi, '<\\/script');
  }

  function injectIntoHtml(html, reqPath) {
    const meta = resolveSeoMeta(reqPath);
    const jsonLd = safeJsonLdString(buildJsonLd(meta));
    return String(html || '')
      .replace(/<title>[\s\S]*?<\/title>/i, `<title>${escAttr(meta.title)}</title>`)
      .replace(/<meta name="description" content="[^"]*"\s*\/?>/i, `<meta name="description" content="${escAttr(meta.description)}" />`)
      .replace(/<meta name="keywords" content="[^"]*"\s*\/?>/i, `<meta name="keywords" content="${escAttr(meta.keywords)}" />`)
      .replace(/<meta name="robots" content="[^"]*"\s*\/?>/i, `<meta name="robots" content="${escAttr(meta.robots)}" />`)
      .replace(/<meta name="googlebot" content="[^"]*"\s*\/?>/i, `<meta name="googlebot" content="${escAttr(meta.robots)}" />`)
      .replace(/<link rel="canonical" href="[^"]*"\s*\/?>/i, `<link rel="canonical" href="${escAttr(meta.canonicalUrl)}" />`)
      .replace(/<meta property="og:title" content="[^"]*"\s*\/?>/i, `<meta property="og:title" content="${escAttr(meta.title)}" />`)
      .replace(/<meta property="og:description" content="[^"]*"\s*\/?>/i, `<meta property="og:description" content="${escAttr(meta.description)}" />`)
      .replace(/<meta property="og:url" content="[^"]*"\s*\/?>/i, `<meta property="og:url" content="${escAttr(meta.canonicalUrl)}" />`)
      .replace(/<meta name="twitter:title" content="[^"]*"\s*\/?>/i, `<meta name="twitter:title" content="${escAttr(meta.title)}" />`)
      .replace(/<meta name="twitter:description" content="[^"]*"\s*\/?>/i, `<meta name="twitter:description" content="${escAttr(meta.description)}" />`)
      .replace(/<script type="application\/ld\+json" id="qdRouteSchema">[\s\S]*?<\/script>/i, `<script type="application/ld+json" id="qdRouteSchema">${jsonLd}</script>`)
      .replace(/<!-- qd:content-start -->[\s\S]*?<!-- qd:content-end -->/i, `<!-- qd:content-start -->${buildStaticContent(meta)}<!-- qd:content-end -->`);
  }

  return {
    SITE_URL,
    SITE_NAME,
    ROUTE_META,
    HOME_FAQ,
    resolveSeoMeta,
    buildJsonLd,
    buildStaticContent,
    faqHtml,
    footerHtml,
    injectIntoHtml,
  };
}));
