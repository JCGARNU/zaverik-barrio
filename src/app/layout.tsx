import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zaverik Barrio",
  description: "Pedidos y entregas para comercios de barrio",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b6bcb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}</body>
    </html>
  );
}
