import type { MetadataRoute } from "next";

/** Permite "Agregar a pantalla de inicio" y abrirla como app, sin barra del navegador. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Mis gastos",
    short_name: "Gastos",
    start_url: "/",
    display: "standalone",
    background_color: "#eef1f4",
    theme_color: "#1f6f5c",
    lang: "es-MX",
    icons: [{ src: "/icon.svg", sizes: "any", type: "image/svg+xml", purpose: "any" }],
  };
}
