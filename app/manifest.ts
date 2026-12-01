import type { MetadataRoute } from "next";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "MedBook Zimbabwe",
    short_name: "MedBook",
    start_url: "/",
    display: "browser",
    background_color: "#F7F6F0",
    theme_color: "#103D35",
    icons: [192, 512].map((size) => ({
      src: `/brand/icon-${size}.png`,
      sizes: `${size}x${size}`,
      type: "image/png",
    })),
  };
}
