import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "NeVAS AI — Preventive Wellness & DecisionOS",
    short_name: "NeVAS AI",
    description:
      "Dual-mode Preventive Health, Care Protection & Cost-Calibrated Risk Decisioning Engine.",
    start_url: "/",
    display: "standalone",
    background_color: "#020617",
    theme_color: "#020617",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}