import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-7")({
  head: () =>
    meta(
      "Cache 7 — Labo",
      "Démo : sortie_pasmal.mp4 réparée (sortie_pasmal-complet.mp4 — l'original portait 6 s d'images à timestamps négatifs, invisibles des lecteurs ; remux avec timestamps remis à zéro : 10 s complètes) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/sortie_pasmal-complet.mp4"
      reverseSrc="/video/sortie_pasmal-complet-reverse.mp4"
      eyebrow="Labo — démo / Cache vidéo n°7"
      title="Ressac"
      lede="La vidéo réparée (10 s au lieu de 4) : la vague monte, recouvre la titraille puis la révèle au reflux — masque calculé sur la frame affichée."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
