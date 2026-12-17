import Link from "next/link";

import { SITE_NAME, SITE_TAGLINE } from "@/lib/site";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-30 border-b border-slate-200 bg-white/95 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <Link
          href="/"
          className="flex min-h-11 items-center rounded-lg text-xl font-bold text-brand-700 hover:text-brand-600"
        >
          {SITE_NAME}
        </Link>
        <p className="hidden text-slate-600 sm:block">{SITE_TAGLINE}</p>
      </div>
    </header>
  );
}

export function SiteFooter() {
  return (
    <footer className="mt-16 border-t border-slate-200 bg-white">
      <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6">
        <p className="text-lg font-semibold text-slate-900">{SITE_NAME}</p>
        <p className="mt-1 text-slate-600">
          Alquiler de habitaciones. Consulta la disponibilidad y solicita información sin registrarte.
        </p>
      </div>
    </footer>
  );
}
