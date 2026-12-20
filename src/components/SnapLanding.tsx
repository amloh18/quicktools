import React, { useEffect, useRef, useState } from 'react';

export interface SnapLandingProps {
  onNavigate?: (route: string) => void;
  mosaicCanvas?: React.ReactNode;
}

const SECTIONS = [
  { id: 'hero', num: '01', label: 'Overview', clip: 'inset(0% 0% 0% 0% round 0px)', veil: 0.24 },
  { id: 'workflows', num: '02', label: 'Complete Suite', clip: 'inset(4% 3% 4% 3% round 22px)', veil: 0.56 },
  { id: 'docgen', num: '03', label: 'Document Generation', clip: 'inset(6% 5% 6% 5% round 24px)', veil: 0.68 },
  { id: 'bulk', num: '04', label: 'Bulk Tools', clip: 'inset(5% 4% 5% 4% round 22px)', veil: 0.68 },
  { id: 'writing', num: '05', label: 'Writing Tools', clip: 'inset(7% 5% 7% 5% round 24px)', veil: 0.68 },
  { id: 'media', num: '06', label: 'Image & PDF Tools', clip: 'inset(4% 3% 4% 3% round 20px)', veil: 0.64 },
  { id: 'launch', num: '07', label: 'Launch', clip: 'inset(2% 1% 2% 1% round 14px)', veil: 0.34 },
];

const WORKFLOW_CARDS = [
  { num: '01', title: 'Document Generator', copy: 'Payslips, letters, resumes, certificates, invoices & guided visa sets built to crisp A4 PDF.', route: '#/services' },
  { num: '02', title: 'Bulk Tools', copy: 'Extract multi-file folders into CSV with AI pattern fill, or generate numbered PDFs/ZIPs.', route: '#/bulk' },
  { num: '03', title: 'Writing Tools', copy: 'Local WebGPU / WASM paraphraser, grammar, humanizer, detector, translator & citations.', route: '#/writing' },
  { num: '04', title: 'Image & PDF Tools', copy: 'Crop, resize, stitch, scrub hidden EXIF GPS metadata, OCR, merge, split & redact PDFs.', route: '#/imagestudio' },
];

