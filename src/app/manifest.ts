import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "SunwayFinder",
    short_name: "SunwayFinder",
    description: "SunwayFinder lost and found",
    start_url: "/",
    display: "browser",
    background_color: "#FFF6E3",
    theme_color: "#FFF6E3",
    icons: [
      { src: "/brand/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/brand/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/brand/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
