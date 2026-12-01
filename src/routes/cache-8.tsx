import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-8")({
  head: () =>
    meta(
      "Cache 8 — Labo",
      "Démo : seedance-trim-ease.mp4 (480p, RIFE v4 ×4 double passe → 384 i/s, ease cubique court sur la dernière 1/3 s — ralenti ×14 au sommet, ~27 i/s affichées au point mort) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/seedance-trim-ease.mp4"
      reverseSrc="/video/seedance-trim-ease-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°8"
      title="Seedance"
      lede="Le clip Seedance coupé au sommet de la vague (frame 176/265) avec un ease tardif et court : vitesse normale jusqu'à 7,04 s, freinage sur la dernière 1/3 s seulement, sommet effleuré au ralenti fluide (double RIFE 384 i/s), puis le reflux repart — masque calculé sur la frame affichée."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
