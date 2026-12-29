import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-12")({
  head: () =>
    meta(
      "Cache 12 — Labo",
      "Démo : plage-ghibli-64fps-minterp.mp4 (la plage paisible générée par IA, interpolée 32 -> 64 i/s par minterpolate optimisé aobmc/bidir/vsbmc — comparaison qualité avec la piste RIFE) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/plage-ghibli-64fps-minterp.mp4"
      reverseSrc="/video/plage-ghibli-64fps-minterp-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°12"
      title="Plage paisible, 64 i/s"
      lede="La même plage aux teintes de Ghibli, portée à 64 images par seconde par interpolation minterpolate optimisée (blocs adaptatifs, estimation bidirectionnelle) — pour comparer à l'œil avec la version RIFE, la vague monte et recule en ping-pong."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
