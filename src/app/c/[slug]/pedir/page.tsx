import { notFound } from "next/navigation";
import { listNeighborhoods, listProducts } from "@/core/business";
import { customerProfile } from "@/core/customers";
import { withBusiness } from "@/lib/db";
import { localNow } from "@/lib/format";
import { businessFromSlug, currentCustomerId } from "@/lib/session";
import OrderWizard from "./wizard";

export const dynamic = "force-dynamic";

export default async function OrderPage({ params, searchParams }: {
  params: Promise<{ slug: string }>; searchParams: Promise<{ modo?: string; src?: string }>;
}) {
  const { slug } = await params;
  const sp = await searchParams;
  const business = await businessFromSlug(slug);
  if (!business) notFound();
  const customerId = await currentCustomerId(business);
  const data = await withBusiness(business.id, async (tx) => ({
    products: await listProducts(tx),
    neighborhoods: await listNeighborhoods(tx),
    profile: customerId ? await customerProfile(tx, customerId) : null,
  }));
  return (
    <OrderWizard
      slug={slug}
      businessName={business.name}
      phone={business.phone}
      mode={sp.modo === "programar" ? "programar" : "ahora"}
      source={sp.src ?? "enlace"}
      today={localNow(business.timezone).date}
      products={data.products}
      neighborhoods={data.neighborhoods}
      profile={data.profile ? {
        name: data.profile.name,
        usualUnits: data.profile.usual_units ?? (data.profile.units_lent || null),
        addresses: data.profile.addresses,
        lastOrder: data.profile.lastOrder,
      } : null}
    />
  );
}
