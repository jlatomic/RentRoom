"use client";

import { useId, useRef, useState, useEffect, type FormEvent, type MouseEvent } from "react";

import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { inputAria, inputClasses } from "@/components/ui/styles";
import { formatDay, formatPrice } from "@/lib/format";
import { withBasePath } from "@/lib/site";
import { today, validateLeadForm, type FieldErrors, type LeadFormValues } from "@/lib/validation";

const EMPTY_VALUES: LeadFormValues = {
  full_name: "",
  email: "",
  phone: "",
  desired_move_in_date: "",
  message: "",
};

const FIELD_ORDER: (keyof LeadFormValues)[] = ["full_name", "email", "phone", "desired_move_in_date", "message"];

type SubmitState = "idle" | "submitting" | "success";

type RequestInfoDialogProps = {
  roomId: string;
  roomName: string;
  propertyTitle: string;
  price: number;
  availableFrom?: string | null;
};

export function RequestInfoDialog({
  roomId,
  roomName,
  propertyTitle,
  price,
  availableFrom = null,
}: RequestInfoDialogProps) {
  const id = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const confirmationRef = useRef<HTMLParagraphElement>(null);
  const [values, setValues] = useState<LeadFormValues>(EMPTY_VALUES);
  const [errors, setErrors] = useState<FieldErrors>({});
  const [submitState, setSubmitState] = useState<SubmitState>("idle");
  const [submitError, setSubmitError] = useState("");

  const fieldId = (field: keyof LeadFormValues) => `${id}-${field}`;

  useEffect(() => {
    if (submitState === "success") confirmationRef.current?.focus();
  }, [submitState]);

  function close() {
    dialogRef.current?.close();
  }

  function open() {
    dialogRef.current?.showModal();
  }

  function update(field: keyof LeadFormValues, value: string) {
    setValues((current) => ({ ...current, [field]: value }));
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  function handleClose() {
    setValues(EMPTY_VALUES);
    setErrors({});
    setSubmitError("");
    setSubmitState("idle");
  }

  function handleBackdropClick(event: MouseEvent<HTMLDialogElement>) {
    if (event.target === event.currentTarget) close();
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const result = validateLeadForm(values);

    if (!result.ok) {
      setErrors(result.fields);
      const firstInvalid = FIELD_ORDER.find((field) => result.fields[field]);
      if (firstInvalid) document.getElementById(fieldId(firstInvalid))?.focus();
      return;
    }

    setSubmitState("submitting");
    setSubmitError("");

    try {
      const response = await fetch(withBasePath("/api/leads"), {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...result.data, room_id: roomId }),
      });
      const payload = (await response.json().catch(() => null)) as {
        error?: string;
        fields?: FieldErrors;
      } | null;

      if (!response.ok) {
        setErrors(payload?.fields ?? {});
        setSubmitError(payload?.error ?? "No se ha podido enviar la solicitud. Inténtalo de nuevo.");
        setSubmitState("idle");
        return;
      }

      setErrors({});
      setValues(EMPTY_VALUES);
      setSubmitState("success");
    } catch {
      setSubmitError("No se ha podido enviar la solicitud. Comprueba tu conexión e inténtalo de nuevo.");
      setSubmitState("idle");
    }
  }

  return (
    <>
      <Button onClick={open} aria-haspopup="dialog" className="w-full sm:w-auto">
        Solicitar información
      </Button>
      <dialog
        ref={dialogRef}
        onClose={handleClose}
        onClick={handleBackdropClick}
        aria-labelledby={`${id}-title`}
        className="m-auto max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg overflow-y-auto rounded-2xl border-0 p-0 text-slate-900 shadow-2xl"
      >
        <div className="flex items-start justify-between gap-4 border-b border-slate-200 px-5 py-4 sm:px-6">
          <div>
            <h2 id={`${id}-title`} className="text-xl font-bold">
              Solicitar información
            </h2>
            <p className="mt-1 text-slate-600">
              {roomName} · {propertyTitle}
            </p>
          </div>
          <button
            type="button"
            onClick={close}
            aria-label="Cerrar"
            className="flex size-11 shrink-0 items-center justify-center rounded-xl text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <svg
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth={2}
              strokeLinecap="round"
              aria-hidden
              className="size-6"
            >
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        {submitState === "success" ? (
          <div className="px-5 py-8 sm:px-6">
            <p
              ref={confirmationRef}
              tabIndex={-1}
              role="status"
              className="rounded-xl bg-brand-50 p-5 text-lg font-medium text-brand-900"
            >
              Hemos recibido tu solicitud. Nos pondremos en contacto contigo pronto.
            </p>
            <Button variant="secondary" className="mt-6 w-full" onClick={close}>
              Cerrar
            </Button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 px-5 py-5 sm:px-6">
            <p className="rounded-xl bg-slate-50 p-3 text-slate-700">
              Renta mensual: <strong className="text-slate-900">{formatPrice(price)}</strong>. Cuéntanos cuándo te
              gustaría entrar y te responderemos por email o teléfono.
              {availableFrom ? (
                <>
                  {" "}
                  Disponible desde el <strong className="text-slate-900">{formatDay(availableFrom)}</strong>.
                </>
              ) : null}
            </p>

            <Field id={fieldId("full_name")} label="Nombre" error={errors.full_name}>
              <input
                id={fieldId("full_name")}
                name="full_name"
                type="text"
                required
                autoComplete="name"
                value={values.full_name}
                onChange={(event) => update("full_name", event.target.value)}
                className={inputClasses}
                {...inputAria(fieldId("full_name"), errors.full_name)}
              />
            </Field>

            <Field id={fieldId("email")} label="Email" error={errors.email}>
              <input
                id={fieldId("email")}
                name="email"
                type="email"
                required
                autoComplete="email"
                inputMode="email"
                value={values.email}
                onChange={(event) => update("email", event.target.value)}
                className={inputClasses}
                {...inputAria(fieldId("email"), errors.email)}
              />
            </Field>

            <Field id={fieldId("phone")} label="Teléfono" error={errors.phone}>
              <input
                id={fieldId("phone")}
                name="phone"
                type="tel"
                required
                autoComplete="tel"
                inputMode="tel"
                value={values.phone}
                onChange={(event) => update("phone", event.target.value)}
                className={inputClasses}
                {...inputAria(fieldId("phone"), errors.phone)}
              />
            </Field>

            <Field id={fieldId("desired_move_in_date")} label="Fecha de entrada" error={errors.desired_move_in_date}>
              <input
                id={fieldId("desired_move_in_date")}
                name="desired_move_in_date"
                type="date"
                required
                min={today()}
                value={values.desired_move_in_date}
                onChange={(event) => update("desired_move_in_date", event.target.value)}
                className={inputClasses}
                {...inputAria(fieldId("desired_move_in_date"), errors.desired_move_in_date)}
              />
            </Field>

            <Field id={fieldId("message")} label="Mensaje" optional error={errors.message}>
              <textarea
                id={fieldId("message")}
                name="message"
                rows={4}
                maxLength={2000}
                value={values.message}
                onChange={(event) => update("message", event.target.value)}
                className={`${inputClasses} min-h-28 resize-y py-3`}
                {...inputAria(fieldId("message"), errors.message)}
              />
            </Field>

            {submitError ? (
              <p role="alert" className="rounded-xl bg-red-50 p-3 text-red-700">
                {submitError}
              </p>
            ) : null}

            <div className="mt-2 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <Button variant="secondary" onClick={close}>
                Cancelar
              </Button>
              <Button type="submit" disabled={submitState === "submitting"}>
                {submitState === "submitting" ? "Enviando…" : "Enviar solicitud"}
              </Button>
            </div>
          </form>
        )}
      </dialog>
    </>
  );
}
