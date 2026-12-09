import { notFound } from "next/navigation";
import { businessFromSlug } from "@/lib/session";

export default async function BusinessLayout({ children, params }: { children: React.ReactNode; params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const business = await businessFromSlug(slug);
  if (!business) notFound();
  return <div style={{ ["--brand" as string]: business.primary_color }}>{children}</div>;
}
