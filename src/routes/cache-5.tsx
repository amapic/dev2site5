import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-5")({
  head: () =>
    meta(
      "Cache 5 — Labo",
      "Démo : la vidéo Dreamina (24 i/s réels, malgré l'entête 60) interpolée ×4 par RIFE vers ~96 i/s — ping-pong, masque lissé, ~48 i/s effectifs à vitesse 0,5.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/gemini-plage-rife.mp4"
      reverseSrc="/video/gemini-plage-rife-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°5"
      speed={0.5}
      title="Marée"
      lede="La vidéo Gemini interpolée ×4 par RIFE (24 → 96 i/s) : à vitesse 0,5, la marée affiche ~48 i/s effectifs — plus de saccades. Compare avec /cache-4."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
