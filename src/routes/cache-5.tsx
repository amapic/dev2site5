import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-5")({
  head: () =>
    meta(
      "Cache 5 — Labo",
      "Démo : la vidéo Dreamina/Gemini (60 i/s, netteté native 2-3× supérieure) en fond, ping-pong ×2, masque lissé (flou + moyenne glissante), A/B contre /cache-4.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/gemini-plage.mp4"
      reverseSrc="/video/gemini-plage-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°5"
      speed={0.5}
      title="Marée"
      lede="La vidéo Gemini (60 i/s, nette d'origine) en ping-pong : compare avec /cache-4 — même masque lissé, modèle générateur différent."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
