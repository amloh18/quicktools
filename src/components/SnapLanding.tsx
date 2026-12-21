import React, { useEffect, useRef, useState } from 'react';

export interface SnapLandingProps {
  onNavigate?: (route: string) => void;
  mosaicCanvas?: React.ReactNode;
}

const SECTIONS = [
  { id: 'hero', label: 'Overview', clip: 'inset(0% 0% 0% 0% round 0px)', veil: 0.24 },
  { id: 'workflows', label: 'Complete Suite', clip: 'inset(4% 3% 4% 3% round 22px)', veil: 0.56 },
  { id: 'docgen', label: 'Document Generator', clip: 'inset(6% 5% 6% 5% round 24px)', veil: 0.68 },
  { id: 'localai', label: 'Local AI', clip: 'inset(5% 4% 5% 4% round 22px)', veil: 0.68 },
  { id: 'bulk', label: 'Bulk Tools', clip: 'inset(6% 4% 6% 4% round 22px)', veil: 0.68 },
  { id: 'writing', label: 'Writing Tools', clip: 'inset(7% 5% 7% 5% round 24px)', veil: 0.68 },
  { id: 'media', label: 'Image & PDF Tools', clip: 'inset(4% 3% 4% 3% round 20px)', veil: 0.64 },
  { id: 'launch', label: 'Launch', clip: 'inset(2% 1% 2% 1% round 14px)', veil: 0.34 },
];

const WORKFLOW_CARDS = [
  { title: 'Document Generator', copy: 'Create payslips, invoices, resumes, offer letters & certificates as print-ready PDFs.', route: '#/services' },
  { title: 'Local AI', copy: 'Ask questions, summarize notes, draft emails & pull out facts on your device. No API keys.', route: '#/local-ai' },
  { title: 'Bulk Tools', copy: 'Turn folders of files into clean CSVs, or create hundreds of numbered PDFs at once.', route: '#/bulk' },
  { title: 'Writing Tools', copy: 'Paraphrase, fix grammar, humanize tone, check AI risk, translate & cite offline.', route: '#/writing' },
  { title: 'PDF Studio', copy: 'Merge, split, compress, sign, run OCR, and permanently redact sensitive PDFs.', route: '#/pdftools' },
  { title: 'Image Studio', copy: 'Crop ID & passport sheets, remove backgrounds, stitch screenshots & strip GPS data.', route: '#/imagestudio' },
  { title: 'Guided Setup', copy: 'Step-by-step checklists for visa, travel, hiring & tax packs with official form links.', route: '#/guide' },
  { title: 'Scan & Security', copy: 'Edit or clear hidden file metadata, lock PDFs with AES-256, or unlock files you own.', route: '#/filetools' },
];

