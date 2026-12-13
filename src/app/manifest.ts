import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Samjha · say your loan back before you sign it",
    short_name: "Samjha",
    description: "Voice-first loan teach-back in Hindi, Bhojpuri and Maithili.",
    start_url: "/demo",
    display: "standalone",
    orientation: "portrait",
    background_color: "#0d0d0d",
    theme_color: "#0d0d0d",
    lang: "hi",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
