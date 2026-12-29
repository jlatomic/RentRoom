import { requireAdmin } from "@/lib/api";
import { backupAgentErrorResponse, callBackupAgent } from "@/lib/backup-agent";
import type { BackupStatus } from "@/lib/types";

export async function GET(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  try {
    const status = await callBackupAgent<BackupStatus>("/status", { timeoutMs: 8000 });
    return Response.json(status);
  } catch (error) {
    return backupAgentErrorResponse(error);
  }
}
