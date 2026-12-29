export const LEAD_STATUSES = ["PENDING", "CONTACTED", "DISCARDED"] as const;

export type LeadStatus = (typeof LEAD_STATUSES)[number];

export const LEAD_STATUS_LABELS: Record<LeadStatus, string> = {
  PENDING: "Pendiente",
  CONTACTED: "Contactada",
  DISCARDED: "Descartada",
};

export type AuthUser = {
  id: string;
  email: string;
};

export type PropertySummary = {
  id: string;
  title: string;
  city: string;
  cover_photo: string | null;
  total_rooms: number;
  available_rooms: number;
};

export type RoomView = {
  id: string;
  name: string;
  description: string;
  monthly_price: number;
  size_sqm: number;
  features: string[];
  is_available: boolean;
  available_from: string | null;
  photos: string[];
};

export type PropertyDetail = PropertySummary & {
  address: string;
  postal_code: string;
  description: string;
  common_amenities: string[];
  house_rules: string;
  photos: string[];
  rooms: RoomView[];
};

export type AdminStats = {
  total_properties: number;
  total_rooms: number;
  active_properties: number;
  active_rooms: number;
  available_rooms: number;
  unavailable_rooms: number;
  pending_leads: number;
  contacted_leads: number;
  discarded_leads: number;
};

export type AdminRoom = {
  id: string;
  name: string;
  description: string;
  monthly_price: number;
  size_sqm: number;
  features: string[];
  is_available: boolean;
  is_active: boolean;
  available_from: string | null;
  photos: string[];
};

export type AdminPropertyRooms = {
  id: string;
  title: string;
  address: string;
  city: string;
  postal_code: string;
  description: string;
  common_amenities: string[];
  house_rules: string;
  is_active: boolean;
  photos: string[];
  rooms: AdminRoom[];
};

export type AdminLead = {
  id: string;
  full_name: string;
  email: string;
  phone: string;
  desired_move_in_date: string;
  message: string | null;
  status: LeadStatus;
  created_at: string;
  room_name: string;
  property_title: string;
};

export type BackupFrequency = "daily" | "weekly" | "monthly";

export type BackupDestinationPublic = {
  host: string;
  port: number;
  user: string;
  remote_dir: string;
  password_set: boolean;
};

export type BackupConfigPublic = {
  schedule: {
    enabled: boolean;
    frequency: BackupFrequency;
    time: string;
    weekday: number;
    day_of_month: number;
  };
  retention: number;
  destination: BackupDestinationPublic;
};

export type BackupRunResult = {
  at: string;
  ok: boolean;
  message: string;
  backup?: string | null;
  trigger?: string;
};

export type BackupState = {
  running: "backup" | "restore" | null;
  progress: string;
  lastBackup: BackupRunResult | null;
  lastRestore: BackupRunResult | null;
};

export type BackupStatus = {
  config: BackupConfigPublic;
  state: BackupState;
  next_run_at: string | null;
  timezone: string;
  mode: "local" | "remote";
  storage: string;
  server_time: string;
};

export type BackupEntry = {
  name: string;
  created_at: string | null;
  size_bytes: number;
  uploaded_files: number;
  source: "local" | "remote";
};

export type BackupList = {
  backups: BackupEntry[];
  error?: string;
};
