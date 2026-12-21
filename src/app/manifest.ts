import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Kuncolim",
    short_name: "Kuncolim",
    description: "Everything you need, right at your campus.",
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#ffdc32",
    icons: [{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }],
  };
}
