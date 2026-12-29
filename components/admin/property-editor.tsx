"use client";

import { useId, useState, type FormEvent } from "react";

import { Notice } from "@/components/admin/admin-state";
import { PhotoManager } from "@/components/admin/photo-manager";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { inputAria, inputClasses } from "@/components/ui/styles";
import { ApiError, apiFetch, errorMessage } from "@/lib/admin-api";
import type { AdminPropertyRooms } from "@/lib/types";

type NoticeState = { tone: "success" | "error"; text: string } | null;

type PropertyEditorProps = {
  property: AdminPropertyRooms | null;
  onSaved: (title: string, created: boolean) => void;
  onDeleted: (title: string) => void;
  onCancel: () => void;
  onPhotosChange: (photos: string[]) => void;
};

function splitList(value: string): string[] {
  return value
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
}

export function PropertyEditor({ property, onSaved, onDeleted, onCancel, onPhotosChange }: PropertyEditorProps) {
  const id = useId();
  const fieldId = (field: string) => `${id}-${field}`;
  const editing = property !== null;
  const [title, setTitle] = useState(property?.title ?? "");
  const [address, setAddress] = useState(property?.address ?? "");
  const [city, setCity] = useState(property?.city ?? "");
  const [postalCode, setPostalCode] = useState(property?.postal_code ?? "");
  const [description, setDescription] = useState(property?.description ?? "");
  const [amenities, setAmenities] = useState(property?.common_amenities.join("\n") ?? "");
  const [houseRules, setHouseRules] = useState(property?.house_rules ?? "");
  const [isActive, setIsActive] = useState(property?.is_active ?? true);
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
        title,
        address,
        city,
        postal_code: postalCode,
        description,
        common_amenities: splitList(amenities),
        house_rules: houseRules,
        is_active: isActive,
      };
      if (property) {
        await apiFetch<{ id: string }>(`/api/admin/properties/${property.id}`, {
          method: "PATCH",
          body: payload,
        });
        onSaved(title.trim(), false);
      } else {
        await apiFetch<{ id: string }>("/api/admin/properties", {
          method: "POST",
          body: payload,
        });
        onSaved(title.trim(), true);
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
    if (!property || saving) return;
    const confirmed = window.confirm(
      `¿Eliminar el piso «${property.title}»? Se eliminarán también sus habitaciones y sus fotos. Esta acción no se puede deshacer.`,
    );
    if (!confirmed) return;
    setSaving(true);
    setNotice(null);
    setErrors({});
    try {
      await apiFetch<{ id: string }>(`/api/admin/properties/${property.id}`, { method: "DELETE" });
      onDeleted(property.title);
    } catch (error) {
      if (error instanceof ApiError) setErrors(error.fields);
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section aria-labelledby={`${id}-title`} className="rounded-2xl border border-brand-200 bg-white p-5 shadow-sm">
      <h2 id={`${id}-title`} className="text-2xl font-semibold text-slate-900">
        {editing ? "Editar piso" : "Nuevo piso"}
      </h2>
      <p className="mt-1 text-slate-600">
        {editing
          ? "Actualiza los datos que se muestran en la ficha pública del piso."
          : "Crea un piso. Después podrás añadirle habitaciones y fotos."}
      </p>

      <form onSubmit={handleSubmit} noValidate className="mt-5 flex flex-col gap-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <Field id={fieldId("title")} label="Nombre del piso" error={errors.title}>
            <input
              id={fieldId("title")}
              type="text"
              data-testid="property-title"
              required
              value={title}
              onChange={(event) => {
                setTitle(event.target.value);
                clearError("title");
              }}
              className={inputClasses}
              {...inputAria(fieldId("title"), errors.title)}
            />
          </Field>
          <Field id={fieldId("city")} label="Ciudad" optional error={errors.city}>
            <input
              id={fieldId("city")}
              type="text"
              data-testid="property-city"
              value={city}
              onChange={(event) => {
                setCity(event.target.value);
                clearError("city");
              }}
              className={inputClasses}
              {...inputAria(fieldId("city"), errors.city)}
            />
          </Field>
          <Field id={fieldId("address")} label="Dirección" optional error={errors.address}>
            <input
              id={fieldId("address")}
              type="text"
              data-testid="property-address"
              value={address}
              onChange={(event) => {
                setAddress(event.target.value);
                clearError("address");
              }}
              className={inputClasses}
              {...inputAria(fieldId("address"), errors.address)}
            />
          </Field>
          <Field id={fieldId("postal_code")} label="Código postal" optional error={errors.postal_code}>
            <input
              id={fieldId("postal_code")}
              type="text"
              data-testid="property-postal-code"
              value={postalCode}
              onChange={(event) => {
                setPostalCode(event.target.value);
                clearError("postal_code");
              }}
              className={inputClasses}
              {...inputAria(fieldId("postal_code"), errors.postal_code)}
            />
          </Field>
        </div>

        <Field id={fieldId("description")} label="Descripción del piso" error={errors.description}>
          <textarea
            id={fieldId("description")}
            data-testid="property-description"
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
          id={fieldId("common_amenities")}
          label="Servicios comunes"
          hint="Uno por línea. Se mostrarán como etiquetas en la ficha pública."
          error={errors.common_amenities}
        >
          <textarea
            id={fieldId("common_amenities")}
            data-testid="property-amenities"
            rows={4}
            value={amenities}
            onChange={(event) => {
              setAmenities(event.target.value);
              clearError("common_amenities");
            }}
            className={`${inputClasses} min-h-28 resize-y py-3`}
            {...inputAria(fieldId("common_amenities"), errors.common_amenities, "Uno por línea. Se mostrarán como etiquetas en la ficha pública.")}
          />
        </Field>

        <Field
          id={fieldId("house_rules")}
          label="Normas de la casa"
          hint="Una norma por línea."
          error={errors.house_rules}
        >
          <textarea
            id={fieldId("house_rules")}
            data-testid="property-rules"
            rows={4}
            value={houseRules}
            onChange={(event) => {
              setHouseRules(event.target.value);
              clearError("house_rules");
            }}
            className={`${inputClasses} min-h-28 resize-y py-3`}
            {...inputAria(fieldId("house_rules"), errors.house_rules, "Una norma por línea.")}
          />
        </Field>

        <div className="rounded-xl border border-slate-200 bg-slate-50 p-4">
          <label htmlFor={fieldId("is_active")} className="flex items-start gap-3">
            <input
              id={fieldId("is_active")}
              type="checkbox"
              data-testid="property-active"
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
                Si está desmarcado, el piso y todas sus habitaciones dejarán de mostrarse a los visitantes. No se
                borra ningún dato.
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

        {property ? (
          <div className="flex flex-col gap-3 rounded-xl border border-red-200 bg-red-50 p-4 sm:flex-row sm:items-center sm:justify-between">
            <p className="text-red-800">Eliminar el piso borrará también sus habitaciones y fotos.</p>
            <Button variant="secondary" onClick={handleDelete} disabled={saving} data-testid="property-delete">
              Eliminar piso
            </Button>
          </div>
        ) : null}

        <div className="flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
          <Button variant="secondary" onClick={onCancel} disabled={saving} data-testid="property-cancel">
            Cancelar
          </Button>
          <Button type="submit" disabled={saving} data-testid="property-save">
            {saving ? "Guardando…" : editing ? "Guardar piso" : "Crear piso"}
          </Button>
        </div>
      </form>

      {property ? (
        <div className="mt-6">
          <PhotoManager
            title="Fotos del piso"
            initialPhotos={property.photos}
            uploadPath={`/api/admin/properties/${property.id}/photos`}
            onPhotosChange={onPhotosChange}
          />
        </div>
      ) : null}
    </section>
  );
}
