// Identidad visual: logo de gota y la ilustración de cliente satisfecha (SVG propios, sin fotos de terceros).

export function BrandMark({ size = 44, color = "#0b6bcb", onDark = false }: { size?: number; color?: string; onDark?: boolean }) {
  const drop = onDark ? "#ffffff" : color;
  const wave = onDark ? color : "#ffffff";
  return (
    <svg width={size} height={size} viewBox="0 0 48 48" role="img" aria-label="Logo">
      <rect width="48" height="48" rx="14" fill={onDark ? "rgba(255,255,255,0.16)" : `${color}14`} />
      <path d="M24 7c6.5 8.2 12 14.6 12 21.2A12 12 0 0 1 12 28.2C12 21.6 17.5 15.2 24 7z" fill={drop} />
      <path d="M15.6 30.5c3.2-2.4 6-2.4 8.4 0s5.2 2.4 8.4 0" fill="none" stroke={wave} strokeWidth="2.4" strokeLinecap="round" />
      <circle cx="19.5" cy="23" r="2.2" fill={wave} opacity="0.7" />
    </svg>
  );
}

/** Logo del comercio: su imagen si la subió, si no la gota con su color. */
export function BusinessLogo({ logoUrl, color, size = 52 }: { logoUrl: string | null; color: string; size?: number }) {
  if (logoUrl) return <img src={logoUrl} alt="" width={size} height={size} style={{ borderRadius: 14, background: "#fff" }} />;
  return <BrandMark size={size} color={color} onDark />;
}

export function Wordmark({ dark = false }: { dark?: boolean }) {
  return (
    <span className="wordmark" style={{ color: dark ? "#fff" : "var(--ink)" }}>
      <BrandMark size={34} color="#0b6bcb" onDark={dark} />
      <span><b>ZAVERIK</b> Purificadora</span>
    </span>
  );
}

/** Ilustración: clienta feliz con su garrafón recién entregado. */
export function HappyCustomer({ size = 220, accent = "#0b6bcb", label = "Clienta feliz recibiendo su garrafón" }: { size?: number; accent?: string; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 320 320" role="img" aria-label={label} style={{ display: "block", maxWidth: "100%", height: "auto", margin: "0 auto" }}>
      <defs>
        <linearGradient id="hc-water" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#bfe3ff" />
          <stop offset="1" stopColor="#6fbaf5" />
        </linearGradient>
      </defs>
      <circle cx="160" cy="168" r="140" fill={accent} opacity="0.12" />
      <circle cx="160" cy="168" r="104" fill="#ffffff" opacity="0.55" />
      {/* destellos */}
      <path d="M58 92l5 11 11 5-11 5-5 11-5-11-11-5 11-5z" fill="#ffc94d" />
      <path d="M262 70l3.5 8 8 3.5-8 3.5-3.5 8-3.5-8-8-3.5 8-3.5z" fill="#ffc94d" />
      <circle cx="276" cy="140" r="5" fill={accent} opacity="0.5" />
      {/* cabello atrás */}
      <path d="M96 128c-6-46 26-78 64-78s70 30 64 76c-2 22 6 44 2 70l-132 2c-6-24 4-46 2-70z" fill="#2b1d16" />
      {/* cuerpo */}
      <path d="M70 320c0-62 38-100 90-100s90 38 90 100z" fill="#f07b57" />
      <path d="M128 222c8 14 20 20 32 20s24-6 32-20" fill="none" stroke="#d8603e" strokeWidth="4" strokeLinecap="round" />
      {/* cuello y cara */}
      <rect x="144" y="186" width="32" height="40" rx="14" fill="#b97a57" />
      <ellipse cx="160" cy="140" rx="54" ry="60" fill="#c98d6b" />
      {/* fleco */}
      <path d="M106 128c4-38 30-56 58-56 26 0 46 16 50 44-22-4-44-16-56-30-10 20-30 34-52 42z" fill="#2b1d16" />
      {/* aretes */}
      <circle cx="106" cy="160" r="5" fill="#ffc94d" />
      <circle cx="214" cy="160" r="5" fill="#ffc94d" />
      {/* ojos felices, mejillas, sonrisa */}
      <path d="M130 142q9-9 18 0" fill="none" stroke="#2b1d16" strokeWidth="5" strokeLinecap="round" />
      <path d="M172 142q9-9 18 0" fill="none" stroke="#2b1d16" strokeWidth="5" strokeLinecap="round" />
      <ellipse cx="126" cy="164" rx="10" ry="6" fill="#e8806a" opacity="0.55" />
      <ellipse cx="194" cy="164" rx="10" ry="6" fill="#e8806a" opacity="0.55" />
      <path d="M140 168q20 22 40 0z" fill="#7a2e22" />
      <path d="M146 170q14 6 28 0" fill="none" stroke="#ffffff" strokeWidth="4" strokeLinecap="round" />
      {/* garrafón */}
      <g transform="translate(176 196) rotate(-8)">
        <rect x="22" y="0" width="28" height="16" rx="5" fill={accent} />
        <rect x="16" y="14" width="40" height="14" rx="6" fill="#d9eefc" />
        <path d="M6 30h60c6 0 10 4 10 10v76c0 8-6 14-14 14H10c-8 0-14-6-14-14V40c0-6 4-10 10-10z" fill="url(#hc-water)" stroke="#ffffff" strokeWidth="4" />
        <path d="M0 64h72M0 96h72" stroke="#ffffff" strokeWidth="4" opacity="0.7" />
        <path d="M14 44v58" stroke="#ffffff" strokeWidth="6" strokeLinecap="round" opacity="0.8" />
      </g>
      {/* brazo que abraza el garrafón */}
      <path d="M118 262c22 18 54 22 84 8" fill="none" stroke="#c98d6b" strokeWidth="22" strokeLinecap="round" />
      <circle cx="206" cy="268" r="13" fill="#c98d6b" />
    </svg>
  );
}

