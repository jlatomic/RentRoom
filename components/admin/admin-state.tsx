"use client";

import { Button } from "@/components/ui/button";

export function LoadingBlock({ label }: { label: string }) {
  return (
    <div role="status" aria-live="polite" className="flex flex-col gap-4">
      <span className="sr-only">{label}</span>
      {[0, 1, 2, 3].map((item) => (
        <div
          key={item}
          aria-hidden
          className="h-28 animate-pulse rounded-2xl border border-slate-200 bg-white"
        />
      ))}
    </div>
  );
}

export function ErrorNotice({ message, onRetry }: { message: string; onRetry: () => void }) {
  return (
    <div role="alert" className="flex flex-col items-start gap-4 rounded-2xl border border-red-200 bg-red-50 p-5">
      <p className="font-semibold text-red-800">No se han podido cargar los datos.</p>
      <p className="text-red-700">{message}</p>
      <Button variant="secondary" onClick={onRetry}>
        Reintentar
      </Button>
    </div>
  );
}

export function Notice({ tone, text }: { tone: "success" | "error"; text: string }) {
  if (!text) return null;
  return (
    <p
      role={tone === "error" ? "alert" : "status"}
      className={
        tone === "success"
          ? "rounded-xl bg-emerald-50 p-3 font-medium text-emerald-800"
          : "rounded-xl bg-red-50 p-3 font-medium text-red-700"
      }
    >
      {text}
    </p>
  );
}
