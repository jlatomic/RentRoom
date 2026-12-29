"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";

import { authorizationHeaders, setSessionToken } from "@/lib/admin-api";
import { withBasePath } from "@/lib/site";

const links = [
  { href: "/admin/dashboard", label: "Dashboard" },
  { href: "/admin/rooms", label: "Pisos y habitaciones" },
  { href: "/admin/leads", label: "Solicitudes" },
  { href: "/admin/backups", label: "Copias" },
];

export function AdminShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    try {
      await fetch(withBasePath("/api/auth/logout"), {
        method: "POST",
        credentials: "same-origin",
        headers: authorizationHeaders(),
      });
    } catch {
      setLoggingOut(false);
      return;
    }

    setSessionToken(null);
    router.replace("/admin/login");
    router.refresh();
  }

  return (
    <div className="min-h-dvh bg-slate-100">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex w-full max-w-6xl flex-col gap-3 px-4 py-3 sm:px-6 md:flex-row md:items-center md:justify-between">
          <p className="text-xl font-bold text-brand-700">Panel de administración</p>
          <nav aria-label="Secciones del panel">
            <ul className="flex gap-2 overflow-x-auto">
              {links.map((link) => {
                const active = pathname === link.href;
                return (
                  <li key={link.href}>
                    <Link
                      href={link.href}
                      aria-current={active ? "page" : undefined}
                      className={[
                        "inline-flex min-h-11 items-center whitespace-nowrap rounded-xl px-4 font-semibold transition-colors",
                        active ? "bg-brand-700 text-white" : "text-slate-700 hover:bg-slate-100",
                      ].join(" ")}
                    >
                      {link.label}
                    </Link>
                  </li>
                );
              })}
            </ul>
          </nav>
          <button
            type="button"
            onClick={handleLogout}
            disabled={loggingOut}
            className="inline-flex min-h-11 items-center justify-center self-start rounded-xl px-4 font-semibold text-slate-700 hover:bg-slate-100 disabled:opacity-60 md:self-auto"
          >
            {loggingOut ? "Cerrando…" : "Cerrar sesión"}
          </button>
        </div>
      </header>

      <main className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-8">{children}</main>
    </div>
  );
}
