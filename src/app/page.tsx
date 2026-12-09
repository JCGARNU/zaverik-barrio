import Link from "next/link";

export default function Home() {
  return (
    <main className="wrap stack">
      <h1>Zaverik Barrio · Demo</h1>
      <p className="muted">Entorno de demostración con datos ficticios.</p>
      <div className="card stack">
        <h2>Cliente</h2>
        <Link className="btn" href="/c/agua-clara?src=qr">Abrir Purificadora Agua Clara (como si escanearas el QR)</Link>
        <Link className="btn secondary" href="/c/manantial">Abrir Manantial del Valle (segundo comercio)</Link>
      </div>
      <div className="card stack">
        <h2>Dueño</h2>
        <Link className="btn secondary" href="/panel">Entrar al panel</Link>
        <p className="small muted">dueno@aguaclara.demo · demo1234</p>
      </div>
    </main>
  );
}
