import Link from "next/link";
import { DeliveryScene, HappyCustomer, Icon, Wordmark } from "@/components/brand";

export default function Home() {
  return (
    <main>
      <section className="landing-hero">
        <div className="wrap">
          <Wordmark dark />
          <h1>Agua a la puerta, sin llamadas ni libretas.</h1>
          <p style={{ opacity: 0.9, margin: 0 }}>Tus clientes piden desde el celular, tú ves todo en tu calendario y tu repartidor sabe a dónde ir.</p>
          <div className="hero-body">
            <div className="hero-copy small" style={{ opacity: 0.85 }}>Demo con datos ficticios</div>
            <div className="hero-art" aria-hidden="true"><HappyCustomer size={200} accent="#ffffff" /></div>
          </div>
        </div>
      </section>
      <div className="wrap stack lift">
        <div className="landing-grid">
          <Link className="role-card" href="/c/agua-clara?src=qr">
            <span className="ic"><Icon name="bottle" size={24} /></span>
            <span><strong>Soy cliente</strong><br /><span className="small muted">Pide tu garrafón en Purificadora Agua Clara</span></span>
          </Link>
          <Link className="role-card" href="/panel">
            <span className="ic"><Icon name="calendar" size={24} /></span>
            <span><strong>Soy el dueño</strong><br /><span className="small muted">dueno@aguaclara.demo · demo1234</span></span>
          </Link>
          <Link className="role-card" href="/panel/login">
            <span className="ic"><Icon name="truck" size={24} /></span>
            <span><strong>Soy repartidor</strong><br /><span className="small muted">pedro@aguaclara.demo · demo1234</span></span>
          </Link>
        </div>
        <div className="card center">
          <DeliveryScene size={260} />
          <p className="muted small" style={{ marginBottom: 0 }}>Segundo comercio de prueba: <Link href="/c/manantial">Manantial del Valle</Link></p>
        </div>
        <p className="center small muted">Por <b>Zaverik</b></p>
      </div>
    </main>
  );
}
