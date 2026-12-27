import { revalidatePath } from "next/cache";

import { errorResponse } from "@/lib/api";
import { prisma } from "@/lib/prisma";
import {
  deleteManagedUpload,
  ImageUploadError,
  isManagedUpload,
  MAX_OWNER_PHOTOS,
  saveUploadedImages,
} from "@/lib/uploads";

export type PhotoOwnerKind = "property" | "room";

type OwnerPhotos = {
  photos: string[];
} | null;

async function findOwnerPhotos(kind: PhotoOwnerKind, id: string): Promise<OwnerPhotos> {
  return kind === "property"
    ? prisma.property.findUnique({ where: { id }, select: { photos: true } })
    : prisma.room.findUnique({ where: { id }, select: { photos: true } });
}

async function updateOwnerPhotos(kind: PhotoOwnerKind, id: string, photos: string[]): Promise<string[] | null> {
  if (kind === "property") {
    const updated = await prisma.property.updateMany({ where: { id }, data: { photos } });
    return updated.count === 0 ? null : photos;
  }
  const updated = await prisma.room.updateMany({ where: { id }, data: { photos } });
  return updated.count === 0 ? null : photos;
}

function parsePhotoList(raw: unknown): string[] | null {
  if (typeof raw !== "object" || raw === null) return null;
  const photos = (raw as Record<string, unknown>).photos;
  if (!Array.isArray(photos) || !photos.every((photo) => typeof photo === "string")) return null;
  if (photos.length > MAX_OWNER_PHOTOS) return null;
  if (new Set(photos).size !== photos.length) return null;
  if (photos.some((photo) => !photo.startsWith("/") || photo.includes("..") || photo.length > 300)) return null;
  return photos;
}

export async function addPhotosToOwner(kind: PhotoOwnerKind, id: string, request: Request): Promise<Response> {
  const formData = await request.formData().catch(() => null);
  if (!formData) {
    return errorResponse(400, "No se han recibido las fotos.");
  }

  const files = formData
    .getAll("files")
    .filter((entry): entry is File => typeof entry !== "string" && entry.size > 0);

  const current = await findOwnerPhotos(kind, id);
  if (!current) {
    return errorResponse(404, kind === "property" ? "Piso no encontrado." : "Habitación no encontrada.");
  }
  if (current.photos.length + files.length > MAX_OWNER_PHOTOS) {
    return errorResponse(400, `Cada ficha puede tener como máximo ${MAX_OWNER_PHOTOS} fotos.`);
  }

  let newPaths: string[];
  try {
    newPaths = await saveUploadedImages(files);
  } catch (error) {
    if (error instanceof ImageUploadError) {
      return errorResponse(error.status, error.message);
    }
    throw error;
  }

  const updated = await updateOwnerPhotos(kind, id, [...current.photos, ...newPaths]);
  if (!updated) {
    await Promise.all(newPaths.filter(isManagedUpload).map((photoPath) => deleteManagedUpload(photoPath)));
    return errorResponse(404, kind === "property" ? "Piso no encontrado." : "Habitación no encontrada.");
  }

  revalidatePath("/");
  return Response.json({ photos: updated });
}

export async function replaceOwnerPhotos(kind: PhotoOwnerKind, id: string, request: Request): Promise<Response> {
  const raw = await request.json().catch(() => null);
  const photos = parsePhotoList(raw);
  if (!photos) {
    return errorResponse(400, "La lista de fotos no es válida.");
  }

  const current = await findOwnerPhotos(kind, id);
  if (!current) {
    return errorResponse(404, kind === "property" ? "Piso no encontrado." : "Habitación no encontrada.");
  }

  const currentSet = new Set(current.photos);
  if (photos.some((photo) => !currentSet.has(photo))) {
    return errorResponse(400, "Alguna de las fotos no pertenece a esta ficha.");
  }

  const updated = await updateOwnerPhotos(kind, id, photos);
  if (!updated) {
    return errorResponse(404, kind === "property" ? "Piso no encontrado." : "Habitación no encontrada.");
  }

  const removed = current.photos.filter((photo) => !photos.includes(photo));
  await Promise.all(removed.filter(isManagedUpload).map((photoPath) => deleteManagedUpload(photoPath)));

  revalidatePath("/");
  return Response.json({ photos: updated });
}
