import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { hashPassword, SESSION_COOKIE, signSession, verifyPassword } from "@/lib/auth";
import { withPublic } from "@/lib/db";
import { COOKIE_OPTS } from "@/lib/http";

// Hash ficticio para igualar el tiempo de respuesta cuando el correo no existe.
const DUMMY = hashPassword("zaverik-dummy");

async function login(formData: FormData) {
  "use server";
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const user = await withPublic(async (tx) => (await tx.query("SELECT * FROM auth_find_user($1)", [email])).rows[0]);
  const ok = verifyPassword(password, user?.password_hash ?? DUMMY) && !!user;
  if (!ok) redirect("/panel/login?error=1");
  (await cookies()).set(SESSION_COOKIE, signSession({ userId: user.id, businessId: user.business_id, role: user.role, name: user.name }),
    { ...COOKIE_OPTS, maxAge: 60 * 60 * 24 * 14 });
  redirect(user.role === "driver" ? "/panel/login?error=driver" : "/panel");
}

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return (
    <main className="wrap">
      <h1>Panel del negocio</h1>
      <p className="muted">Zaverik Barrio</p>
      {error === "1" && <div className="alert bad">Correo o contraseña incorrectos.</div>}
      {error === "driver" && <div className="alert">La vista del repartidor llega en el siguiente hito.</div>}
      <form action={login} className="card">
        <label htmlFor="e">Correo</label>
        <input id="e" name="email" type="email" autoComplete="username" required />
        <label htmlFor="p">Contraseña</label>
        <input id="p" name="password" type="password" autoComplete="current-password" required />
        <div style={{ marginTop: 16 }}><button className="btn" type="submit">Entrar</button></div>
      </form>
      <p className="small muted">Demo: dueno@aguaclara.demo · demo1234</p>
    </main>
  );
}
