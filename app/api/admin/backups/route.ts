import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { backupAgentErrorResponse, callBackupAgent } from "@/lib/backup-agent";
import type { BackupList, BackupStatus } from "@/lib/types";

export async function GET(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  try {
    const [status, list] = await Promise.all([
      callBackupAgent<BackupStatus>("/status"),
      callBackupAgent<BackupList>("/backups", { timeoutMs: 30000 }),
    ]);
    return Response.json({ ...status, backups: list.backups, backups_error: list.error ?? null });
  } catch (error) {
    return backupAgentErrorResponse(error);
  }
}

export async function PUT(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const body = await readJsonBody(request);
  if (typeof body !== "object" || body === null) {
    return errorResponse(400, "Los datos de configuración no son válidos.");
  }

  try {
    const status = await callBackupAgent<BackupStatus>("/config", {
      method: "PUT",
      body,
      timeoutMs: 15000,
    });
    return Response.json(status);
  } catch (error) {
    return backupAgentErrorResponse(error);
  }
}
