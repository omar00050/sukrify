import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Sukrify — سُكريفاي",
    short_name: "Sukrify",
    description:
      "تتبّع قراءات سكر الدم، افهم الاتجاهات، وشارك ملفاً واضحاً مع طبيبك. Log blood glucose readings, track trends, and share a clear profile with your doctor.",
    start_url: "/dashboard",
    scope: "/",
    display: "standalone",
    background_color: "#F7FAFF",
    theme_color: "#03276D",
    lang: "ar",
    dir: "rtl",
    orientation: "portrait-primary",
    categories: ["medical", "health", "lifestyle"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/maskable-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
    shortcuts: [
      {
        name: "Dashboard",
        short_name: "Profiles",
        url: "/dashboard",
        icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }],
      },
    ],
  };
}
