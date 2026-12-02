import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { CacheMaskScene } from "@/components/cache-scene";

export const Route = createFileRoute("/cache-9")({
  head: () =>
    meta(
      "Cache 9 — Labo",
      "Démo : concat-pasmal-vibe-suite-esrgan.mp4 (31,8 s — VsfYiDfXWKKyIO0_XpqsYg.mp4 + pasmal_curisuement.mp4 raccordés à la frame exacte, puis Seedance 2_5 Flash « la vague reflue vers tout en haut » en prolongement, jonction vérifiée par analyse de frames ; Real-ESRGAN ×4 puis retour 720p sur les deux sens) en fond, ping-pong ×2, masque eau/sable calculé sur la frame affichée.",
    ),
  component: () => (
    <CacheMaskScene
      forwardSrc="/video/concat-pasmal-vibe-suite-esrgan.mp4"
      reverseSrc="/video/concat-pasmal-vibe-suite-reverse-esrgan.mp4"
      eyebrow="Labo — démo / Cache vidéo n°9"
      title="Ressac étendu"
      lede="La vague en trois plans : le montage initial, sa suite exacte (raccord à la dernière frame, vérifié par comparaison de frames) et le prolongement Seedance où l'eau reflue vers le large — masque calculé sur la frame affichée."
      softness={20}
      spatialBlur={2}
      temporalSmooth={0.35}
    />
  ),
});
