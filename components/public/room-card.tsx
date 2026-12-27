import { Badge } from "@/components/ui/badge";
import { Gallery } from "@/components/public/gallery";
import { RequestInfoDialog } from "@/components/public/request-info-dialog";
import { formatDay, formatPrice } from "@/lib/format";
import type { RoomView } from "@/lib/types";

type RoomCardProps = {
  room: RoomView;
  propertyTitle: string;
};

export function RoomCard({ room, propertyTitle }: RoomCardProps) {
  const headingId = `habitacion-${room.id}-titulo`;

  return (
    <article
      aria-labelledby={headingId}
      className="flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm"
    >
      <div className="relative p-3 pb-0">
        <Badge tone={room.is_available ? "success" : "neutral"} className="absolute left-5 top-5 z-10 shadow-sm">
          {room.is_available ? "Disponible" : "No disponible"}
        </Badge>
        <Gallery
          photos={room.photos}
          altPrefix={`${propertyTitle}: ${room.name}`}
          sizes="(min-width: 1152px) 540px, (min-width: 768px) 50vw, 100vw"
        />
      </div>

      <div className="flex flex-1 flex-col gap-3 p-5">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <h3 id={headingId} className="text-xl font-semibold text-slate-900">
            {room.name}
          </h3>
          <p className="text-slate-900">
            <span className="text-2xl font-bold">{formatPrice(room.monthly_price)}</span>
            <span className="text-slate-600"> /mes</span>
          </p>
        </div>

        {room.description ? <p className="text-slate-700">{room.description}</p> : null}

        <p className="text-slate-600">{room.size_sqm} m²</p>

        {room.available_from ? (
          <p className="font-medium text-slate-700">
            {room.is_available ? "Disponible desde el" : "Disponibilidad prevista para el"}{" "}
            {formatDay(room.available_from)}
          </p>
        ) : null}

        {room.features.length > 0 ? (
          <ul aria-label="Características" className="flex flex-wrap gap-2">
            {room.features.map((feature) => (
              <li key={feature}>
                <Badge tone="brand">{feature}</Badge>
              </li>
            ))}
          </ul>
        ) : null}

        <div className="mt-auto pt-2">
          {room.is_available ? (
            <RequestInfoDialog
              roomId={room.id}
              roomName={room.name}
              propertyTitle={propertyTitle}
              price={room.monthly_price}
              availableFrom={room.available_from}
            />
          ) : (
            <p className="inline-flex min-h-12 w-full items-center justify-center rounded-xl border border-slate-200 bg-slate-50 px-5 font-semibold text-slate-600 sm:w-auto">
              No disponible
            </p>
          )}
        </div>
      </div>
    </article>
  );
}
