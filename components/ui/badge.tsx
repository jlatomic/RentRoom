import type { ReactNode } from "react";

type Tone = "success" | "neutral" | "brand" | "warning";

const tones: Record<Tone, string> = {
  success: "bg-emerald-50 text-emerald-800 ring-emerald-600/30",
  neutral: "bg-slate-100 text-slate-700 ring-slate-500/20",
  brand: "bg-brand-50 text-brand-800 ring-brand-600/30",
  warning: "bg-amber-50 text-amber-900 ring-amber-600/30",
};

export function Badge({ tone = "neutral", className, children }: { tone?: Tone; className?: string; children: ReactNode }) {
  return (
    <span
      className={[
        "inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-base font-medium ring-1 ring-inset",
        tones[tone],
        className,
      ].join(" ")}
    >
      {children}
    </span>
  );
}
