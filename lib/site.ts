export const SITE_NAME = "Pisos";
export const SITE_TAGLINE = "Habitaciones en alquiler";
export const BASE_PATH = "/pisos";

export function withBasePath(path: string): string {
  if (!path.startsWith("/") || path === BASE_PATH || path.startsWith(`${BASE_PATH}/`)) return path;
  return `${BASE_PATH}${path}`;
}
