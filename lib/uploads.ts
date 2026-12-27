import { randomUUID } from "node:crypto";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;
export const MAX_IMAGES_PER_UPLOAD = 10;
export const MAX_OWNER_PHOTOS = 100;

const MANAGED_UPLOAD_PATTERN = /^\/uploads\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/;
const FILE_NAME_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.(jpg|png|webp)$/;

type ImageType = {
  ext: "jpg" | "png" | "webp";
  mime: string;
};

export class ImageUploadError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "ImageUploadError";
    this.status = status;
  }
}

function uploadRoot(): string {
  return path.join(process.cwd(), "storage", "uploads");
}

async function ensureUploadDir(): Promise<void> {
  await mkdir(uploadRoot(), { recursive: true, mode: 0o750 });
}

function detectImageType(bytes: Uint8Array): ImageType | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { ext: "jpg", mime: "image/jpeg" };
  }

  const pngSignature = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (bytes.length >= pngSignature.length && pngSignature.every((byte, index) => bytes[index] === byte)) {
    return { ext: "png", mime: "image/png" };
  }

  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return { ext: "webp", mime: "image/webp" };
  }

  return null;
}

function mimeFromFileName(fileName: string): string | null {
  if (fileName.endsWith(".jpg")) return "image/jpeg";
  if (fileName.endsWith(".png")) return "image/png";
  if (fileName.endsWith(".webp")) return "image/webp";
  return null;
}

async function removeFiles(paths: string[]): Promise<void> {
  await Promise.all(paths.map((photoPath) => deleteManagedUpload(photoPath)));
}

export async function saveUploadedImages(files: File[]): Promise<string[]> {
  if (files.length === 0) {
    throw new ImageUploadError(400, "Selecciona al menos una foto.");
  }
  if (files.length > MAX_IMAGES_PER_UPLOAD) {
    throw new ImageUploadError(400, `Puedes subir como máximo ${MAX_IMAGES_PER_UPLOAD} fotos a la vez.`);
  }

  await ensureUploadDir();
  const savedPaths: string[] = [];

  try {
    for (const file of files) {
      if (file.size === 0) {
        throw new ImageUploadError(400, "Una de las fotos está vacía.");
      }
      if (file.size > MAX_IMAGE_BYTES) {
        throw new ImageUploadError(413, "Cada foto puede ocupar como máximo 10 MB.");
      }

      const bytes = new Uint8Array(await file.arrayBuffer());
      const type = detectImageType(bytes);
      if (!type) {
        throw new ImageUploadError(400, "Solo se admiten fotos JPG, PNG o WebP.");
      }

      const fileName = `${randomUUID()}.${type.ext}`;
      await writeFile(path.join(uploadRoot(), fileName), bytes, { flag: "wx", mode: 0o640 });
      savedPaths.push(`/uploads/${fileName}`);
    }
  } catch (error) {
    await removeFiles(savedPaths);
    throw error;
  }

  return savedPaths;
}

export function isManagedUpload(photoPath: string): boolean {
  return MANAGED_UPLOAD_PATTERN.test(photoPath);
}

export async function deleteManagedUpload(photoPath: string): Promise<void> {
  if (!isManagedUpload(photoPath)) return;
  const fileName = photoPath.slice("/uploads/".length);
  try {
    await unlink(path.join(uploadRoot(), fileName));
  } catch (error) {
    if (!(error instanceof Error && "code" in error && error.code === "ENOENT")) {
      throw error;
    }
  }
}

export async function readUploadedImage(fileName: string): Promise<{ bytes: Uint8Array; contentType: string } | null> {
  if (!FILE_NAME_PATTERN.test(fileName) || path.basename(fileName) !== fileName) return null;
  const contentType = mimeFromFileName(fileName);
  if (!contentType) return null;

  try {
    const bytes = await readFile(path.join(uploadRoot(), fileName));
    return { bytes: new Uint8Array(bytes), contentType };
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}
