"use client";

import Image from "next/image";
import { useId, useRef, useState, type ChangeEvent, type FormEvent } from "react";

import { Notice } from "@/components/admin/admin-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { apiFetch, apiUpload, errorMessage } from "@/lib/admin-api";
import { withBasePath } from "@/lib/site";

type NoticeState = { tone: "success" | "error"; text: string } | null;

type PhotoManagerProps = {
  title: string;
  initialPhotos: string[];
  uploadPath: string;
  onPhotosChange?: (photos: string[]) => void;
};

export function PhotoManager({ title, initialPhotos, uploadPath, onPhotosChange }: PhotoManagerProps) {
  const [photos, setPhotos] = useState(initialPhotos);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState<NoticeState>(null);
  const uploadInputId = useId();
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const replaceInputRef = useRef<HTMLInputElement>(null);
  const replaceTargetRef = useRef<string | null>(null);

  function applyPhotos(nextPhotos: string[]) {
    setPhotos(nextPhotos);
    onPhotosChange?.(nextPhotos);
  }

  async function saveOrder(nextPhotos: string[], successText: string) {
    if (busy) return;
    setBusy(true);
    setNotice(null);
    try {
      const result = await apiFetch<{ photos: string[] }>(uploadPath, {
        method: "PATCH",
        body: { photos: nextPhotos },
      });
      applyPhotos(result.photos);
      setNotice({ tone: "success", text: successText });
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const files = uploadInputRef.current?.files ? Array.from(uploadInputRef.current.files) : [];
    if (files.length === 0) {
      setNotice({ tone: "error", text: "Selecciona al menos una foto." });
      return;
    }

    setBusy(true);
    setNotice(null);
    try {
      const result = await apiUpload<{ photos: string[] }>(uploadPath, files);
      applyPhotos(result.photos);
      setNotice({
        tone: "success",
        text: files.length === 1 ? "Foto añadida." : `${files.length} fotos añadidas.`,
      });
      if (uploadInputRef.current) uploadInputRef.current.value = "";
    } catch (error) {
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  function requestReplace(photo: string) {
    if (busy) return;
    replaceTargetRef.current = photo;
    replaceInputRef.current?.click();
  }

  async function handleReplace(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    const target = replaceTargetRef.current;
    event.target.value = "";
    replaceTargetRef.current = null;
    if (!file || !target || busy) return;

    setBusy(true);
    setNotice(null);
    let uploadedPhotos: string[] | null = null;
    try {
      const uploaded = await apiUpload<{ photos: string[] }>(uploadPath, [file]);
      uploadedPhotos = uploaded.photos;
      const previous = new Set(photos);
      const newPhoto = uploaded.photos.find((photo) => !previous.has(photo));
      if (!newPhoto) throw new Error("No se ha podido identificar la foto subida.");

      const nextPhotos = uploaded.photos
        .filter((photo) => photo !== newPhoto)
        .map((photo) => (photo === target ? newPhoto : photo));
      const result = await apiFetch<{ photos: string[] }>(uploadPath, {
        method: "PATCH",
        body: { photos: nextPhotos },
      });
      applyPhotos(result.photos);
      setNotice({ tone: "success", text: "Foto sustituida." });
    } catch (error) {
      if (uploadedPhotos) applyPhotos(uploadedPhotos);
      setNotice({ tone: "error", text: errorMessage(error) });
    } finally {
      setBusy(false);
    }
  }

  function setCover(index: number) {
    if (index === 0) return;
    const photo = photos[index];
    const nextPhotos = [photo, ...photos.filter((_, photoIndex) => photoIndex !== index)];
    void saveOrder(nextPhotos, "Foto de portada actualizada.");
  }

  function movePhoto(index: number, offset: number) {
    const target = index + offset;
    if (target < 0 || target >= photos.length) return;
    const nextPhotos = [...photos];
    [nextPhotos[index], nextPhotos[target]] = [nextPhotos[target], nextPhotos[index]];
    void saveOrder(nextPhotos, offset < 0 ? "Foto movida hacia delante." : "Foto movida hacia atrás.");
  }

  function deletePhoto(index: number) {
    if (busy) return;
    if (!window.confirm("¿Seguro que quieres eliminar esta foto de la ficha?")) return;
    const nextPhotos = photos.filter((_, photoIndex) => photoIndex !== index);
    void saveOrder(nextPhotos, "Foto eliminada.");
  }

  return (
    <section aria-labelledby={`${uploadInputId}-title`} className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
      <h3 id={`${uploadInputId}-title`} className="text-xl font-semibold text-slate-900">
        {title}
      </h3>
      <p className="mt-1 text-slate-600">
        La primera foto es la foto de portada o perfil. Puedes reordenarlas, elegir otra portada, sustituirlas o
        eliminarlas. Los cambios de fotos se guardan al momento.
      </p>

      <div className="mt-4">
        <Notice tone={notice?.tone ?? "success"} text={notice?.text ?? ""} />
      </div>

      <form onSubmit={handleUpload} className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label htmlFor={uploadInputId} className="sr-only">
          Añadir fotos
        </label>
        <input
          id={uploadInputId}
          ref={uploadInputRef}
          type="file"
          data-testid="photo-upload-input"
          accept="image/jpeg,image/png,image/webp"
          multiple
          disabled={busy}
          className="block w-full text-sm text-slate-700 file:mr-3 file:rounded-lg file:border-0 file:bg-brand-700 file:px-4 file:py-2 file:font-semibold file:text-white hover:file:bg-brand-600 disabled:opacity-60"
        />
        <Button type="submit" size="sm" disabled={busy} data-testid="photo-upload-submit">
          {busy ? "Guardando…" : "Subir fotos"}
        </Button>
        <input
          ref={replaceInputRef}
          type="file"
          data-testid="photo-replace-input"
          accept="image/jpeg,image/png,image/webp"
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={handleReplace}
        />
      </form>
      <p className="mt-2 text-sm text-slate-600">JPG, PNG o WebP. Máximo 10 MB por foto y 10 fotos por subida.</p>

      {photos.length === 0 ? (
        <p className="mt-4 rounded-xl border border-dashed border-slate-300 p-5 text-center text-slate-600">
          Esta ficha todavía no tiene fotos.
        </p>
      ) : (
        <ul className="mt-4 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {photos.map((photo, index) => (
            <li key={photo} className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="relative aspect-[4/3] bg-slate-100">
                <Image
                  src={withBasePath(photo)}
                  alt={`${title}: foto ${index + 1}`}
                  fill
                  sizes="(min-width: 1024px) 240px, (min-width: 640px) 320px, 90vw"
                  className="object-cover"
                />
                {index === 0 ? (
                  <Badge tone="brand" className="absolute left-2 top-2 shadow-sm">
                    Portada
                  </Badge>
                ) : null}
              </div>
              <div className="flex flex-wrap items-center gap-2 p-2">
                {index === 0 ? (
                  <span className="px-1 text-sm font-medium text-slate-600">Foto de perfil</span>
                ) : (
                  <Button
                    variant="secondary"
                    size="sm"
                    className="min-h-9 px-3 text-sm"
                    disabled={busy}
                    onClick={() => setCover(index)}
                    data-testid={`photo-cover-${index}`}
                  >
                    Usar como portada
                  </Button>
                )}
                <button
                  type="button"
                  aria-label={`Mover foto ${index + 1} hacia delante`}
                  disabled={busy || index === 0}
                  onClick={() => movePhoto(index, -1)}
                  data-testid={`photo-move-prev-${index}`}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-300 px-2 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  ←
                </button>
                <button
                  type="button"
                  aria-label={`Mover foto ${index + 1} hacia atrás`}
                  disabled={busy || index === photos.length - 1}
                  onClick={() => movePhoto(index, 1)}
                  data-testid={`photo-move-next-${index}`}
                  className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg border border-slate-300 px-2 text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  →
                </button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-9 px-3 text-sm"
                  disabled={busy}
                  onClick={() => requestReplace(photo)}
                  data-testid={`photo-replace-${index}`}
                >
                  Sustituir
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className="min-h-9 px-3 text-sm text-red-700 hover:bg-red-50 hover:text-red-800"
                  disabled={busy}
                  onClick={() => deletePhoto(index)}
                  data-testid={`photo-delete-${index}`}
                >
                  Eliminar
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
