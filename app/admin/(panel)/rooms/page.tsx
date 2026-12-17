import type { Metadata } from "next";

import { RoomsView } from "@/components/admin/rooms-view";

export const metadata: Metadata = {
  title: "Habitaciones",
};

export default function AdminRoomsPage() {
  return <RoomsView />;
}
