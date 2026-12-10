"use server";

import QRCode from "qrcode";
import { revalidatePath } from "next/cache";
import { DomainError } from "@/core/errors";
import { closeDelivery, failDelivery, markOnTheWay, takeOrder } from "@/core/delivery";
import { listNeighborhoods } from "@/core/business";
import { coveragePhones, resolveCoverage, saveNeighborhood } from "@/core/coverage";
import {
  parseImport, personalLink, registerCustomer, setHabit, waLink, welcomeText, onTheWayText,
} from "@/core/registration";
import { withBusiness } from "@/lib/db";
import { requireStaff } from "@/lib/session";

const ALL = ["owner", "manager", "driver"] as const;
const OWNER = ["owner", "manager"] as const;

function fail(e: unknown): { error: string } {
  if (e instanceof DomainError) return { error: e.message };
  console.error(e);
  return { error: "Algo falló. Intenta de nuevo." };
}

const num = (v: FormDataEntryValue | null) => (v === null || v === "" ? null : Number(v));

export type RegisterState = {
  ok?: boolean; error?: string; existing?: boolean; customerId?: string; name?: string; phone?: string;
  waUrl?: string; labelSvg?: string; at?: number;
};

export async function registerAction(_prev: RegisterState, fd: FormData): Promise<RegisterState> {
  const { session, business } = await requireStaff([...ALL]);
  try {
    return await withBusiness(business.id, async (tx) => {
      const r = await registerCustomer(tx, business, {
        name: String(fd.get("name") ?? ""), phone: String(fd.get("phone") ?? ""),
        neighborhoodId: String(fd.get("neighborhoodId") ?? ""), street: String(fd.get("street") ?? ""),
        extNumber: String(fd.get("extNumber") ?? ""), refs: String(fd.get("refs") ?? ""),
        unitsLent: num(fd.get("unitsLent")) ?? 0, reorderDays: num(fd.get("reorderDays")), usualUnits: num(fd.get("usualUnits")),
        via: session.role === "driver" ? "driver" : "owner", userId: session.userId,
      });
      const link = await personalLink(tx, business, r.customerId, "link");
      const label = await personalLink(tx, business, r.customerId, "label");
      const labelSvg = await QRCode.toString(label, { type: "svg", margin: 1, width: 160, color: { dark: "#14212b" } });
      revalidatePath("/panel/clientes");
      return {
        ok: true, existing: r.existing, customerId: r.customerId, name: r.name, phone: r.phone,
        waUrl: waLink(r.phone, welcomeText(business, r.name, session.name, link)), labelSvg, at: Date.now(),
      };
    });
  } catch (e) {
    return fail(e);
  }
}

/** Nueva liga personal para un cliente (el dueño se la manda por WhatsApp). */
export async function sendLinkAction(customerId: string): Promise<{ waUrl?: string; error?: string }> {
  const { session, business } = await requireStaff([...ALL]);
  try {
    return await withBusiness(business.id, async (tx) => {
      const { rows } = await tx.query("SELECT name, phone FROM customers WHERE id = $1", [customerId]);
      if (!rows[0]) throw new DomainError("not_found", "Cliente no encontrado.");
      const link = await personalLink(tx, business, customerId, "link");
      return { waUrl: waLink(rows[0].phone, welcomeText(business, rows[0].name, session.name, link)) };
    });
  } catch (e) {
    return fail(e);
  }
}

