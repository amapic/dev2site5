import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { ComputationsSandScene } from "@/components/computations-sand-scene";

export const Route = createFileRoute("/computations")({
  head: () =>
    meta(
      "Computations — Billes & sable",
      "Simulation maison inspirée de Computations de Zhestkov (hommage webGPU de Marco Ludovico Perego aspiré dans public/computations) : blob de billes three.js d'où émerge le mesh site2dev, qui repousse les billes comme du sable.",
    ),
  component: () => <ComputationsSandScene />,
});
