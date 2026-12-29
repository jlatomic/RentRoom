import { LEAD_STATUSES, type LeadStatus } from "@/lib/types";

export type FieldErrors = Record<string, string>;

export type LeadFormValues = {
  full_name: string;
  email: string;
  phone: string;
  desired_move_in_date: string;
  message: string;
};

export type LeadInput = LeadFormValues & { room_id: string };

export type LoginInput = {
  email: string;
  password: string;
};

export type PropertyInput = {
  title: string;
  address: string;
  city: string;
  postal_code: string;
  description: string;
  common_amenities: string[];
  house_rules: string;
  is_active: boolean;
};

export type RoomInput = {
  name: string;
  description: string;
  monthly_price: number;
  size_sqm: number;
  features: string[];
  is_available: boolean;
  available_from: string | null;
  is_active: boolean;
};

export type RoomCreateInput = RoomInput & { property_id: string };

export type ValidationResult<T> =
  | { ok: true; data: T }
  | { ok: false; message: string; fields: FieldErrors };

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_PATTERN = /^\+?[\d\s().-]{7,25}$/;
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const BUSINESS_TIME_ZONE = "Europe/Madrid";

export const LEAD_LIMITS = {
  full_name: 100,
  email: 254,
  phone: 25,
  message: 2000,
} as const;

export const CATALOG_LIMITS = {
  title: 120,
  address: 200,
  city: 100,
  postal_code: 20,
  description: 5000,
  house_rules: 5000,
  name: 100,
  list_items: 30,
  list_item_length: 80,
  photos: 100,
} as const;

const MIN_NAME_LENGTH = 2;

export function isUuid(value: string): boolean {
  return UUID_PATTERN.test(value);
}

export function isLeadStatus(value: unknown): value is LeadStatus {
  return typeof value === "string" && (LEAD_STATUSES as readonly string[]).includes(value);
}

export function today(): string {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: BUSINESS_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());
  const read = (type: Intl.DateTimeFormatPartTypes) => parts.find((part) => part.type === type)?.value ?? "";
  return `${read("year")}-${read("month")}-${read("day")}`;
}

export function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

function readList(source: unknown, key: string): string[] | null {
  if (typeof source !== "object" || source === null || !(key in source)) return [];
  const value = (source as Record<string, unknown>)[key];
  if (!Array.isArray(value)) return null;
  if (!value.every((item) => typeof item === "string")) return null;
  const seen = new Set<string>();
  const result: string[] = [];
  for (const item of value) {
    const normalized = collapseSpaces(item);
    if (!normalized || seen.has(normalized)) continue;
    seen.add(normalized);
    result.push(normalized);
  }
  return result;
}

function readNumber(source: unknown, key: string): number | null {
  if (typeof source !== "object" || source === null || !(key in source)) return null;
  const value = (source as Record<string, unknown>)[key];
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value.replace(",", "."));
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

function readBoolean(source: unknown, key: string): boolean | null {
  if (typeof source !== "object" || source === null || !(key in source)) return null;
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "boolean" ? value : null;
}

function validateList(
  list: string[] | null,
  label: string,
  fields: FieldErrors,
  field: string,
): string[] {
  if (list === null) {
    fields[field] = `El formato de ${label} no es válido.`;
    return [];
  }
  if (list.length > CATALOG_LIMITS.list_items) {
    fields[field] = `No puedes superar ${CATALOG_LIMITS.list_items} elementos.`;
  }
  if (list.some((item) => item.length > CATALOG_LIMITS.list_item_length)) {
    fields[field] = `Cada elemento de ${label} puede tener como máximo ${CATALOG_LIMITS.list_item_length} caracteres.`;
  }
  return list;
}

function isValidEmail(value: string): boolean {
  return EMAIL_PATTERN.test(value);
}

function isValidPhone(value: string): boolean {
  if (!PHONE_PATTERN.test(value)) return false;
  const digits = value.replace(/\D/g, "");
  return digits.length >= 7 && digits.length <= 15;
}

function collapseSpaces(value: string): string {
  return value.trim().replace(/\s+/g, " ");
}

