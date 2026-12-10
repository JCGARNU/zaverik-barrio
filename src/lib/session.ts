import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getBusinessById, getBusinessBySlug, type Business } from "@/core/business";
import { customerFromToken } from "@/core/customers";
import { withBusiness, withPublic } from "@/lib/db";
import { customerCookie, readSession, SESSION_COOKIE, type Session } from "@/lib/auth";

export async function requireStaff(roles: Session["role"][] = ["owner", "manager"]): Promise<{ session: Session; business: Business }> {
  const session = readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!session || !roles.includes(session.role)) redirect("/panel/login");
  const found = await withBusiness(session.businessId, async (tx) => {
    // Un repartidor dado de baja pierde el acceso aunque tenga la sesión abierta.
    const { rows } = await tx.query("SELECT 1 FROM app_users WHERE id = $1 AND active", [session.userId]);
    return rows[0] ? getBusinessById(tx, session.businessId) : null;
  });
  if (!found) redirect("/panel/login");
  const business = found;
  return { session, business };
}

export async function businessFromSlug(slug: string): Promise<Business | null> {
  return withPublic((tx) => getBusinessBySlug(tx, slug));
}

/** Cliente con acceso privado en este celular (cookie con token), o null. */
export async function currentCustomerId(business: Business): Promise<string | null> {
  const token = (await cookies()).get(customerCookie(business.slug))?.value;
  if (!token) return null;
  return withBusiness(business.id, (tx) => customerFromToken(tx, token));
}
