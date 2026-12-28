import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { RefletScene } from "@/components/reflet-scene";

export const Route = createFileRoute("/reflet")({
  head: () =>
    meta(
      "Reflet — Labo",
      "Texte 3D émissif posé sur un sol miroir à peine réfléchissant, scène quasi noire, Unreal Bloom — budget plafonné à 30 fps.",
    ),
  component: () => <RefletScene />,
});
