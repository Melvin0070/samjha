import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Samjha · say your loan back before you sign it",
    short_name: "Samjha",
    description: "Voice-first loan teach-back in Hindi, Bhojpuri and Maithili.",
    start_url: "/demo",
    display: "standalone",
    orientation: "portrait",
    background_color: "#f5f5f2",
    theme_color: "#f5f5f2",
    lang: "hi",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
