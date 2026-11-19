import type { MetadataRoute } from "next";

// Installability shell (Chunk 1). Icons generated from the customer brand
// asset into public/icons. Screenshots + shortcuts land in Chunk 4.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Waha Driver — سائق واحة",
    short_name: "Waha Driver",
    description: "Daily delivery tasks — مهام التوصيل اليومية",
    start_url: "/",
    display: "standalone",
    dir: "rtl",
    lang: "ar",
    background_color: "#ffffff",
    theme_color: "#ffffff",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
