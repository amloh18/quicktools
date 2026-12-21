import React from 'react';

export interface LandingProps {
  onNavigate?: (route: string) => void;
  mosaicCanvas?: React.ReactNode;
}

const QUICK_MODES = [
  { label: 'Document Generator', route: '#/services' },
  { label: 'Local AI', route: '#/local-ai' },
  { label: 'Bulk Studio', route: '#/bulk' },
  { label: 'Writing Tools', route: '#/writing' },
  { label: 'Image Studio', route: '#/imagestudio' },
  { label: 'PDF & OCR', route: '#/pdftools' },
];

/** Single-viewport (100dvh) editorial landing combining Primary (#161605) & Secondary (#F5F4ED) over mosaicBg. */
export const Landing: React.FC<LandingProps> = ({ onNavigate, mosaicCanvas }) => {
  function go(e: React.MouseEvent, route: string) {
    if (onNavigate) {
      e.preventDefault();
      onNavigate(route);
    }
  }

  return (
    <main
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[#161605] text-[#F5F4ED]"
      style={{ fontFamily: 'var(--font-app)' }}
    >
      {/* Existing animated mosaic background layer */}
      <div className="pointer-events-none absolute inset-0 z-0">
        {mosaicCanvas ?? <canvas id="mosaicBg" className="h-full w-full" aria-hidden="true" />}
      </div>

      {/* Top Navigation Bar */}
      <header className="relative z-10 mx-auto flex w-full max-w-[1280px] items-center justify-between border-b border-[rgba(245,244,237,0.16)] px-6 py-4">
        <a
          href="#/"
          onClick={(e) => go(e, '#/')}
          className="text-base font-semibold tracking-tight text-[#F5F4ED]"
        >
          QuikTools
        </a>

        <nav aria-label="Primary navigation" className="flex items-center gap-6 text-xs font-medium tracking-wider uppercase">
          <a href="#/services" onClick={(e) => go(e, '#/services')} className="text-[rgba(245,244,237,0.68)] transition hover:text-[#F5F4ED]">
            Templates
          </a>
          <a href="#/guide" onClick={(e) => go(e, '#/guide')} className="text-[rgba(245,244,237,0.68)] transition hover:text-[#F5F4ED]">
            Guided Setup
          </a>
          <a
            href="#/services"
            onClick={(e) => go(e, '#/services')}
            className="rounded-full border border-[#F5F4ED] bg-[#F5F4ED] px-4 py-1.5 text-[11px] font-semibold tracking-wider text-[#161605] uppercase transition hover:opacity-90"
          >
            Launch Studio
          </a>
        </nav>
      </header>

      {/* Center Asymmetric Editorial Frame over Animated Mosaic */}
      <section className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-1 flex-col justify-center px-6">
        <div className="grid items-end gap-8 md:grid-cols-[minmax(0,1.25fr)_minmax(260px,0.75fr)]">
          <div className="space-y-5">
            <span className="inline-block border border-[rgba(245,244,237,0.24)] px-3 py-1 text-[11px] font-medium tracking-[0.14em] text-[rgba(245,244,237,0.72)] uppercase">
              Offline · Browser-Native Suite
            </span>
            <h1 className="text-[clamp(2.35rem,5vw,4.3rem)] leading-[1.2] font-light tracking-[-0.025em] text-[#F5F4ED]">
              a quieter way
              <br />
              to build every
              <br />
              document.
            </h1>
          </div>

          <div className="space-y-5 md:pb-2">
            <p className="max-w-sm text-sm leading-relaxed text-[rgba(245,244,237,0.74)]">
              Generate signed PDFs, process spreadsheets in bulk, refine writing offline, and run PDF or image tools—without uploading a byte.
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <a
                href="#/services"
                onClick={(e) => go(e, '#/services')}
                className="rounded-full border border-[#F5F4ED] bg-[#F5F4ED] px-6 py-2.5 text-xs font-semibold tracking-[0.08em] text-[#161605] uppercase transition hover:opacity-90"
              >
                Launch Studio
              </a>
              <a
                href="#/bulk"
                onClick={(e) => go(e, '#/bulk')}
                className="rounded-full border border-[rgba(245,244,237,0.28)] px-5 py-2.5 text-xs font-medium tracking-[0.08em] text-[#F5F4ED] uppercase transition hover:bg-[rgba(245,244,237,0.08)]"
              >
                Bulk Studio
              </a>
            </div>
          </div>
        </div>

        {/* Compact Mode Jump Row */}
        <div className="mt-10 flex flex-wrap items-center gap-2 border-t border-[rgba(245,244,237,0.16)] pt-5">
          <span className="mr-2 text-[11px] font-medium tracking-[0.1em] text-[rgba(245,244,237,0.58)] uppercase">
            Open tool
          </span>
          {QUICK_MODES.map((m) => (
            <a
              key={m.route}
              href={m.route}
              onClick={(e) => go(e, m.route)}
              className="rounded-full border border-[rgba(245,244,237,0.18)] px-3.5 py-1.5 text-xs font-medium text-[#F5F4ED] transition hover:border-[#F5F4ED] hover:bg-[rgba(245,244,237,0.08)]"
            >
              {m.label}
            </a>
          ))}
        </div>
      </section>

      {/* Bottom Utility Strip + Fixed-Height Ad-Safe Slot (Zero Scroll) */}
      <footer className="relative z-10 mx-auto flex w-full max-w-[1280px] flex-wrap items-center justify-between gap-4 border-t border-[rgba(245,244,237,0.16)] px-6 py-3">
        <span className="text-xs text-[rgba(245,244,237,0.68)]">
          100% local · Zero uploads · Guest ready
        </span>
        <div
          className="ad-slot flex h-[56px] w-full max-w-[468px] items-center justify-center border border-[rgba(245,244,237,0.18)] text-[11px] text-[rgba(245,244,237,0.62)] tabular-nums"
          data-ad-slot="page"
          aria-label="Advertisement"
        >
          Ad-safe slot
        </div>
      </footer>
    </main>
  );
};

export default Landing;