export async function habitStaffAction(customerId: string, reorderDays: number | null, usualUnits: number | null) {
  const { session, business } = await requireStaff([...ALL]);
  try {
    await withBusiness(business.id, (tx) => setHabit(tx, customerId, { reorderDays, usualUnits, by: session.role === "driver" ? "driver" : "owner" }));
    revalidatePath("/panel/clientes");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ reparto

export async function takeAction(orderId: string) {
  const { session, business } = await requireStaff([...ALL]);
  try {
    await withBusiness(business.id, (tx) => takeOrder(tx, business, orderId, session.userId));
    revalidatePath("/repartidor", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function onTheWayAction(orderId: string): Promise<{ waUrl?: string; error?: string }> {
  const { session, business } = await requireStaff([...ALL]);
  try {
    const o = await withBusiness(business.id, (tx) => markOnTheWay(tx, business, orderId, session.userId));
    revalidatePath("/repartidor", "layout");
    revalidatePath("/panel", "layout");
    return { waUrl: waLink(o.customer_phone, onTheWayText(business, o.customer_name, session.name, o.folio)) };
  } catch (e) {
    return fail(e);
  }
}

export async function closeAction(orderId: string, deliveredUnits: number, emptiesReceived: number, cashReceivedCents: number) {
  const { session, business } = await requireStaff([...ALL]);
  try {
    await withBusiness(business.id, (tx) => closeDelivery(tx, business, orderId, session.userId, { deliveredUnits, emptiesReceived, cashReceivedCents }));
    revalidatePath("/repartidor", "layout");
    revalidatePath("/panel", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

export async function failAction(orderId: string, reason: string) {
  const { session, business } = await requireStaff([...ALL]);
  try {
    await withBusiness(business.id, (tx) => failDelivery(tx, business, orderId, session.userId, reason));
    revalidatePath("/repartidor", "layout");
    revalidatePath("/panel", "layout");
    return { ok: true };
  } catch (e) {
    return fail(e);
  }
}

// ------------------------------------------------------------------ colonias (dueño)

export type HoodState = { ok?: boolean; error?: string; at?: number };

export async function saveHoodAction(_prev: HoodState, fd: FormData): Promise<HoodState> {
  const { business } = await requireStaff([...OWNER]);
  try {
    const windows = JSON.parse(String(fd.get("windows") ?? "[]"));
    await withBusiness(business.id, (tx) => saveNeighborhood(tx, business, {
      id: String(fd.get("id") ?? "") || null,
      name: String(fd.get("name") ?? ""), postalCode: String(fd.get("postalCode") ?? ""),
      feeCents: Math.round(Number(fd.get("fee") ?? 0) * 100), active: fd.get("active") !== "off", windows,
    }));
    revalidatePath("/panel/colonias");
    return { ok: true, at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}

export async function coverageNotifyAction(colonia: string): Promise<{ links?: { phone: string; waUrl: string }[]; error?: string }> {
  const { session, business } = await requireStaff([...OWNER]);
  try {
    const phones = await withBusiness(business.id, (tx) => coveragePhones(tx, colonia));
    const base = (process.env.PUBLIC_BASE_URL ?? "").replace(/\/$/, "");
    return {
      links: phones.map((p) => ({
        phone: p.phone,
        waUrl: waLink(p.phone, `Hola${p.name ? " " + p.name.split(" ")[0] : ""}, soy ${session.name.split(" ")[0]} de ${business.name}. ` +
          `¡Ya entregamos en ${colonia}! Pide tu garrafón aquí: ${base}/c/${business.slug}`),
      })),
    };
  } catch (e) {
    return fail(e);
  }
}

export async function dismissCoverageAction(colonia: string) {
  const { business } = await requireStaff([...OWNER]);
  await withBusiness(business.id, (tx) => resolveCoverage(tx, colonia));
  revalidatePath("/panel/colonias");
}

// ------------------------------------------------------------------ importación (dueño)

export type ImportState = { error?: string; results?: { line: number; name: string; status: "nuevo" | "ya existía" | "error"; message?: string }[] };

export async function importAction(_prev: ImportState, fd: FormData): Promise<ImportState> {
  const { session, business } = await requireStaff([...OWNER]);
  const rows = parseImport(String(fd.get("text") ?? ""));
  if (rows.length === 0) return { error: "Pega al menos una línea con nombre, teléfono y colonia." };
  if (rows.length > 300) return { error: "Máximo 300 clientes por vez." };
  const hoods = await withBusiness(business.id, (tx) => listNeighborhoods(tx));
  const byName = new Map(hoods.map((h) => [h.name.toLowerCase(), h.id]));
  const results: NonNullable<ImportState["results"]> = [];
  for (const r of rows) {
    try {
      const hoodId = byName.get(r.colonia.toLowerCase());
      if (!hoodId) throw new DomainError("no_coverage", `No tienes la colonia "${r.colonia}". Dala de alta primero.`);
      const res = await withBusiness(business.id, (tx) => registerCustomer(tx, business, {
        name: r.name, phone: r.phone, neighborhoodId: hoodId, street: r.street, extNumber: r.ext, unitsLent: r.lent,
        via: "import", userId: session.userId,
      }));
      results.push({ line: r.line, name: res.name, status: res.existing ? "ya existía" : "nuevo" });
    } catch (e) {
      results.push({ line: r.line, name: r.name || "(sin nombre)", status: "error", message: fail(e).error });
    }
  }
  revalidatePath("/panel/clientes");
  return { results };
}

// ------------------------------------------------------------------ datos del negocio (dueño)

export async function saveBusinessAction(_prev: HoodState, fd: FormData): Promise<HoodState> {
  const { business } = await requireStaff([...OWNER]);
  try {
    const { updateBusinessProfile } = await import("@/core/business");
    await withBusiness(business.id, (tx) => updateBusinessProfile(tx, business.id, {
      name: String(fd.get("name") ?? ""), tagline: String(fd.get("tagline") ?? ""), phone: String(fd.get("phone") ?? ""),
      whatsapp: String(fd.get("whatsapp") ?? ""), primaryColor: String(fd.get("color") ?? ""), logoUrl: String(fd.get("logoUrl") ?? ""),
    }));
    revalidatePath("/", "layout");
    return { ok: true, at: Date.now() };
  } catch (e) {
    return fail(e);
  }
}
