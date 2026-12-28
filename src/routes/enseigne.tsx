import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { EnseigneScene } from "@/components/enseigne-scene";

export const Route = createFileRoute("/enseigne")({
  head: () =>
    meta(
      "Enseigne — dev2site",
      "Le panneau publicitaire néon de dev2site : couloir de textes lumineux à bloom et reflets sur sol noir, cinématique pilotée au scroll — l'activité et la philosophie de l'atelier en une défile.",
    ),
  component: () => <EnseigneScene />,
});
