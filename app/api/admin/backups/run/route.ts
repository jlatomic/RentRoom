import { requireAdmin } from "@/lib/api";
import { backupAgentErrorResponse, callBackupAgent } from "@/lib/backup-agent";

export async function POST(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  try {
    const result = await callBackupAgent<{ ok: boolean }>("/run", {
      method: "POST",
      timeoutMs: 8000,
    });
    return Response.json(result, { status: 202 });
  } catch (error) {
    return backupAgentErrorResponse(error);
  }
}
