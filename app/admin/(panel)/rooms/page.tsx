import type { Metadata } from "next";

import { RoomsView } from "@/components/admin/rooms-view";

export const metadata: Metadata = {
  title: "Pisos y habitaciones",
};

export default function AdminRoomsPage() {
  return <RoomsView />;
}