const SPOTLIGHTS = [
  {
    secIdx: 2,
    lines: ['documents', 'ready to print', 'in minutes'],
    badge: 'DOCUMENT GENERATOR',
    body: 'Fill out a simple form to create payslips, invoices, employment letters, resumes, and certificates. Save your company logo and team details once, and reuse them across every page.',
    cta: 'Open document tools',
    href: '#/services',
    altCta: 'Guided setup',
    altHref: '#/guide',
    rows: ['Payslips & Salary Certificates', 'Visa, Tax & Offer Checklists', 'Reusable Company Branding'],
  },
  {
    secIdx: 3,
    lines: ['local AI', 'without', 'the hassle'],
    badge: 'LOCAL AI · ON-DEVICE',
    body: 'Use an AI assistant right in this browser tab. Summarize notes, draft emails, clean up text, and pull out key facts—no terminal setup, no API keys, and nothing sent to the cloud.',
    cta: 'Open Local AI',
    href: '#/local-ai',
    rows: ['Ask, Summarize & Draft', 'Runs on WebGPU / WASM', 'Zero Cloud Logging'],
  },
  {
    secIdx: 4,
    lines: ['bulk CSV', '& batch', 'documents'],
    badge: 'BULK TOOLS',
    body: 'Drop a folder of PDFs or scans to turn them into a neat CSV spreadsheet—or upload a CSV or people list to create hundreds of numbered certificates or payslips in one ZIP.',
    cta: 'Open bulk tools',
    href: '#/bulk',
    rows: ['Files → Clean CSV', 'CSV / People → Batch PDF & ZIP', 'Sequential Numbering'],
  },
  {
    secIdx: 5,
    lines: ['offline', 'writing', 'studio'],
    badge: 'WRITING STUDIO',
    body: 'Rewrite sentences, fix grammar, make stiff drafts sound natural, translate, and format citations side-by-side. Everything runs locally on your device with no subscriptions or word caps.',
    cta: 'Open writing tools',
    href: '#/writing',
    rows: ['Paraphraser & Humanizer', 'Grammar, Tone & Citations', 'Runs Offline After First Load'],
  },
  {
    secIdx: 6,
    lines: ['image, OCR', '& PDF', 'utilities'],
    badge: 'IMAGE & PDF STUDIO',
    body: 'Crop ID and passport photos, stitch screenshots, remove hidden GPS tags from photos, pull text out of scans with OCR, or merge, split, and permanently black out PDFs.',
    cta: 'Open image studio',
    href: '#/imagestudio',
    altCta: 'Open PDF studio',
    altHref: '#/pdftools',
    rows: ['Crop, Stitch & Passport Sheets', 'GPS / EXIF Metadata Stripper', 'OCR & Permanent PDF Redact'],
  },
];

