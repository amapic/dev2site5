import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-13")({
  head: () =>
    meta(
      "Cache 13 — Labo",
      "Démo : tmpjv-tmstl-32fps.mp4 (1536×1024, interpolée 24 -> 32 i/s par RIFE v4.6, ratio 4/3 exact — 241 frames -> 321 sur la grille 32 i/s) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/tmpjv-tmstl-32fps.mp4"
      reverseSrc="/video/tmpjv-tmstl-32fps-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°13"
      title="32 i/s, réseau de neurones"
      lede="Une vidéo source à 24 i/s portée à exactement 32 i/s par RIFE : chaque frame manquante est synthétisée par le réseau (ratio 4/3, 241 frames redécomposées en 321), pas par recopie ni par blocs — la cadence est celle du seuil de perception humaine, sans saccade."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
