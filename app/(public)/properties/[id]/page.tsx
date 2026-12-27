import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { Gallery } from "@/components/public/gallery";
import { RoomCard } from "@/components/public/room-card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeftIcon, CheckIcon, MapPinIcon } from "@/components/ui/icons";
import { formatDay, formatPrice } from "@/lib/format";
import { getPropertyDetail } from "@/lib/queries";
import { withBasePath } from "@/lib/site";
import { isUuid } from "@/lib/validation";

export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: PageProps<"/properties/[id]">): Promise<Metadata> {
  const { id } = await params;
  const property = isUuid(id) ? await getPropertyDetail(id) : null;

  if (!property) {
    return { title: "Piso no encontrado" };
  }

  return {
    title: property.title,
    description: property.description,
  };
}

export default async function PropertyPage({ params }: PageProps<"/properties/[id]">) {
  const { id } = await params;
  const property = isUuid(id) ? await getPropertyDetail(id) : null;

  if (!property) notFound();

  const location = [property.address, property.postal_code, property.city].filter(Boolean).join(", ");
  const houseRules = property.house_rules
    .split("\n")
    .map((rule) => rule.trim())
    .filter(Boolean);

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 sm:py-10">
      <a
        href={withBasePath("/")}
        className="inline-flex min-h-11 items-center gap-2 rounded-lg font-semibold text-slate-700 hover:text-brand-700"
      >
        <ArrowLeftIcon className="size-5" />
        Todos los pisos
      </a>

      <header className="mt-4">
        <h1 className="text-3xl font-bold tracking-tight text-slate-900 sm:text-4xl">{property.title}</h1>
        {location ? (
          <p className="mt-2 flex items-center gap-2 text-lg text-slate-600">
            <MapPinIcon className="size-5 shrink-0" />
            {location}
          </p>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          <Badge tone="brand">
            {property.total_rooms} {property.total_rooms === 1 ? "habitación" : "habitaciones"}
          </Badge>
          <Badge tone={property.available_rooms > 0 ? "success" : "neutral"}>
            {property.available_rooms} {property.available_rooms === 1 ? "disponible" : "disponibles"}
          </Badge>
        </div>
      </header>

      <div className="mt-6">
        <Gallery
          photos={property.photos}
          altPrefix={property.title}
          sizes="(min-width: 1152px) 1104px, 100vw"
          priority
        />
      </div>

      <div className="mt-10 grid gap-10 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-10">
          {property.description ? (
            <section aria-labelledby="descripcion-title">
              <h2 id="descripcion-title" className="text-2xl font-semibold text-slate-900">
                Descripción
              </h2>
              <p className="mt-3 text-slate-700">{property.description}</p>
            </section>
          ) : null}

          {property.common_amenities.length > 0 ? (
            <section aria-labelledby="servicios-title">
              <h2 id="servicios-title" className="text-2xl font-semibold text-slate-900">
                Servicios
              </h2>
              <ul className="mt-3 flex flex-wrap gap-2">
                {property.common_amenities.map((amenity) => (
                  <li key={amenity}>
                    <Badge tone="brand">
                      <CheckIcon className="size-4" />
                      {amenity}
                    </Badge>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}

          {houseRules.length > 0 ? (
            <section aria-labelledby="normas-title">
              <h2 id="normas-title" className="text-2xl font-semibold text-slate-900">
                Normas de la casa
              </h2>
              <ul className="mt-3 flex flex-col gap-2 text-slate-700">
                {houseRules.map((rule) => (
                  <li key={rule} className="flex gap-2">
                    <CheckIcon className="mt-1 size-5 shrink-0 text-brand-600" />
                    <span>{rule}</span>
                  </li>
                ))}
              </ul>
            </section>
          ) : null}
        </div>

        <aside>
          <nav
            aria-label="Habitaciones de este piso"
            className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm lg:sticky lg:top-20"
          >
            <h2 className="text-xl font-semibold text-slate-900">Habitaciones</h2>
            <ul className="mt-2 flex flex-col">
              {property.rooms.map((room) => (
                <li key={room.id}>
                  <a
                    href={`#habitacion-${room.id}`}
                    className="flex min-h-12 items-center justify-between gap-3 rounded-lg px-2 py-2 hover:bg-slate-50"
                  >
                    <span className="whitespace-nowrap font-medium text-slate-900">{room.name}</span>
                    <span className="min-w-0 text-right">
                      <span
                        className={
                          room.is_available
                            ? "block whitespace-nowrap font-semibold text-brand-700"
                            : "block whitespace-nowrap text-slate-500"
                        }
                      >
                        {room.is_available ? `${formatPrice(room.monthly_price)}/mes` : "No disponible"}
                      </span>
                      {room.available_from ? (
                        <span className="block text-sm text-slate-600">
                          {room.is_available ? "Desde" : "Prevista"} {formatDay(room.available_from)}
                        </span>
                      ) : null}
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </nav>
        </aside>
      </div>

      <section id="habitaciones" aria-labelledby="habitaciones-title" className="mt-12">
        <h2 id="habitaciones-title" className="text-2xl font-semibold text-slate-900">
          Habitaciones
        </h2>
        <p className="mt-2 text-slate-600">
          Consulta el precio y las características de cada habitación. Solo puedes solicitar información en las que
          estén disponibles.
        </p>

        <ul className="mt-6 grid gap-6 md:grid-cols-2">
          {property.rooms.map((room) => (
            <li key={room.id} id={`habitacion-${room.id}`} className="scroll-mt-24">
              <RoomCard room={room} propertyTitle={property.title} />
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}
