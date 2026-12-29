import { errorResponse, readJsonBody, requireAdmin } from "@/lib/api";
import { backupAgentErrorResponse, callBackupAgent } from "@/lib/backup-agent";

export async function POST(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const body = await readJsonBody(request);
  if (typeof body !== "object" || body === null) {
    return errorResponse(400, "Los datos de configuración no son válidos.");
  }

  try {
    const result = await callBackupAgent<{ ok: boolean; message: string }>("/test", {
      method: "POST",
      body,
      timeoutMs: 30000,
    });
    return Response.json(result);
  } catch (error) {
    return backupAgentErrorResponse(error);
  }
}
