import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Samjha · say your loan back before you sign it",
    short_name: "Samjha",
    description: "Voice-first loan teach-back in Hindi, Bhojpuri and Maithili.",
    start_url: "/",
    display: "standalone",
    orientation: "portrait",
    background_color: "#fff6ec",
    theme_color: "#fff6ec",
    lang: "hi",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