export function validateLeadForm(values: LeadFormValues): ValidationResult<LeadFormValues> {
  const full_name = collapseSpaces(values.full_name);
  const email = values.email.trim();
  const phone = collapseSpaces(values.phone);
  const desired_move_in_date = values.desired_move_in_date.trim();
  const message = values.message.trim();
  const fields: FieldErrors = {};

  if (!full_name) fields.full_name = "Escribe tu nombre.";
  else if (full_name.length < MIN_NAME_LENGTH) fields.full_name = "Escribe tu nombre completo.";
  else if (full_name.length > LEAD_LIMITS.full_name) fields.full_name = `El nombre no puede superar los ${LEAD_LIMITS.full_name} caracteres.`;

  if (!email) fields.email = "Escribe tu email.";
  else if (!isValidEmail(email) || email.length > LEAD_LIMITS.email) fields.email = "Escribe un email válido.";

  if (!phone) fields.phone = "Escribe tu teléfono.";
  else if (!isValidPhone(phone)) fields.phone = "Escribe un teléfono válido (7 a 15 dígitos).";

  if (!desired_move_in_date) fields.desired_move_in_date = "Selecciona la fecha de entrada.";
  else if (!isValidCalendarDate(desired_move_in_date)) fields.desired_move_in_date = "La fecha de entrada no es válida.";
  else if (desired_move_in_date < today()) fields.desired_move_in_date = "La fecha de entrada no puede ser anterior a hoy.";

  if (message.length > LEAD_LIMITS.message) fields.message = `El mensaje no puede superar los ${LEAD_LIMITS.message} caracteres.`;

  if (Object.keys(fields).length > 0) {
    return { ok: false, message: "Revisa los campos marcados.", fields };
  }

  return { ok: true, data: { full_name, email, phone, desired_move_in_date, message } };
}

function readField(source: unknown, key: string): string {
  if (typeof source !== "object" || source === null || !(key in source)) return "";
  const value = (source as Record<string, unknown>)[key];
  return typeof value === "string" ? value : "";
}

export function parseLeadInput(raw: unknown): ValidationResult<LeadInput> {
  const room_id = readField(raw, "room_id");
  if (!isUuid(room_id)) {
    return { ok: false, message: "La habitación indicada no es válida.", fields: { room_id: "La habitación indicada no es válida." } };
  }

  const result = validateLeadForm({
    full_name: readField(raw, "full_name"),
    email: readField(raw, "email"),
    phone: readField(raw, "phone"),
    desired_move_in_date: readField(raw, "desired_move_in_date"),
    message: readField(raw, "message"),
  });

  return result.ok ? { ok: true, data: { ...result.data, room_id } } : result;
}

export function parseLoginInput(raw: unknown): ValidationResult<LoginInput> {
  const email = readField(raw, "email").trim().toLowerCase();
  const password = readField(raw, "password");
  const fields: FieldErrors = {};

  if (!email) fields.email = "Escribe tu email.";
  else if (!isValidEmail(email)) fields.email = "Escribe un email válido.";

  if (!password) fields.password = "Escribe tu contraseña.";

  if (Object.keys(fields).length > 0) {
    return { ok: false, message: "Revisa los campos marcados.", fields };
  }

  return { ok: true, data: { email, password: password.slice(0, 200) } };
}

export function parseAvailabilityUpdate(raw: unknown): { is_available: boolean } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const is_available = (raw as Record<string, unknown>).is_available;
  return typeof is_available === "boolean" ? { is_available } : null;
}

export function parsePropertyInput(raw: unknown): ValidationResult<PropertyInput> {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "Los datos del piso no son válidos.", fields: {} };
  }

  const title = collapseSpaces(readField(raw, "title"));
  const address = collapseSpaces(readField(raw, "address"));
  const city = collapseSpaces(readField(raw, "city"));
  const postal_code = collapseSpaces(readField(raw, "postal_code"));
  const description = readField(raw, "description").trim();
  const house_rules = readField(raw, "house_rules").trim();
  const is_active = readBoolean(raw, "is_active");
  const fields: FieldErrors = {};

  if (!title) fields.title = "Escribe el nombre del piso.";
  else if (title.length > CATALOG_LIMITS.title) fields.title = `El nombre no puede superar los ${CATALOG_LIMITS.title} caracteres.`;
  if (address.length > CATALOG_LIMITS.address) fields.address = `La dirección no puede superar los ${CATALOG_LIMITS.address} caracteres.`;
  if (city.length > CATALOG_LIMITS.city) fields.city = `La ciudad no puede superar los ${CATALOG_LIMITS.city} caracteres.`;
  if (postal_code.length > CATALOG_LIMITS.postal_code) fields.postal_code = `El código postal no puede superar los ${CATALOG_LIMITS.postal_code} caracteres.`;
  if (description.length > CATALOG_LIMITS.description) fields.description = `La descripción no puede superar los ${CATALOG_LIMITS.description} caracteres.`;
  if (house_rules.length > CATALOG_LIMITS.house_rules) fields.house_rules = `Las normas no pueden superar los ${CATALOG_LIMITS.house_rules} caracteres.`;
  if (is_active === null) fields.is_active = "Indica si el piso está activo.";

  const common_amenities = validateList(
    readList(raw, "common_amenities"),
    "los servicios",
    fields,
    "common_amenities",
  );

  if (Object.keys(fields).length > 0) {
    return { ok: false, message: "Revisa los campos marcados.", fields };
  }

  return {
    ok: true,
    data: { title, address, city, postal_code, description, common_amenities, house_rules, is_active: is_active as boolean },
  };
}

