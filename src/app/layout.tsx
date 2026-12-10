import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Zaverik Purificadora",
  description: "Pide tu garrafón desde el celular y recíbelo en tu puerta",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#0b6bcb" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="es-MX">
      <body>{children}</body>
    </html>
  );
}
