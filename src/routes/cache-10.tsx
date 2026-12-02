import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-10")({
  head: () =>
    meta(
      "Cache 10 — Labo",
      "Démo : 15097823-uhd_3840_2160_60fps.mp4 (stock 4K natif, 59,94 i/s, 7,9 s, utilisée telle quelle) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée, lissage spatial + temporel.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/15097823-uhd_3840_2160_60fps.mp4"
      reverseSrc="/video/15097823-uhd_3840_2160_60fps-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°10"
      title="Écume"
      lede="Une vague de stock en 4K natif à 59,94 i/s, utilisée sans retouche : l'eau monte et recouvre la titraille puis la révèle au reflux — masque calculé sur la frame affichée."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
