import Image from "next/image";
import Link from "next/link";

import { ArrowRightIcon, MapPinIcon, PhotoIcon } from "@/components/ui/icons";
import { withBasePath } from "@/lib/site";
import type { PropertySummary } from "@/lib/types";

type PropertyCardProps = {
  property: PropertySummary;
  priority?: boolean;
};

export function PropertyCard({ property, priority = false }: PropertyCardProps) {
  const availability =
    property.available_rooms === 0
      ? "Sin habitaciones disponibles"
      : property.available_rooms === 1
        ? "1 habitación disponible"
        : `${property.available_rooms} habitaciones disponibles`;

  return (
    <Link
      href={`/properties/${property.id}`}
      className="group flex h-full flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm transition hover:border-brand-300 hover:shadow-md"
    >
      <div className="relative aspect-[4/3] overflow-hidden bg-slate-100">
        {property.cover_photo ? (
          <Image
            src={withBasePath(property.cover_photo)}
            alt=""
            fill
            sizes="(min-width: 1024px) 25vw, (min-width: 640px) 50vw, 100vw"
            preload={priority}
            className="object-cover transition-transform duration-500 group-hover:scale-105"
          />
        ) : (
          <div className="flex size-full items-center justify-center text-slate-400">
            <PhotoIcon className="size-12" />
          </div>
        )}
      </div>

      <div className="flex flex-1 flex-col gap-2 p-4 sm:p-5">
        <h3 className="text-xl font-semibold text-slate-900">{property.title}</h3>
        {property.city ? (
          <p className="flex items-center gap-1.5 text-slate-600">
            <MapPinIcon className="size-5 shrink-0" />
            {property.city}
          </p>
        ) : null}
        <p
          className={
            property.available_rooms > 0
              ? "font-semibold text-brand-700"
              : "font-semibold text-slate-500"
          }
        >
          {availability}
        </p>
        <span className="mt-auto inline-flex min-h-11 items-center gap-2 pt-2 font-semibold text-brand-700">
          Ver habitaciones
          <ArrowRightIcon className="size-5 transition-transform group-hover:translate-x-1" />
        </span>
      </div>
    </Link>
  );
}