export function parseRoomInput(raw: unknown): ValidationResult<RoomInput> {
  if (typeof raw !== "object" || raw === null) {
    return { ok: false, message: "Los datos de la habitación no son válidos.", fields: {} };
  }

  const name = collapseSpaces(readField(raw, "name"));
  const description = readField(raw, "description").trim();
  const priceValue = readNumber(raw, "monthly_price");
  const sizeValue = readNumber(raw, "size_sqm");
  const is_available = readBoolean(raw, "is_available");
  const is_active = readBoolean(raw, "is_active");
  const availableFromRaw = (raw as Record<string, unknown>).available_from;
  const available_from =
    typeof availableFromRaw === "string" && availableFromRaw.trim() !== ""
      ? availableFromRaw.trim()
      : availableFromRaw === null || availableFromRaw === undefined || availableFromRaw === ""
        ? null
        : undefined;
  const fields: FieldErrors = {};

  if (!name) fields.name = "Escribe el nombre de la habitación.";
  else if (name.length > CATALOG_LIMITS.name) fields.name = `El nombre no puede superar los ${CATALOG_LIMITS.name} caracteres.`;
  if (description.length > CATALOG_LIMITS.description) fields.description = `La descripción no puede superar los ${CATALOG_LIMITS.description} caracteres.`;
  if (priceValue === null) fields.monthly_price = "Indica un precio mensual válido.";
  else if (priceValue < 0 || priceValue > 999999.99) fields.monthly_price = "El precio mensual debe estar entre 0 y 999999,99 €.";
  if (sizeValue === null) fields.size_sqm = "Indica una superficie válida.";
  else if (!Number.isInteger(sizeValue) || sizeValue < 1 || sizeValue > 10000) fields.size_sqm = "La superficie debe ser un número entero positivo de metros cuadrados.";
  if (is_available === null) fields.is_available = "Indica si la habitación está disponible para solicitudes.";
  if (is_active === null) fields.is_active = "Indica si la habitación está activa.";
  if (available_from === undefined) {
    fields.available_from = "La fecha de disponibilidad no es válida.";
  } else if (available_from !== null && !isValidCalendarDate(available_from)) {
    fields.available_from = "La fecha de disponibilidad no es válida.";
  }

  const features = validateList(readList(raw, "features"), "las características", fields, "features");

  if (Object.keys(fields).length > 0) {
    return { ok: false, message: "Revisa los campos marcados.", fields };
  }

  return {
    ok: true,
    data: {
      name,
      description,
      monthly_price: Math.round((priceValue as number) * 100) / 100,
      size_sqm: sizeValue as number,
      features,
      is_available: is_available as boolean,
      available_from: available_from ?? null,
      is_active: is_active as boolean,
    },
  };
}

export function parseRoomCreateInput(raw: unknown): ValidationResult<RoomCreateInput> {
  const property_id = readField(raw, "property_id");
  if (!isUuid(property_id)) {
    return {
      ok: false,
      message: "El piso indicado no es válido.",
      fields: { property_id: "El piso indicado no es válido." },
    };
  }

  const result = parseRoomInput(raw);
  return result.ok ? { ok: true, data: { ...result.data, property_id } } : result;
}

export function parseLeadStatusUpdate(raw: unknown): { status: LeadStatus } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const status = (raw as Record<string, unknown>).status;
  return isLeadStatus(status) ? { status } : null;
}
