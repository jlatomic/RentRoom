"use client";

import Link from "next/link";

import { ErrorNotice, LoadingBlock } from "@/components/admin/admin-state";
import { useApi } from "@/lib/admin-api";
import type { AdminStats } from "@/lib/types";

function StatCard({ label, value }: { label: string; value: number }) {
  return (
    <li className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <p className="text-slate-600">{label}</p>
      <p className="mt-1 text-4xl font-bold text-slate-900">{value}</p>
    </li>
  );
}

export function DashboardView() {
  const { data, error, loading, reload } = useApi<AdminStats>("/api/admin/stats");

  if (loading) return <LoadingBlock label="Cargando métricas" />;
  if (error || !data) {
    return <ErrorNotice message={error ?? "No hay datos disponibles."} onRetry={reload} />;
  }

  const occupancy = data.active_rooms > 0 ? Math.round((data.available_rooms / data.active_rooms) * 100) : 0;

  return (
    <section aria-labelledby="dashboard-title" className="flex flex-col gap-6">
      <h1 id="dashboard-title" className="text-3xl font-bold text-slate-900">
        Resumen
      </h1>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard label="Pisos" value={data.total_properties} />
        <StatCard label="Habitaciones" value={data.total_rooms} />
        <StatCard label="Disponibles" value={data.available_rooms} />
        <StatCard label="Solicitudes pendientes" value={data.pending_leads} />
      </ul>

      <div className="grid gap-4 lg:grid-cols-2">
        <section
          aria-labelledby="disponibilidad-title"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 id="disponibilidad-title" className="text-xl font-semibold text-slate-900">
            Disponibilidad
          </h2>
          <p className="mt-2 text-slate-600">
            {data.available_rooms} de {data.active_rooms} habitaciones activas disponibles ({occupancy}%).
            {data.total_rooms - data.active_rooms > 0
              ? ` ${data.total_rooms - data.active_rooms} deshabilitadas no se muestran en la web.`
              : ""}
          </p>
          <div
            role="progressbar"
            aria-label="Porcentaje de habitaciones activas disponibles"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={occupancy}
            className="mt-4 h-3 overflow-hidden rounded-full bg-slate-200"
          >
            <div className="h-full rounded-full bg-brand-600" style={{ width: `${occupancy}%` }} />
          </div>
          <Link
            href="/admin/rooms"
            className="mt-4 inline-flex min-h-11 items-center rounded-lg font-semibold text-brand-700 hover:text-brand-600"
          >
            Gestionar pisos y habitaciones
          </Link>
        </section>

        <section
          aria-labelledby="solicitudes-title"
          className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
        >
          <h2 id="solicitudes-title" className="text-xl font-semibold text-slate-900">
            Solicitudes
          </h2>
          <ul className="mt-3 flex flex-col gap-2 text-slate-700">
            <li className="flex justify-between gap-4">
              <span>Pendientes</span>
              <span className="font-semibold">{data.pending_leads}</span>
            </li>
            <li className="flex justify-between gap-4">
              <span>Contactadas</span>
              <span className="font-semibold">{data.contacted_leads}</span>
            </li>
            <li className="flex justify-between gap-4">
              <span>Descartadas</span>
              <span className="font-semibold">{data.discarded_leads}</span>
            </li>
          </ul>
          <Link
            href="/admin/leads"
            className="mt-4 inline-flex min-h-11 items-center rounded-lg font-semibold text-brand-700 hover:text-brand-600"
          >
            Ver solicitudes
          </Link>
        </section>
      </div>
    </section>
  );
}
