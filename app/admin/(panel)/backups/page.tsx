import type { Metadata } from "next";

import { BackupsView } from "@/components/admin/backups-view";

export const metadata: Metadata = {
  title: "Copias de seguridad",
};

export default function AdminBackupsPage() {
  return <BackupsView />;
}
