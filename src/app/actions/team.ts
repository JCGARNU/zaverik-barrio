"use server";

import { revalidatePath } from "next/cache";
import { ackAlert, markAlertNotified, reorderText } from "@/core/alerts";
import { DomainError } from "@/core/errors";
import { personalLink, waLink } from "@/core/registration";
import { assignOrder, createDriver, setDriverActive, setNeighborhoodDriver } from "@/core/team";
import { withBusiness } from "@/lib/db";
import { localNow } from "@/lib/format";
import { requireStaff } from "@/lib/session";

const ALL = ["owner", "manager", "driver"] as const;
const OWNER = ["owner", "manager"] as const;

function fail(e: unknown): { error: string } {
  if (e instanceof DomainError) return { error: e.message };
  console.error(e);
  return { error: "Algo falló. Intenta de nuevo." };
}

function refresh() {
  revalidatePath("/panel", "layout");
  revalidatePath("/repartidor", "layout");
}

// ------------------------------------------------------------------ alertas de recompra

/** Abre WhatsApp con el recordatorio y la liga personal del cliente. La alerta sigue en rojo hasta el OK. */
export async function alertWhatsAction(alertId: string): Promise<{ waUrl?: string; error?: string }> {
  const { session, business } = await requireStaff([...ALL]);
  try {
    return await withBusiness(business.id, async (tx) => {
      const a = await markAlertNotified(tx, alertId, session.userId);
      const link = await personalLink(tx, business, a.customer_id, "link");
      refresh();
      return { waUrl: waLink(a.phone, reorderText(business, a.name, session.name, a.usual_units, link)) };
    });
  } catch (e) {
    return fail(e);
  }
}

export async function alertOkAction(alertId: string, result: string): Promise<{ ok?: boolean; error?: string }> {
  const { session, business } = await requireStaff([...ALL]);
  try {
    await withBusiness(business.id, (tx) => ackAlert(tx, alertId, session.userId, result));
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ repartidores (dueño)

export type DriverFormState = { ok?: boolean; error?: string; at?: number; name?: string };

export async function createDriverAction(_prev: DriverFormState, fd: FormData): Promise<DriverFormState> {
  const { business } = await requireStaff([...OWNER]);
  try {
    const name = String(fd.get("name") ?? "");
    await withBusiness(business.id, (tx) => createDriver(tx, business, {
      name, email: String(fd.get("email") ?? ""), phone: String(fd.get("phone") ?? ""), password: String(fd.get("password") ?? ""),
    }));
    refresh();
    return { ok: true, at: Date.now(), name: name.trim() };
  } catch (e) {
    return fail(e);
  }
}

export async function driverActiveAction(driverId: string, active: boolean): Promise<{ released?: number; error?: string }> {
  const { business } = await requireStaff([...OWNER]);
  try {
    const today = localNow(business.timezone).date;
    const released = await withBusiness(business.id, (tx) => setDriverActive(tx, driverId, active, today));
    refresh();
    return { released };
  } catch (e) {
    return fail(e);
  }
}

export async function hoodDriverAction(neighborhoodId: string, driverId: string | null): Promise<{ ok?: boolean; error?: string }> {
  const { business } = await requireStaff([...OWNER]);
  try {
    await withBusiness(business.id, (tx) => setNeighborhoodDriver(tx, neighborhoodId, driverId || null));
    refresh();
    revalidatePath("/panel/colonias");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function assignAction(orderId: string, driverId: string): Promise<{ ok?: boolean; error?: string }> {
  const { session, business } = await requireStaff([...OWNER]);
  try {
    await withBusiness(business.id, (tx) => assignOrder(tx, business, orderId, driverId, session.userId));
    refresh();
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}
