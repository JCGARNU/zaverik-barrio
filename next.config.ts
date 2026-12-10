import type { NextConfig } from "next";

const SEPOMEX = ["./data/sepomex/**/*"];

const nextConfig: NextConfig = {
  serverExternalPackages: ["pg"],
  // Catálogo de colonias (SEPOMEX) que se lee del disco en el servidor.
  outputFileTracingIncludes: {
    "/api/cp/[cp]": SEPOMEX,
    "/panel/colonias": SEPOMEX,
  },
};

export default nextConfig;
