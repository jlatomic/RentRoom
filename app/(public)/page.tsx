import { HomeRefresh } from "@/components/public/home-refresh";
import { PropertyCard } from "@/components/public/property-card";
import { listPropertySummaries } from "@/lib/queries";

export const revalidate = 60;

export default async function HomePage() {
  const properties = await listPropertySummaries();

  return (
    <div className="mx-auto w-full max-w-6xl px-4 py-8 sm:px-6 sm:py-12">
      <HomeRefresh />
      <section className="max-w-2xl">
        <p className="font-semibold text-brand-700">Pisos compartidos</p>
        <h1 className="mt-2 text-3xl font-bold tracking-tight text-slate-900 sm:text-5xl">
          Habitaciones en alquiler
        </h1>
        <p className="mt-4 text-lg text-slate-600">
          Consulta los pisos y las habitaciones disponibles. Si te interesa una, envía una solicitud y te
          contactaremos.
        </p>
      </section>

      <section aria-labelledby="pisos-title" className="mt-10">
        <h2 id="pisos-title" className="text-2xl font-semibold text-slate-900">
          Nuestros pisos
        </h2>

        {properties.length === 0 ? (
          <p className="mt-6 rounded-2xl border border-dashed border-slate-300 p-8 text-center text-slate-600">
            De momento no hay pisos publicados.
          </p>
        ) : (
          <ul className="mt-6 grid grid-cols-1 gap-6 sm:grid-cols-2 lg:grid-cols-4">
            {properties.map((property, index) => (
              <li key={property.id}>
                <PropertyCard property={property} priority={index === 0} />
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