/** Ilustración: repartidor con su camioneta (para la vista del repartidor). */
export function DeliveryScene({ size = 200, accent = "#0b6bcb" }: { size?: number; accent?: string }) {
  return (
    <svg width={size} height={size * 0.6} viewBox="0 0 300 180" role="img" aria-label="Camioneta de reparto con garrafones" style={{ display: "block", maxWidth: "100%", height: "auto", margin: "0 auto" }}>
      <ellipse cx="150" cy="160" rx="140" ry="12" fill="#000" opacity="0.08" />
      <rect x="20" y="60" width="160" height="80" rx="12" fill="#e6eff8" />
      <path d="M180 80h50l34 30v30H180z" fill="#e6eff8" />
      <path d="M192 88h34l24 22h-58z" fill="#cfe7fb" />
      <rect x="20" y="112" width="244" height="12" fill={accent} />
      {[40, 78, 116].map((x) => (
        <g key={x}>
          <rect x={x + 8} y="66" width="14" height="8" rx="3" fill={accent} />
          <rect x={x} y="74" width="30" height="36" rx="8" fill="#9fd2fb" stroke="#fff" strokeWidth="3" />
        </g>
      ))}
      <circle cx="70" cy="144" r="18" fill="#22303b" /><circle cx="70" cy="144" r="7" fill="#cfd8df" />
      <circle cx="226" cy="144" r="18" fill="#22303b" /><circle cx="226" cy="144" r="7" fill="#cfd8df" />
      <path d="M248 40l4 9 9 4-9 4-4 9-4-9-9-4 9-4z" fill="#ffc94d" />
    </svg>
  );
}

const PATHS: Record<string, string> = {
  pin: "M12 21s-7-6.2-7-11a7 7 0 0 1 14 0c0 4.8-7 11-7 11zM12 12.5a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  clock: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2",
  cash: "M3 7h18v10H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM6 10v4M18 10v4",
  whats: "M21 12a9 9 0 0 1-13.4 7.9L3 21l1.2-4.4A9 9 0 1 1 21 12z",
  check: "M5 12l5 5L20 7",
  user: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c1.5-4 4.5-6 8-6s6.5 2 8 6",
  truck: "M3 6h11v10H3zM14 9h4l3 3v4h-7M7 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4zM17 19a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  calendar: "M4 6h16v14H4zM4 10h16M8 3v4M16 3v4",
  qr: "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 14h2v2h-2zM14 18h2v2h-2zM18 18h2v2h-2z",
  plus: "M12 5v14M5 12h14",
  bottle: "M9 3h6v3l2 3v11a1 1 0 0 1-1 1H8a1 1 0 0 1-1-1V9l2-3z",
  bell: "M6 16V11a6 6 0 0 1 12 0v5l2 2H4zM10 21h4",
  list: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01",
  chart: "M4 20V10M10 20V4M16 20v-7M22 20H2",
  team: "M9 11a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM2 20c1-3.5 3.8-5 7-5s6 1.5 7 5M16 4.5a3.5 3.5 0 0 1 0 6.5M18 15c2 .6 3.4 2.2 4 5",
  inbox: "M3 13h5l1.5 3h5l1.5-3h5M5 5h14l2 8v6H3v-6z",
  gear: "M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z",
  back: "M15 6l-6 6 6 6",
};

export function Icon({ name, size = 18, label }: { name: keyof typeof PATHS | string; size?: number; label?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"
      strokeLinejoin="round" role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}
      style={{ flex: "0 0 auto" }}>
      <path d={PATHS[name] ?? ""} />
    </svg>
  );
}

/**
 * Fotos de agua (Unsplash, licencia libre para uso comercial):
 * - portada: agua salpicando en el vaso (photo-1602904761432-f9ad96133982), portada e inicio de sesión.
 * - cliente: vaso de agua a contraluz (photo-1549372691-289fcc650e4e), vista del cliente.
 */
const PHOTOS = {
  portada: { src: "/agua-portada.webp", alt: "Agua fresca salpicando en un vaso" },
  cliente: { src: "/agua-cliente.webp", alt: "Vaso de agua purificada" },
} as const;

export function CustomerPhoto({ size = 170, caption, photo = "portada" }: { size?: number; caption?: string; photo?: keyof typeof PHOTOS }) {
  const { src, alt } = PHOTOS[photo];
  return (
    <figure className="cust-photo" style={{ width: size }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={src} alt={alt} width={size} height={size} loading="eager" />
      {caption && <figcaption><span aria-hidden="true">★★★★★</span> {caption}</figcaption>}
    </figure>
  );
}
