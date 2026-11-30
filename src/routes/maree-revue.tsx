import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";

export const Route = createFileRoute("/maree-revue")({
  head: () =>
    meta(
      "La Marée — Revue des brouillons",
      "Banc de revue : les cinq brouillons vidéo générés par IA (Seedance, 480p, 5 s) pour le site « La Marée ». Tous partent de la même dernière frame du clip 1 — c'est l'ancrage de la continuité entre scènes.",
    ),
  component: MareeRevuePage,
});

/* ------------------------------------------------------------------ */
/* ATELIER « LA MARÉE » (/maree) — revue des brouillons vidéo.         */
/* Cinq clips générés par generate_video.py (seedance-2.0-mini, 480p,  */
/* 5 s, sans audio). Le clip 1 est généré en texte→vidéo ; sa dernière */
/* frame (extraite par ffmpeg, publiée sur un hébergeur public) sert  */
/* de première image aux quatre autres : c'est ainsi qu'on obtient    */
/* des scènes différentes (horizon, cabine, sable, nuit) qui restent  */
/* la MÊME plage. Le visiteur bifurquera vers l'un d'eux selon son    */
/* choix — la page de production remplacera les brouillons par les    */
/* rendus définitifs, même mécanique.                                 */
/* ------------------------------------------------------------------ */

const CLIPS = [
  {
    fichier: "/video/drafts/clip1-transat.mp4",
    titre: "Clip 1 — Le transat",
    role: "Scène d'ouverture. Panoramique latéral sur la plage à l'heure dorée ; la caméra glisse et découvre la chaise en bois. C'est de la dernière frame de ce clip que partent les quatre autres.",
    prompt:
      "Panoramique latéral, plage heure dorée, vagues au premier plan, chaise en bois patinée sur le sable mouillé.",
  },
  {
    fichier: "/video/drafts/clip2-horizon.mp4",
    titre: "Clip 2 — Vers l'horizon",
    role: "Bifurcation A : le visiteur regarde la mer. La caméra pousse vers l'horizon — l'épargne de long terme, ce qui vient après.",
    prompt:
      "Image-to-video depuis la dernière frame du clip 1 : la caméra avance vers l'horizon, le transat sort du cadre.",
  },
  {
    fichier: "/video/drafts/clip3-cabine.mp4",
    titre: "Clip 3 — La cabine",
    role: "Bifurcation B (variante panoramique) : le panoramique continue et découvre la cabine de plage — « ce qui reste quand l'eau se retire ».",
    prompt:
      "Image-to-video depuis la dernière frame du clip 1 : le panoramique continue et révèle une cabine en bois, volets bleus délavés.",
  },
  {
    fichier: "/video/drafts/clip4-sable.mp4",
    titre: "Clip 4 — Vers le sable",
    role: "Bifurcation B : le visiteur regarde sous ses pieds. La caméra s'incline vers le sable mouillé — l'épargne de court terme, ce qui est là maintenant.",
    prompt:
      "Image-to-video depuis la dernière frame du clip 1 : la caméra s'incline vers le sable, l'eau lave galets et coquillages.",
  },
  {
    fichier: "/video/drafts/clip5-nuit.mp4",
    titre: "Clip 5 — La nuit",
    role: "Scène de clôture : la même plage la nuit, pleine lune sur la mer — « et la nuit, nous veillons ». Même ancre que les bifurcations.",
    prompt:
      "Image-to-video depuis la dernière frame du clip 1 : la scène bascule dans la nuit bleue, pleine lune, vagues argentées, transat en silhouette.",
  },
];

function MareeRevuePage() {
  return (
    <div className="maree-page">
      <header className="maree-header">
        <h1>La Marée — brouillons vidéo</h1>
        <p>
          Cinq clips de test générés par IA (Seedance 2.0 Mini, 480p, 5 s, sans audio, environ
          0,05&nbsp;$ pièce). Le clip&nbsp;1 ouvre la scène ; sa <strong>dernière frame</strong>{" "}
          sert de première image aux quatre suivants — c'est l'ancrage qui garantit que l'horizon,
          la cabine, le sable et la nuit restent la même plage. Les rendus définitifs suivront la
          même chaîne, en 1080p.
        </p>
      </header>
      <div className="maree-grille">
        {CLIPS.map((clip) => (
          <figure key={clip.fichier} className="maree-carte">
            <video src={clip.fichier} controls loop muted playsInline preload="metadata" />
            <figcaption>
              <h2>{clip.titre}</h2>
              <p>{clip.role}</p>
              <p className="maree-prompt">
                <em>Prompt :</em> {clip.prompt}
              </p>
            </figcaption>
          </figure>
        ))}
      </div>
    </div>
  );
}
