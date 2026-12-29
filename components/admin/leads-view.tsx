"use client";

import { useState } from "react";

import { Badge } from "@/components/ui/badge";
import { ErrorNotice, LoadingBlock, Notice } from "@/components/admin/admin-state";
import { buttonClasses, inputClasses } from "@/components/ui/styles";
import { apiFetch, errorMessage, useApi } from "@/lib/admin-api";
import { formatDateTime, formatDay } from "@/lib/format";
import { LEAD_STATUSES, LEAD_STATUS_LABELS, type AdminLead, type LeadStatus } from "@/lib/types";
import { isLeadStatus } from "@/lib/validation";

type StatusFilter = "ALL" | LeadStatus;
type NoticeState = { tone: "success" | "error"; text: string } | null;

const toneByStatus: Record<LeadStatus, "warning" | "success" | "neutral"> = {
  PENDING: "warning",
  CONTACTED: "success",
  DISCARDED: "neutral",
};

const telHref = (phone: string) => `tel:${phone.replace(/[^\d+]/g, "")}`;

function replyMailto(lead: AdminLead): string {
  const subject = `Solicitud de información: ${lead.room_name} · ${lead.property_title}`;
  return `mailto:${lead.email}?subject=${encodeURIComponent(subject)}`;
}

export function LeadsView() {
  const { data, error, loading, reload } = useApi<AdminLead[]>("/api/admin/leads");
  const [overrides, setOverrides] = useState<Record<string, LeadStatus>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<StatusFilter>("ALL");
  const [notice, setNotice] = useState<NoticeState>(null);

  async function changeStatus(lead: AdminLead, status: string) {
    if (!isLeadStatus(status) || status === lead.status) return;

    setNotice(null);
    setOverrides((current) => ({ ...current, [lead.id]: status }));
    setPending((current) => ({ ...current, [lead.id]: true }));

    try {
      await apiFetch(`/api/leads/${lead.id}/status`, { method: "PATCH", body: { status } });
      setNotice({
        tone: "success",
        text: `Solicitud de ${lead.full_name} marcada como ${LEAD_STATUS_LABELS[status].toLowerCase()}.`,
      });
    } catch (cause) {
      setOverrides((current) => {
        const nextOverrides = { ...current };
        delete nextOverrides[lead.id];
        return nextOverrides;
      });
      setNotice({ tone: "error", text: errorMessage(cause) });
    } finally {
      setPending((current) => {
        const nextPending = { ...current };
        delete nextPending[lead.id];
        return nextPending;
      });
    }
  }

  if (loading) return <LoadingBlock label="Cargando solicitudes" />;
  if (error || !data) {
    return <ErrorNotice message={error ?? "No hay datos disponibles."} onRetry={reload} />;
  }

  const leads = data.map((lead) =>
    overrides[lead.id] ? { ...lead, status: overrides[lead.id] } : lead,
  );
  const countByStatus = LEAD_STATUSES.reduce(
    (counts, status) => ({ ...counts, [status]: leads.filter((lead) => lead.status === status).length }),
    {} as Record<LeadStatus, number>,
  );
  const visibleLeads = filter === "ALL" ? leads : leads.filter((lead) => lead.status === filter);

  return (
    <section aria-labelledby="leads-title" className="flex flex-col gap-6">
      <div>
        <h1 id="leads-title" className="text-3xl font-bold text-slate-900">
          Solicitudes
        </h1>
        <p className="mt-2 text-slate-600">
          {leads.length} {leads.length === 1 ? "solicitud recibida" : "solicitudes recibidas"}. Cambia el estado con el
          desplegable de cada solicitud.
        </p>
        <p
          data-testid="leads-email-note"
          className="mt-3 max-w-4xl rounded-xl border border-slate-200 bg-slate-50 p-3 text-slate-700"
        >
          Las solicitudes se guardan en esta sección. La aplicación no envía correos automáticos: cuando lo
          consideres, responde al interesado usando su email o su teléfono.
        </p>
      </div>

      <Notice tone={notice?.tone ?? "success"} text={notice?.text ?? ""} />

      <div role="group" aria-label="Filtrar solicitudes por estado" className="flex flex-wrap gap-2">
        {(["ALL", ...LEAD_STATUSES] as StatusFilter[]).map((status) => {
          const active = filter === status;
          const label =
            status === "ALL" ? "Todas" : LEAD_STATUS_LABELS[status];
          const count = status === "ALL" ? leads.length : countByStatus[status];
          return (
            <button
              key={status}
              type="button"
              aria-pressed={active}
              onClick={() => setFilter(status)}
              className={[
                "inline-flex min-h-11 items-center gap-2 rounded-xl border px-4 font-semibold transition-colors",
                active
                  ? "border-brand-700 bg-brand-700 text-white"
                  : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50",
              ].join(" ")}
            >
              {label}
              <span
                className={[
                  "rounded-full px-2 font-normal",
                  active ? "bg-white/20" : "bg-slate-100 text-slate-700",
                ].join(" ")}
              >
                {count}
              </span>
            </button>
          );
        })}
      </div>

      {visibleLeads.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
          No hay solicitudes {filter === "ALL" ? "" : "con este estado "}todavía.
        </p>
      ) : (
        <ul className="flex flex-col gap-4">
          {visibleLeads.map((lead) => {
            const isPending = Boolean(pending[lead.id]);
            return (
              <li key={lead.id}>
                <article
                  aria-labelledby={`lead-${lead.id}-title`}
                  className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 id={`lead-${lead.id}-title`} className="text-xl font-semibold text-slate-900">
                        {lead.full_name}
                      </h2>
                      <p className="mt-1 text-slate-600">
                        {lead.room_name} · {lead.property_title}
                      </p>
                    </div>
                    <Badge tone={toneByStatus[lead.status]}>{LEAD_STATUS_LABELS[lead.status]}</Badge>
                  </div>

                  <dl className="mt-4 grid gap-3 sm:grid-cols-2">
                    <div>
                      <dt className="text-slate-600">Email</dt>
                      <dd>
                        <a href={replyMailto(lead)} className="font-medium text-brand-700 underline">
                          {lead.email}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-600">Teléfono</dt>
                      <dd>
                        <a href={telHref(lead.phone)} className="font-medium text-brand-700 underline">
                          {lead.phone}
                        </a>
                      </dd>
                    </div>
                    <div>
                      <dt className="text-slate-600">Fecha de entrada deseada</dt>
                      <dd className="font-medium text-slate-900">{formatDay(lead.desired_move_in_date)}</dd>
                    </div>
                    <div>
                      <dt className="text-slate-600">Recibida</dt>
                      <dd className="font-medium text-slate-900">{formatDateTime(lead.created_at)}</dd>
                    </div>
                  </dl>

                  {lead.message ? (
                    <p className="mt-4 whitespace-pre-line break-words rounded-xl bg-slate-50 p-3 text-slate-700">
                      {lead.message}
                    </p>
                  ) : null}

                  <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                    <div className="flex flex-wrap items-center gap-3">
                      <label htmlFor={`lead-${lead.id}-status`} className="font-medium text-slate-800">
                        Estado
                      </label>
                      <select
                        id={`lead-${lead.id}-status`}
                        value={lead.status}
                        disabled={isPending}
                        onChange={(event) => changeStatus(lead, event.target.value)}
                        className={`${inputClasses} w-auto min-w-48`}
                      >
                        {LEAD_STATUSES.map((status) => (
                          <option key={status} value={status}>
                            {LEAD_STATUS_LABELS[status]}
                          </option>
                        ))}
                      </select>
                    </div>
                    <a
                      href={replyMailto(lead)}
                      className={buttonClasses("secondary", "sm")}
                      data-testid={`lead-reply-${lead.id}`}
                    >
                      Responder por email
                    </a>
                  </div>
                </article>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
