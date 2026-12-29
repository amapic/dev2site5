import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-11")({
  head: () =>
    meta(
      "Cache 11 — Labo",
      "Démo : plage-paisible-ghibli.mp4 (généré par IA à partir de la plage aux teintes de Ghibli, 832×480, 32 i/s, 3,3 s) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/plage-paisible-ghibli.mp4"
      reverseSrc="/video/plage-paisible-ghibli-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°11"
      title="Plage paisible"
      lede="Une plage aux teintes de Ghibli née d'une génération IA (première et dernière frame fournies), la vague monte et recule en ping-pong — masque eau/sable calculé sur la frame affichée."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
