"use client";

import { useRouter } from "next/navigation";
import { useId, useState, type FormEvent } from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { inputAria, inputClasses } from "@/components/ui/styles";
import { setSessionToken } from "@/lib/admin-api";
import { withBasePath } from "@/lib/site";
import { parseLoginInput, type FieldErrors } from "@/lib/validation";

type LoginResponse = { token?: string; error?: string; fields?: FieldErrors };

export function LoginForm() {
  const id = useId();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  function update(field: "email" | "password", value: string) {
    if (field === "email") setEmail(value);
    else setPassword(value);
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = parseLoginInput({ email, password });

    if (!result.ok) {
      setErrors(result.fields);
      return;
    }

    setSubmitting(true);
    setFormError("");

    try {
      const response = await fetch(withBasePath("/api/auth/login"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "same-origin",
        body: JSON.stringify(result.data),
      });
      const payload = (await response.json().catch(() => null)) as LoginResponse | null;

      if (!response.ok || !payload?.token) {
        setErrors(payload?.fields ?? {});
        setFormError(payload?.error ?? "No se ha podido iniciar sesión.");
        setSubmitting(false);
        return;
      }

      setSessionToken(payload.token);
      router.replace("/admin/dashboard");
    } catch {
      setFormError("No se ha podido conectar con el servidor. Inténtalo de nuevo.");
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-dvh items-center justify-center bg-slate-100 px-4 py-10">
      <section
        aria-labelledby={`${id}-title`}
        className="w-full max-w-md rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8"
      >
        <h1 id={`${id}-title`} className="text-2xl font-bold text-slate-900">
          Panel de administración
        </h1>
        <p className="mt-2 text-slate-600">Inicia sesión para gestionar habitaciones y solicitudes.</p>

        <form onSubmit={handleSubmit} noValidate className="mt-6 flex flex-col gap-4">
          <Field id={`${id}-email`} label="Email" error={errors.email}>
            <input
              id={`${id}-email`}
              name="email"
              type="email"
              required
              autoComplete="username"
              inputMode="email"
              value={email}
              onChange={(event) => update("email", event.target.value)}
              className={inputClasses}
              {...inputAria(`${id}-email`, errors.email)}
            />
          </Field>

          <Field id={`${id}-password`} label="Contraseña" error={errors.password}>
            <input
              id={`${id}-password`}
              name="password"
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(event) => update("password", event.target.value)}
              className={inputClasses}
              {...inputAria(`${id}-password`, errors.password)}
            />
          </Field>

          {formError ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">
              {formError}
            </p>
          ) : null}

          <Button type="submit" disabled={submitting} className="mt-2 w-full">
            {submitting ? "Entrando…" : "Entrar"}
          </Button>
        </form>
      </section>
    </main>
  );
}
