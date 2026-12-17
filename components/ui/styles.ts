type Variant = "primary" | "secondary" | "ghost";
type Size = "md" | "sm";

const buttonBase =
  "inline-flex items-center justify-center gap-2 rounded-xl font-semibold transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-60";

const buttonVariants: Record<Variant, string> = {
  primary: "bg-brand-700 text-white hover:bg-brand-600 active:bg-brand-800",
  secondary: "border border-slate-300 bg-white text-slate-900 hover:border-slate-500 hover:bg-slate-50",
  ghost: "text-slate-700 hover:bg-slate-100 hover:text-slate-900",
};

const buttonSizes: Record<Size, string> = {
  md: "min-h-12 px-5 text-base",
  sm: "min-h-11 px-3 text-base",
};

export function buttonClasses(variant: Variant = "primary", size: Size = "md", className?: string): string {
  return [buttonBase, buttonVariants[variant], buttonSizes[size], className].filter(Boolean).join(" ");
}

export const inputClasses =
  "min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 text-base text-slate-900 placeholder:text-slate-400 focus-visible:border-brand-600 aria-[invalid=true]:border-red-600";

export function inputAria(id: string, error?: string, hint?: string) {
  const describedBy = [error ? `${id}-error` : "", hint ? `${id}-hint` : ""].filter(Boolean).join(" ");
  return {
    "aria-invalid": error ? true : undefined,
    "aria-describedby": describedBy || undefined,
  };
}
