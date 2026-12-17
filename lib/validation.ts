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

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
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

export function parseLeadStatusUpdate(raw: unknown): { status: LeadStatus } | null {
  if (typeof raw !== "object" || raw === null) return null;
  const status = (raw as Record<string, unknown>).status;
  return isLeadStatus(status) ? { status } : null;
}