/** Multi-section 100dvh snap-scroll landing with subtle 3D stage, IntersectionObserver morphs, & bottom dock. */
export const SnapLanding: React.FC<SnapLandingProps> = ({ onNavigate, mosaicCanvas }) => {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const nodes = Array.from(scroller.querySelectorAll<HTMLElement>('.qd-snap-sec'));
    if (!nodes.length) return;

    const io = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          const el = entry.target as HTMLElement;
          if (entry.isIntersecting && entry.intersectionRatio >= 0.55) {
            el.classList.add('is-visible');
            const idx = Number(el.dataset.secIdx || 0);
            setActiveIndex(idx);
          } else if (!entry.isIntersecting) {
            el.classList.remove('is-visible');
          }
        }
      },
      { root: scroller, threshold: [0.15, 0.6] },
    );

    nodes[0].classList.add('is-visible');
    nodes.forEach((n) => io.observe(n));
    return () => io.disconnect();
  }, []);

  function jumpToSection(idx: number) {
    const scroller = scrollerRef.current;
    if (!scroller) return;
    const nodes = scroller.querySelectorAll<HTMLElement>('.qd-snap-sec');
    const clamped = Math.max(0, Math.min(nodes.length - 1, idx));
    nodes[clamped]?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  }

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.key === 'ArrowDown' || e.key === 'PageDown') {
      e.preventDefault();
      jumpToSection(activeIndex + 1);
    } else if (e.key === 'ArrowUp' || e.key === 'PageUp') {
      e.preventDefault();
      jumpToSection(activeIndex - 1);
    }
  }

  function go(e: React.MouseEvent, route: string) {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(route);
    }
  }

  function handleCardMove(e: React.MouseEvent<HTMLElement>) {
    const card = e.currentTarget;
    const rect = card.getBoundingClientRect();
    const px = (e.clientX - rect.left) / Math.max(rect.width, 1) - 0.5;
    const py = (e.clientY - rect.top) / Math.max(rect.height, 1) - 0.5;
    card.style.setProperty('--rx', `${(-py * 7).toFixed(2)}deg`);
    card.style.setProperty('--ry', `${(px * 8).toFixed(2)}deg`);
  }

  function handleCardLeave(e: React.MouseEvent<HTMLElement>) {
    e.currentTarget.style.setProperty('--rx', '0deg');
    e.currentTarget.style.setProperty('--ry', '0deg');
  }

  const currentSec = SECTIONS[activeIndex] || SECTIONS[0];

  return (
    <div
      className="qd-snap-shell"
      tabIndex={0}
      onKeyDown={onKeyDown}
      style={
        {
          '--mosaic-clip': currentSec.clip,
          '--veil-alpha': String(currentSec.veil),
        } as React.CSSProperties
      }
    >
      {/* Persistent animated mosaic + clip-path aperture layer */}
      <div className="qd-mosaic-layer">
        {mosaicCanvas ?? <canvas id="mosaicBg" className="h-full w-full" aria-hidden="true" />}
      </div>
      <div className="qd-mosaic-veil" aria-hidden="true" />

      {/* Brand logo & login inside full-bleed content area */}
      <div className="relative z-10 mx-auto flex w-full max-w-[1180px] items-center justify-between px-6 pt-5">
        <a href="#/" onClick={(e) => go(e, '#/')} className="text-base font-semibold tracking-tight text-[#F5F4ED]">
          QuikTools
        </a>
        <a
          href="#/login"
          onClick={(e) => go(e, '#/login')}
          className="rounded-full bg-[#F5F4ED] px-4 py-1.5 text-xs font-semibold text-[#161605] transition hover:opacity-90"
        >
          Log in
        </a>
      </div>

      {/* Right-edge section index indicator (dashes only) */}
      <nav className="qd-sec-dots" aria-label="Landing sections">
        {SECTIONS.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            className={`qd-sec-dot ${idx === activeIndex ? 'is-active' : ''}`}
            onClick={() => jumpToSection(idx)}
            aria-label={`Jump to ${s.label}`}
          >
            <i />
          </button>
        ))}
      </nav>

      {/* Dedicated full-viewport snap-scroll container (No top landing navbar) */}
      <div ref={scrollerRef} className="qd-snap-scroller">
        {/* 01 Hero */}
        <section className="qd-snap-sec is-visible" data-sec-idx="0">
          <div className="qd-snap-inner grid items-end gap-8 md:grid-cols-[minmax(0,1.25fr)_minmax(260px,0.75fr)]">
            <div className="space-y-5">
              <span className="inline-block rounded-full border border-[rgba(245,244,237,0.24)] px-3 py-1 text-[11px] font-medium tracking-[0.14em] text-[rgba(245,244,237,0.72)] uppercase">
                100% in your browser · Zero uploads
              </span>
              <h1 className="text-[clamp(2.35rem,5vw,4.25rem)] leading-[1.2] font-light tracking-[-0.025em] text-[#F5F4ED]">
                <span className="qd-mask-line"><span style={{ '--stagger': 0 } as React.CSSProperties}>create documents,</span></span>
                <span className="qd-mask-line"><span style={{ '--stagger': 1 } as React.CSSProperties}>edit PDFs &amp; images,</span></span>
                <span className="qd-mask-line"><span style={{ '--stagger': 2 } as React.CSSProperties}>run AI locally.</span></span>
              </h1>
            </div>
            <div className="space-y-5">
              <p className="max-w-sm text-sm leading-relaxed text-[rgba(245,244,237,0.78)]">
                QuikTools lets you make payslips, invoices, and letters, batch-convert files, write with Local AI, and edit PDFs or photos—without sending anything to a server.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => jumpToSection(1)}
                  className="rounded-full border border-[rgba(245,244,237,0.26)] px-4 py-2 text-[11px] font-medium tracking-[0.1em] text-[#F5F4ED] uppercase transition hover:bg-[rgba(245,244,237,0.08)]"
                >
                  See all tools ↓
                </button>
                <a
                  href="#/services"
                  onClick={(e) => go(e, '#/services')}
                  className="rounded-full bg-[#F5F4ED] px-5 py-2 text-[11px] font-semibold tracking-[0.1em] text-[#161605] uppercase transition hover:opacity-90"
                >
                  Open Studio
                </a>
              </div>
            </div>
          </div>
        </section>

        {/* 02 Interactive 3D Perspective Stage */}
        <section className="qd-snap-sec" data-sec-idx="1">
          <div className="qd-snap-inner space-y-6">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <span className="text-[11px] font-medium tracking-[0.12em] text-[rgba(245,244,237,0.62)] uppercase">Complete Suite</span>
                <h2 className="mt-1 text-[clamp(1.8rem,3.6vw,3rem)] leading-[1.2] font-light tracking-[-0.025em] text-[#F5F4ED]">
                  Eight everyday tools. Nothing leaves your device.
                </h2>
              </div>
            </div>
            <div className="qd-3d-stage grid gap-3 md:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_CARDS.map((card, i) => (
                <a
                  key={card.route + card.title}
                  href={card.route}
                  onClick={(e) => go(e, card.route)}
                  onMouseMove={handleCardMove}
                  onMouseLeave={handleCardLeave}
                  className="qd-3d-card flex h-full w-full flex-col justify-between rounded-2xl border border-[rgba(245,244,237,0.2)] bg-[rgba(245,244,237,0.05)] p-4 transition hover:border-[#F5F4ED]"
                  style={{ '--tz': `${(i % 2) * 8}px` } as React.CSSProperties}
                >
                  <div className="qd-3d-depth-layer pointer-events-none space-y-2.5">
                    <h3 className="text-base font-semibold text-[#F5F4ED]">{card.title}</h3>
                    <p className="text-xs leading-relaxed text-[rgba(245,244,237,0.74)]">{card.copy}</p>
                  </div>
                  <span className="qd-3d-go pointer-events-none mt-4 text-[11px] font-semibold tracking-wider text-[#F5F4ED] uppercase">Open →</span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 03–07 Dwell-Style 3-Column Tool Spotlights */}
        {SPOTLIGHTS.map((spot) => (
          <section key={spot.badge} className="qd-snap-sec" data-sec-idx={spot.secIdx}>
            <div className="qd-snap-inner qd-spotlight">
              <div>
                <h2 className="text-[clamp(1.9rem,3.4vw,3.1rem)] leading-[1.22] font-light tracking-[-0.025em] text-[#F5F4ED]">
                  {spot.lines.map((line, li) => (
                    <span key={line} className="qd-mask-line">
                      <span style={{ '--stagger': li } as React.CSSProperties}>{line}</span>
                    </span>
                  ))}
                </h2>
              </div>
              <div className="qd-spot-frame">
                <span className="text-[10px] font-semibold tracking-[0.14em] text-[rgba(245,244,237,0.62)] uppercase">{spot.badge}</span>
                <div className="space-y-2.5">
                  {spot.rows.map((r) => (
                    <div key={r} className="rounded-xl border border-[rgba(245,244,237,0.18)] bg-[rgba(245,244,237,0.04)] px-3.5 py-2.5 text-xs text-[#F5F4ED]">
                      {r}
                    </div>
                  ))}
                </div>
                <span className="text-[10px] tracking-[0.1em] text-[rgba(245,244,237,0.56)] uppercase">100% Client-Side</span>
              </div>
              <div className="space-y-5">
                <p className="text-[clamp(0.95rem,1.3vw,1.12rem)] leading-relaxed text-[rgba(245,244,237,0.88)]">{spot.body}</p>
                <div className="flex flex-wrap gap-2.5">
                  <a
                    href={spot.href}
                    onClick={(e) => go(e, spot.href)}
                    className="rounded-full bg-[#F5F4ED] px-4 py-2 text-[11px] font-semibold tracking-wider text-[#161605] uppercase"
                  >
                    {spot.cta}
                  </a>
                  {spot.altCta && spot.altHref && (
                    <a
                      href={spot.altHref}
                      onClick={(e) => go(e, spot.altHref)}
                      className="rounded-full border border-[rgba(245,244,237,0.28)] px-4 py-2 text-[11px] font-medium tracking-wider text-[#F5F4ED] uppercase"
                    >
                      {spot.altCta}
                    </a>
                  )}
                </div>
              </div>
            </div>
          </section>
        ))}

        {/* 08 Launch CTA */}
        <section className="qd-snap-sec" data-sec-idx="7">
          <div className="qd-snap-inner text-center space-y-6">
            <span className="text-[11px] font-medium tracking-[0.12em] text-[rgba(245,244,237,0.62)] uppercase">Private By Design</span>
            <h2 className="text-[clamp(2rem,4.5vw,3.6rem)] leading-[1.2] font-light tracking-[-0.025em] text-[#F5F4ED]">
              Start right away. No account needed.
            </h2>
            <p className="mx-auto max-w-lg text-sm text-[rgba(245,244,237,0.74)]">
              Every tool works immediately as a guest and keeps your files on your device. Sign up later only if you want to sync across devices.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <a href="#/services" onClick={(e) => go(e, '#/services')} className="rounded-full bg-[#F5F4ED] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#161605] uppercase">
                Launch Studio
              </a>
              <a href="#/local-ai" onClick={(e) => go(e, '#/local-ai')} className="rounded-full border border-[rgba(245,244,237,0.28)] px-5 py-2.5 text-xs font-medium tracking-wider text-[#F5F4ED] uppercase">
                Local AI
              </a>
              <a href="#/bulk" onClick={(e) => go(e, '#/bulk')} className="rounded-full border border-[rgba(245,244,237,0.28)] px-5 py-2.5 text-xs font-medium tracking-wider text-[#F5F4ED] uppercase">
                Bulk Tools
              </a>
              <a href="#/writing" onClick={(e) => go(e, '#/writing')} className="rounded-full border border-[rgba(245,244,237,0.28)] px-5 py-2.5 text-xs font-medium tracking-wider text-[#F5F4ED] uppercase">
                Writing Tools
              </a>
              <a href="#/imagestudio" onClick={(e) => go(e, '#/imagestudio')} className="rounded-full border border-[rgba(245,244,237,0.28)] px-5 py-2.5 text-xs font-medium tracking-wider text-[#F5F4ED] uppercase">
                Image Studio
              </a>
            </div>
            <p className="text-xs">
              <a href="#/terms" onClick={(e) => go(e, '#/terms')} className="text-[rgba(245,244,237,0.74)] underline underline-offset-4 hover:text-[#F5F4ED]">
                Terms &amp; Conditions · How we keep your data private →
              </a>
            </p>
          </div>
        </section>
      </div>

      {/* Pinned Bottom Bar: Left note + Right Capsule Pill Dock */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(245,244,237,0.14)] bg-[#161605] px-6 py-3">
        <div className="flex flex-wrap items-center gap-2 text-xs text-[rgba(245,244,237,0.72)]">
          <span>100% local · Zero uploads · Guest ready</span>
          <span aria-hidden="true" className="opacity-40">·</span>
          <a href="#/terms" onClick={(e) => go(e, '#/terms')} className="underline underline-offset-4 hover:text-[#F5F4ED]">Terms &amp; Privacy</a>
        </div>
        <nav className="qd-land-pill-dock" aria-label="Studio navigation">
          <a href="#/services" onClick={(e) => go(e, '#/services')} className="qd-pill-link">Documents</a>
          <a href="#/bulk" onClick={(e) => go(e, '#/bulk')} className="qd-pill-link">Bulk</a>
          <a href="#/writing" onClick={(e) => go(e, '#/writing')} className="qd-pill-link">Writing</a>
          <a href="#/imagestudio" onClick={(e) => go(e, '#/imagestudio')} className="qd-pill-link">Image</a>
          <span className="qd-pill-sep" aria-hidden="true">|</span>
          <a href="#/guide" onClick={(e) => go(e, '#/guide')} className="qd-pill-manage">Guided Setup</a>
          <a href="#/services" onClick={(e) => go(e, '#/services')} className="qd-pill-cta">Launch studio</a>
        </nav>
      </footer>
    </div>
  );
};

export default SnapLanding;