const SPOTLIGHTS = [
  {
    secIdx: 2,
    lines: ['document', 'generation', 'made exact'],
    badge: '03 · DOCUMENT GENERATOR',
    body: 'Generate print-sharp payslips, employment letters, resumes, invoices, certificates, and guided visa/tax checklists from reusable company and employee rosters.',
    cta: 'Open document tools',
    href: '#/services',
    altCta: 'Guided setup',
    altHref: '#/guide',
    rows: ['Payslips & Salary Certificates', 'Guided Visa & Tax Checklists', 'Custom {{Tokens}} & QR Stamp'],
  },
  {
    secIdx: 3,
    lines: ['bulk CSV', '& batch', 'documents'],
    badge: '04 · BULK TOOLS',
    body: 'Drop dozens of PDFs, Word docs, or scans to extract a clean Excel-ready CSV with AI pattern matching—or generate hundreds of sequentially numbered certificates in one batch.',
    cta: 'Open bulk tools',
    href: '#/bulk',
    rows: ['Files → CSV AI Pattern Fill', 'CSV / People → Batch PDF & ZIP', 'Collision-Safe Serial Counters'],
  },
  {
    secIdx: 4,
    lines: ['offline AI', 'writing', 'bench'],
    badge: '05 · WRITING TOOLS',
    body: 'Paraphrase, grammar-check, humanize drafts, detect AI cadence, translate across languages, and format citations using cached browser AI weights with zero cloud logging.',
    cta: 'Open writing tools',
    href: '#/writing',
    rows: ['Paraphraser & Humanizer', 'Grammar, Tone & Readability', 'On-Device WebGPU / WASM'],
  },
  {
    secIdx: 5,
    lines: ['image, OCR', '& PDF', 'utilities'],
    badge: '06 · IMAGE & PDF BENCH',
    body: 'Crop ID photos to exact presets, resize in batch, stitch scans side-by-side, scrub hidden camera EXIF GPS metadata, extract text via OCR, or permanently redact PDFs.',
    cta: 'Open image studio',
    href: '#/imagestudio',
    altCta: 'Open PDF tools',
    altHref: '#/tools',
    rows: ['Crop, Batch Resize & Stitch', 'EXIF Metadata Stripper', 'OCR & Permanent PDF Redact'],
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
          QuickDoc tools
        </a>
        <a
          href="#/login"
          onClick={(e) => go(e, '#/login')}
          className="rounded-full bg-[#F5F4ED] px-4 py-1.5 text-xs font-semibold text-[#161605] transition hover:opacity-90"
        >
          Log in
        </a>
      </div>

      {/* Right-edge section index indicator */}
      <nav className="qd-sec-dots" aria-label="Landing sections">
        {SECTIONS.map((s, idx) => (
          <button
            key={s.id}
            type="button"
            className={`qd-sec-dot ${idx === activeIndex ? 'is-active' : ''}`}
            onClick={() => jumpToSection(idx)}
            aria-label={`Jump to ${s.label}`}
          >
            <span>{s.num}</span>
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
                All-in-One Browser Document &amp; AI Suite
              </span>
              <h1 className="text-[clamp(2.4rem,5.2vw,4.5rem)] leading-[1.03] font-light tracking-[-0.03em] text-[#F5F4ED]">
                <span className="qd-mask-line"><span style={{ '--stagger': 0 } as React.CSSProperties}>create docs, process</span></span>
                <span className="qd-mask-line"><span style={{ '--stagger': 1 } as React.CSSProperties}>bulk CSVs, write &amp;</span></span>
                <span className="qd-mask-line"><span style={{ '--stagger': 2 } as React.CSSProperties}>edit media locally.</span></span>
              </h1>
            </div>
            <div className="space-y-5">
              <p className="max-w-sm text-sm leading-relaxed text-[rgba(245,244,237,0.78)]">
                QuickDoc tools combines Document Generation, Bulk CSV &amp; batch PDF pipelines, offline WebGPU Writing Tools, and private Image &amp; PDF utilities in one zero-upload tab.
              </p>
              <div className="flex flex-wrap gap-3">
                <button
                  type="button"
                  onClick={() => jumpToSection(1)}
                  className="rounded-full border border-[rgba(245,244,237,0.26)] px-4 py-2 text-[11px] font-medium tracking-[0.1em] text-[#F5F4ED] uppercase transition hover:bg-[rgba(245,244,237,0.08)]"
                >
                  Explore Tools ↓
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
                <span className="text-[11px] font-medium tracking-[0.12em] text-[rgba(245,244,237,0.62)] uppercase">02 · Complete Tool Suite</span>
                <h2 className="mt-1 text-[clamp(1.8rem,3.6vw,3rem)] font-light tracking-[-0.025em] text-[#F5F4ED]">
                  Four dedicated studios. Every file stays on your device.
                </h2>
              </div>
            </div>
            <div className="qd-3d-stage grid gap-4 md:grid-cols-2 lg:grid-cols-4">
              {WORKFLOW_CARDS.map((card, i) => (
                <a
                  key={card.num}
                  href={card.route}
                  onClick={(e) => go(e, card.route)}
                  onMouseMove={handleCardMove}
                  onMouseLeave={handleCardLeave}
                  className="qd-3d-card flex flex-col justify-between rounded-2xl border border-[rgba(245,244,237,0.2)] bg-[rgba(245,244,237,0.05)] p-5 transition hover:border-[#F5F4ED]"
                  style={{ '--tz': `${(i % 2) * 8}px` } as React.CSSProperties}
                >
                  <div className="qd-3d-depth-layer space-y-3">
                    <span className="text-[11px] font-semibold tracking-widest text-[rgba(245,244,237,0.58)] tabular-nums">{card.num}</span>
                    <h3 className="text-base font-semibold text-[#F5F4ED]">{card.title}</h3>
                    <p className="text-xs leading-relaxed text-[rgba(245,244,237,0.72)]">{card.copy}</p>
                  </div>
                  <span className="mt-6 text-[11px] font-semibold tracking-wider text-[#F5F4ED] uppercase">Open →</span>
                </a>
              ))}
            </div>
          </div>
        </section>

        {/* 03–06 Dwell-Style 3-Column Tool Spotlights */}
        {SPOTLIGHTS.map((spot) => (
          <section key={spot.badge} className="qd-snap-sec" data-sec-idx={spot.secIdx}>
            <div className="qd-snap-inner qd-spotlight">
              <div>
                <h2 className="text-[clamp(1.9rem,3.4vw,3.1rem)] leading-[1.07] font-light tracking-[-0.028em] text-[#F5F4ED]">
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

        {/* 07 Launch CTA */}
        <section className="qd-snap-sec" data-sec-idx="6">
          <div className="qd-snap-inner text-center space-y-6">
            <span className="text-[11px] font-medium tracking-[0.12em] text-[rgba(245,244,237,0.62)] uppercase">07 · Private By Architecture</span>
            <h2 className="text-[clamp(2rem,4.5vw,3.8rem)] font-light tracking-[-0.03em] text-[#F5F4ED]">
              Ready when your work is.
            </h2>
            <p className="mx-auto max-w-lg text-sm text-[rgba(245,244,237,0.74)]">
              Document Generator, Bulk Tools, offline AI Writing Tools, and Image/PDF utilities run locally in your browser—start immediately as a guest.
            </p>
            <div className="flex flex-wrap justify-center gap-3">
              <a href="#/services" onClick={(e) => go(e, '#/services')} className="rounded-full bg-[#F5F4ED] px-6 py-2.5 text-xs font-semibold tracking-wider text-[#161605] uppercase">
                Launch Studio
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
          </div>
        </section>
      </div>

      {/* Pinned Bottom Capsule Pill Dock */}
      <footer className="relative z-10 flex flex-wrap items-center justify-between gap-3 border-t border-[rgba(245,244,237,0.14)] bg-[#161605] px-6 py-3">
        <nav className="qd-land-pill-dock" aria-label="Studio navigation">
          <a href="#/services" onClick={(e) => go(e, '#/services')} className="qd-pill-link">Documents</a>
          <a href="#/bulk" onClick={(e) => go(e, '#/bulk')} className="qd-pill-link">Bulk</a>
          <a href="#/writing" onClick={(e) => go(e, '#/writing')} className="qd-pill-link">Writing</a>
          <a href="#/imagestudio" onClick={(e) => go(e, '#/imagestudio')} className="qd-pill-link">Image</a>
          <span className="qd-pill-sep" aria-hidden="true">|</span>
          <a href="#/guide" onClick={(e) => go(e, '#/guide')} className="qd-pill-manage">Guided Setup</a>
          <a href="#/services" onClick={(e) => go(e, '#/services')} className="qd-pill-cta">Launch Studio</a>
        </nav>
        <span className="text-xs text-[rgba(245,244,237,0.68)]">100% local · Zero uploads · Guest ready</span>
      </footer>
    </div>
  );
};

export default SnapLanding;
