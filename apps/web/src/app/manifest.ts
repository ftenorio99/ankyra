import type { MetadataRoute } from "next";
import { BRAND_BACKGROUND } from "./brand";

/** Manifesto do PWA (RF-62). Os ícones são os PNGs do pacote de marca, em `public/icons/`. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ankyra",
    short_name: "Ankyra",
    description: "Apoio à decisão para a Carteira Âncora.",
    lang: "pt-BR",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: BRAND_BACKGROUND,
    theme_color: BRAND_BACKGROUND,
    icons: [
      {
        src: "/icons/ankyra-icone-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/ankyra-icone-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/ankyra-icone-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
