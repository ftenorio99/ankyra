import type { MetadataRoute } from "next";
import { BRAND_BACKGROUND } from "./brand";

/** Manifesto do PWA (RF-62). Os ícones vêm de `icon.tsx`, gerados por ImageResponse. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Âncora",
    short_name: "Âncora",
    description: "Apoio à decisão para a Carteira Âncora.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: BRAND_BACKGROUND,
    theme_color: BRAND_BACKGROUND,
    icons: [
      { src: "/icon/192", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icon/512", sizes: "512x512", type: "image/png", purpose: "any" },
      {
        src: "/icon/maskable",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
