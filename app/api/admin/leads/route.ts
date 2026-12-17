import { requireAdmin } from "@/lib/api";
import { prisma } from "@/lib/prisma";

export async function GET(request: Request) {
  const unauthorized = await requireAdmin(request);
  if (unauthorized) return unauthorized;

  const leads = await prisma.lead.findMany({
    orderBy: [{ created_at: "desc" }, { id: "desc" }],
    select: {
      id: true,
      full_name: true,
      email: true,
      phone: true,
      desired_move_in_date: true,
      message: true,
      status: true,
      created_at: true,
      room: { select: { name: true } },
      property: { select: { title: true } },
    },
  });

  return Response.json(
    leads.map((lead) => ({
      id: lead.id,
      full_name: lead.full_name,
      email: lead.email,
      phone: lead.phone,
      desired_move_in_date: lead.desired_move_in_date.toISOString().slice(0, 10),
      message: lead.message,
      status: lead.status,
      created_at: lead.created_at.toISOString(),
      room_name: lead.room.name,
      property_title: lead.property.title,
    })),
  );
}
