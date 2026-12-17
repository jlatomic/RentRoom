"use client";

import Image from "next/image";
import { useState } from "react";

import { PhotoIcon } from "@/components/ui/icons";
import { withBasePath } from "@/lib/site";

type GalleryProps = {
  photos: string[];
  altPrefix: string;
  sizes: string;
  priority?: boolean;
};

export function Gallery({ photos, altPrefix, sizes, priority = false }: GalleryProps) {
  const [selected, setSelected] = useState(0);

  if (photos.length === 0) {
    return (
      <div
        role="img"
        aria-label={`${altPrefix}: sin fotografía`}
        className="flex aspect-[3/2] w-full items-center justify-center rounded-2xl bg-slate-100 text-slate-400"
      >
        <PhotoIcon className="size-12" />
      </div>
    );
  }

  const index = Math.min(selected, photos.length - 1);
  const current = photos[index];
  const currentSrc = withBasePath(current);

  return (
    <div className="flex flex-col gap-2">
      <div className="relative aspect-[3/2] w-full overflow-hidden rounded-2xl bg-slate-100">
        <a
          key={current}
          href={currentSrc}
          target="_blank"
          rel="noopener noreferrer"
          aria-label={`Abrir la foto ${index + 1} de ${photos.length} en una pestaña nueva`}
          className="block size-full"
        >
          <Image
            src={currentSrc}
            alt={`${altPrefix}: foto ${index + 1} de ${photos.length}`}
            fill
            sizes={sizes}
            preload={priority && index === 0}
            className="object-contain"
          />
        </a>
      </div>
      {photos.length > 1 ? (
        <div role="group" aria-label={`Fotos de ${altPrefix}`} className="flex gap-2 overflow-x-auto pb-1">
          {photos.map((photo, photoIndex) => {
            const isActive = photoIndex === index;
            return (
              <button
                key={photo}
                type="button"
                onClick={() => setSelected(photoIndex)}
                aria-label={`Ver foto ${photoIndex + 1} de ${photos.length}`}
                aria-current={isActive ? "true" : undefined}
                className={[
                  "relative size-16 shrink-0 overflow-hidden rounded-lg bg-slate-100 ring-2 ring-offset-2 transition",
                  isActive ? "ring-brand-600" : "ring-transparent hover:ring-slate-400",
                ].join(" ")}
              >
                <Image src={withBasePath(photo)} alt="" fill sizes="64px" className="object-cover" />
              </button>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}
