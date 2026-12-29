"use client";

import { useId, useState, type FormEvent } from "react";

import { Notice } from "@/components/admin/admin-state";
import { PhotoManager } from "@/components/admin/photo-manager";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { inputAria, inputClasses } from "@/components/ui/styles";
import { ApiError, apiFetch, errorMessage } from "@/lib/admin-api";
import type { AdminRoom } from "@/lib/types";

type NoticeState = { tone: "success" | "error"; text: string } | null;

type RoomEditorProps = {
  room: AdminRoom | null;
  propertyId: string;
  propertyTitle: string;
  onSaved: (name: string, created: boolean) => void;
  onDeleted: (name: string) => void;
  onCancel: () => void;
  onPhotosChange: (photos: string[]) => void;
};

function splitList(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function RoomEditor({
  room,
  propertyId,
  propertyTitle,
  onSaved,
  onDeleted,
  onCancel,
  onPhotosChange,
}: RoomEditorProps) {
  const id = useId();
  const fieldId = (field: string) => `${id}-${field}`;
  const editing = room !== null;
  const [name, setName] = useState(room?.name ?? "");
  const [description, setDescription] = useState(room?.description ?? "");
  const [monthlyPrice, setMonthlyPrice] = useState(room ? String(room.monthly_price) : "");
  const [sizeSqm, setSizeSqm] = useState(room ? String(room.size_sqm) : "");
  const [features, setFeatures] = useState(room?.features.join("\n") ?? "");
  const [availableFrom, setAvailableFrom] = useState(room?.available_from ?? "");
  const [isAvailable, setIsAvailable] = useState(room?.is_available ?? true);
  const [isActive, setIsActive] = useState(room?.is_active ?? true);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [notice, setNotice] = useState<NoticeState>(null);
  const [saving, setSaving] = useState(false);

  function clearError(field: string) {
    setErrors((current) => {
      if (!current[field]) return current;
      const next = { ...current };
      delete next[field];
      return next;
    });
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setNotice(null);
    setErrors({});

    try {
      const payload = {
        name,
        description,
        monthly_price: monthlyPrice,
        size_sqm: sizeSqm,
        features: splitList(features),
        is_available: isAvailable,
        is_active: isActive,
        available_from: availableFrom || null,
      };
      if (room) {
        await apiFetch<{ id: string }>(`/api/admin/rooms/${room.id}`, {
          method: "PATCH",
          body: payload,
        });
        onSaved(name.trim(), false);
      } else {
        await apiFetch<{ id: string }>("/api/admin/rooms", {
          method: "POST",
          body: { ...payload, property_id: propertyId },
        });
        onSaved(name.trim(), true);
      }
    } catch (error) {
      if (error instanceof ApiError) {
        setErrors(error.fields);
        const firstInvalid = Object.keys(error.fields)[0];
        if (firstInvalid) document.getElementById(fieldId(firstInvalid))?.focus();
      }
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!room || saving) return;
    const confirmed = window.confirm(
      `¿Eliminar la habitación «${room.name}»? Se eliminarán también sus fotos. Esta acción no se puede deshacer.`,
    );
    if (!confirmed) return;
    setSaving(true);
    setNotice(null);
    setErrors({});
    try {
      await apiFetch<{ id: string }>(`/api/admin/rooms/${room.id}`, { method: "DELETE" });
      onDeleted(room.name);
    } catch (error) {
      if (error instanceof ApiError) setErrors(error.fields);
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-title`}
      className="mt-4 rounded-2xl border border-brand-200 bg-white p-5 shadow-sm"
    >
      <h3 id={`${id}-title`} className="text-2xl font-semibold text-slate-900">
        {editing ? "Editar habitación" : "Nueva habitación"}
      </h3>
      <p className="mt-1 text-slate-600">{propertyTitle}</p>

      <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={fieldId("name")} label="Nombre de la habitación" error={errors.name}>
            <input
              id={fieldId("name")}
              type="text"
              data-testid="room-name"
              required
              value={name}
              onChange={(event) => {
                setName(event.target.value);
                clearError("name");
              }}
              className={inputClasses}
              {...inputAria(fieldId("name"), errors.name)}
            />
          </Field>
          <Field id={fieldId("monthly_price")} label="Precio mensual (€)" error={errors.monthly_price}>
            <input
              id={fieldId("monthly_price")}
              type="text"
              data-testid="room-price"
              inputMode="decimal"
              required
              value={monthlyPrice}
              onChange={(event) => {
                setMonthlyPrice(event.target.value);
                clearError("monthly_price");
              }}
              className={inputClasses}
              {...inputAria(fieldId("monthly_price"), errors.monthly_price)}
            />
          </Field>
          <Field id={fieldId("size_sqm")} label="Superficie (m²)" error={errors.size_sqm}>
            <input
              id={fieldId("size_sqm")}
              type="number"
              data-testid="room-size"
              inputMode="numeric"
              min={1}
              step={1}
              required
              value={sizeSqm}
              onChange={(event) => {
                setSizeSqm(event.target.value);
                clearError("size_sqm");
              }}
              className={inputClasses}
              {...inputAria(fieldId("size_sqm"), errors.size_sqm)}
            />
          </Field>
          <Field
            id={fieldId("available_from")}
            label="Disponible desde"
            optional
            hint="La web mostrará esta fecha. Si es futura y la habitación admite solicitudes, los visitantes podrán apuntarse desde ahora."
            error={errors.available_from}
          >
            <input
              id={fieldId("available_from")}
              type="date"
              data-testid="room-available-from"
              value={availableFrom}
              onChange={(event) => {
                setAvailableFrom(event.target.value);
                clearError("available_from");
              }}
              className={inputClasses}
              {...inputAria(
                fieldId("available_from"),
                errors.available_from,
                "La web mostrará esta fecha. Si es futura y la habitación admite solicitudes, los visitantes podrán apuntarse desde ahora.",
              )}
            />
          </Field>
        </div>

        <Field id={fieldId("description")} label="Descripción de la habitación" error={errors.description}>
          <textarea
            id={fieldId("description")}
            data-testid="room-description"
            rows={4}
            value={description}
            onChange={(event) => {
              setDescription(event.target.value);
              clearError("description");
            }}
            className={`${inputClasses} min-h-28 resize-y py-3`}
            {...inputAria(fieldId("description"), errors.description)}
          />
        </Field>

        <Field
          id={fieldId("features")}
          label="Características"
          hint="Una por línea. Se mostrarán como etiquetas en la ficha pública."
          error={errors.features}
        >
          <textarea
            id={fieldId("features")}
            data-testid="room-features"
            rows={4}
            value={features}
            onChange={(event) => {
              setFeatures(event.target.value);
              clearError("features");
            }}
            className={`${inputClasses} min-h-28 resize-y py-3`}
            {...inputAria(fieldId("features"), errors.features, "Una por línea. Se mostrarán como etiquetas en la ficha pública.")}
          />
        </Field>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label htmlFor={fieldId("is_available")} className="flex items-start gap-3">
            <input
              id={fieldId("is_available")}
              type="checkbox"
              data-testid="room-available"
              checked={isAvailable}
              onChange={(event) => {
                setIsAvailable(event.target.checked);
                clearError("is_available");
              }}
              className="mt-0.5 size-5 shrink-0 accent-brand-700"
              aria-invalid={errors.is_available ? true : undefined}
              aria-describedby={`${fieldId("is_available")}-hint${errors.is_available ? ` ${fieldId("is_available")}-error` : ""}`}
            />
            <span>
              <span className="block font-semibold text-slate-900">Disponible para solicitudes</span>
              <span id={`${fieldId("is_available")}-hint`} className="text-slate-600">
                Si está marcada, los visitantes verán el botón para enviar una solicitud, aunque la fecha de
                disponibilidad sea futura. Si está desmarcada, la habitación aparecerá como no disponible.
              </span>
            </span>
          </label>
          {errors.is_available ? (
            <p id={`${fieldId("is_available")}-error`} className="mt-2 text-red-700">
              {errors.is_available}
            </p>
          ) : null}
        </div>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label htmlFor={fieldId("is_active")} className="flex items-start gap-3">
            <input
              id={fieldId("is_active")}
              type="checkbox"
              data-testid="room-active"
              checked={isActive}
              onChange={(event) => {
                setIsActive(event.target.checked);
                clearError("is_active");
              }}
              className="mt-0.5 size-5 shrink-0 accent-brand-700"
              aria-invalid={errors.is_active ? true : undefined}
              aria-describedby={`${fieldId("is_active")}-hint${errors.is_active ? ` ${fieldId("is_active")}-error` : ""}`}
            />
            <span>
              <span className="block font-semibold text-slate-900">Visible en la web</span>
              <span id={`${fieldId("is_active")}-hint`} className="text-slate-600">
                Si está desmarcada, la habitación dejará de mostrarse a los visitantes en la web pública. No se borra
                ningún dato.
              </span>
            </span>
          </label>
          {errors.is_active ? (
            <p id={`${fieldId("is_active")}-error`} className="mt-2 text-red-700">
              {errors.is_active}
            </p>
          ) : null}
        </div>

        <Notice tone={notice?.tone ?? "error"} text={notice?.text ?? ""} />

        {room ? (
          <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-red-800">Eliminar la habitación borrará también sus fotos.</p>
            <Button variant="secondary" onClick={handleDelete} disabled={saving} data-testid="room-delete">
              Eliminar habitación
            </Button>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={saving} data-testid="room-cancel">
            Cancelar
          </Button>
          <Button type="submit" disabled={saving} data-testid="room-save">
            {saving ? "Guardando…" : editing ? "Guardar habitación" : "Crear habitación"}
          </Button>
        </div>
      </form>

      {room ? (
        <div className="mt-6">
          <PhotoManager
            title="Fotos de la habitación"
            initialPhotos={room.photos}
            uploadPath={`/api/admin/rooms/${room.id}/photos`}
            onPhotosChange={onPhotosChange}
          />
        </div>
      ) : null}
    </section>
  );
}
