import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-6")({
  head: () =>
    meta(
      "Cache 6 — Labo",
      "Démo : debutvidgemini.mp4 (le début de la vidéo Gemini, 4K natif, 24 i/s réelles) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée, lissage spatial + temporel.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/debutvidgemini.mp4"
      reverseSrc="/video/debutvidgemini-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°6"
      title="Rivage"
      lede="Le début de la vidéo Gemini en 4K natif (24 i/s réelles) : l'eau qui monte recouvre puis révèle la titraille, masque calculé sur la frame affichée."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
