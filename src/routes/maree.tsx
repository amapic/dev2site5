import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { meta } from "@/components/portfolio";
import { prefersReducedMotion } from "@/hooks/use-smooth-scroll";

export const Route = createFileRoute("/maree")({
  head: () =>
    meta(
      "La Marée",
      "Une épargne qui monte et descend avec vous. Cinq scènes vidéo pilotées au scroll : le titre sous la marée, la cabine, les témoignages, une bifurcation horizon ou sable, puis la nuit — et le contact.",
    ),
  component: MareePage,
});

/* ------------------------------------------------------------------ */
/* « LA MARÉE » (/maree) — le site, scène par scène.                   */
/*                                                                     */
/* Chaque scène est une piste de scroll (hauteur = pages × 100vh) avec */
/* une vidéo posée en sticky plein écran. La vidéo est EN PAUSE : le   */
/* scroll donne une cible (progress 0..1 dans la piste) et la vidéo    */
/* SUIT cette cible par une poursuite amortie — inertie au départ,     */
/* aucun dépassement, vitesse bornée à sa vitesse de lecture réelle    */
/* (même mécanique validée sur /eau).                                  */
/*                                                                     */
/* Les clips sont des brouillons IA (drafts/, 480p, 5 s, 24 i/s)       */
/* chaînés par dernière frame : les rendus définitifs 1080p            */
/* remplaceront simplement les fichiers, sans toucher au code.         */
/*                                                                     */
/* BIFURCATION : à l'entrée de la scène 4, le scroll se verrouille et  */
/* deux choix s'affichent — « Regarder l'horizon » (épargne de long    */
/* terme, clip2) ou « Regarder le sable » (court terme, clip4). Le     */
/* choix remplace la source de la vidéo de la scène ; les deux         */
/* chemins repartent ensuite vers la même scène de nuit.               */
/*                                                                     */
/* prefers-reduced-motion : pas de pilotage, les vidéos restent sur    */
/* leur première image, les textes sont affichés, la page défile.      */
/* ------------------------------------------------------------------ */

const SEQ_FPS = 24; // les brouillons Seedance tournent à 24 i/s réelles

// Poursuite amortie (paramètres validés sur /eau).
const FOLLOW_GAIN = 0.01; // accélération : fraction de l'écart convertie en vitesse par tick
const FOLLOW_DRAG = 0.84; // frottement par tick ; avec ce gain, jamais de dépassement
const SETTLE_EPSILON = 0.0005; // immobile sous cet écart (fraction de durée)
const MAX_PLAYBACK = 1; // jamais plus vite que la lecture normale

const CLIP = {
  transat: "/video/drafts/clip1-transat.mp4",
  horizon: "/video/drafts/clip2-horizon.mp4",
  cabine: "/video/drafts/clip3-cabine.mp4",
  sable: "/video/drafts/clip4-sable.mp4",
  nuit: "/video/drafts/clip5-nuit.mp4",
};

type Choix = "horizon" | "sable" | null;

// Une scène = une piste de scroll + une vidéo + une fenêtre de fondu.
// fade « out » : texte visible dès le début, disparaît à la fin (titre).
// fade « in-out » : le texte entre puis sort (scènes de lecture).
// fade « none » : pas de fondu piloté (bifurcation, choix affiché à part).
const SCENES = [
  { id: "titre", src: CLIP.transat, pages: 3, fade: "out" },
  { id: "cabine", src: CLIP.cabine, pages: 3, fade: "in-out" },
  { id: "temoignages", src: CLIP.transat, pages: 4, fade: "in-out" },
  { id: "bifurcation", src: null, pages: 3.5, fade: "none" },
  { id: "nuit", src: CLIP.nuit, pages: 3, fade: "in-out" },
] as const;

type SceneEtat = {
  id: string;
  fade: string;
  track: HTMLDivElement;
  overlay: HTMLElement;
  video: HTMLVideoElement;
  pos: number;
  vel: number;
  target: number;
  dur: number;
  seekInFlight: boolean;
};

// Fenêtre de fondu du texte selon le profil de la scène.
function opacite(profil: string, p: number): number {
  if (profil === "out") return p > 0.8 ? Math.max(0, (1 - p) / 0.2) : 1;
  if (profil === "in-out") {
    if (p < 0.12) return p / 0.12;
    if (p > 0.82) return Math.max(0, (1 - p) / 0.18);
  }
  return 1;
}

function MareePage() {
  const trackRefs = useRef<(HTMLDivElement | null)[]>([]);
  const overlayRefs = useRef<(HTMLElement | null)[]>([]);
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([]);
  const [choix, setChoix] = useState<Choix>(null);
  const [envoye, setEnvoye] = useState(false);
  const choixRef = useRef<Choix>(null);
  const reduit = prefersReducedMotion();

  const bifSrc = choix === "horizon" ? CLIP.horizon : choix === "sable" ? CLIP.sable : null;

  useEffect(() => {
    if (reduit) return;
    const etats: SceneEtat[] = [];
    SCENES.forEach((sc, i) => {
      const track = trackRefs.current[i];
      const overlay = overlayRefs.current[i];
      const video = videoRefs.current[i];
      if (!track || !overlay || !video) return;
      // Les vidéos ne jouent jamais seules : scrub uniquement.
      video.pause();
      video.currentTime = 0;
      const etat: SceneEtat = {
        id: sc.id,
        fade: sc.fade,
        track,
        overlay,
        video,
        pos: 0,
        vel: 0,
        target: 0,
        dur: 0,
        seekInFlight: false,
      };
      etats.push(etat);
      video.addEventListener("seeked", () => {
        etat.seekInFlight = false;
        demandeSeek(etat);
      });
      video.addEventListener("loadedmetadata", () => {
        etat.dur = video.duration || 0;
      });
    });

    const total = (e: SceneEtat) => Math.max(1, Math.round(e.dur * SEQ_FPS));

    // Seek quantifié à l'image, un seul en vol à la fois (cf. /eau).
    const demandeSeek = (e: SceneEtat) => {
      if (e.seekInFlight || e.dur <= 0) return;
      const frame = Math.round(e.pos * total(e));
      const t = Math.min(frame / SEQ_FPS, Math.max(0, e.dur - 0.01));
      if (Math.abs(e.video.currentTime - t) < 0.5 / SEQ_FPS) return;
      e.seekInFlight = true;
      e.video.currentTime = t;
    };

    let raf = 0;
    let running = false;
    let lastTs = 0;

    const tick = (ts: number) => {
      const dt = Math.min(Math.max((ts - lastTs) / 1000, 0), 0.1);
      lastTs = ts;
      let vivant = false;
      for (const e of etats) {
        if (e.dur <= 0) continue;
        // On ne seek que les scènes proches du viewport (les autres
        // vidéos restent en pause, personne ne les voit).
        const top = e.track.offsetTop;
        const hors =
          window.scrollY < top - 2 * window.innerHeight ||
          window.scrollY > top + e.track.offsetHeight + window.innerHeight;
        if (hors) continue;
        e.vel = e.vel * FOLLOW_DRAG + (e.target - e.pos) * FOLLOW_GAIN;
        const vmax = (MAX_PLAYBACK * dt) / e.dur;
        if (e.vel > vmax) e.vel = vmax;
        else if (e.vel < -vmax) e.vel = -vmax;
        e.pos += e.vel;
        if (Math.abs(e.target - e.pos) < SETTLE_EPSILON && Math.abs(e.vel) < SETTLE_EPSILON) {
          e.pos = e.target;
          e.vel = 0;
        } else {
          vivant = true;
        }
        demandeSeek(e);
      }
      if (vivant) raf = requestAnimationFrame(tick);
      else running = false;
    };
    const wake = () => {
      if (!running) {
        running = true;
        lastTs = performance.now();
        raf = requestAnimationFrame(tick);
      }
    };

    const progress = (e: SceneEtat): number => {
      const travel = e.track.offsetHeight - window.innerHeight;
      return travel > 0
        ? Math.min(1, Math.max(0, (window.scrollY - e.track.offsetTop) / travel))
        : 0;
    };

    let verrouille = false;
    const aim = () => {
      let bifP = 0;
      for (const e of etats) {
        const p = progress(e);
        e.target = p;
        e.overlay.style.opacity = String(opacite(e.fade, p));
        if (e.id === "bifurcation") bifP = p;
      }
      // Verrou de bifurcation : scroll bloqué tant que le visiteur n'a
      // pas choisi (l'overlay avec les deux boutons est affiché).
      const besoin = bifP > 0.01 && choixRef.current === null;
      if (besoin !== verrouille) {
        verrouille = besoin;
        document.documentElement.style.overflow = besoin ? "hidden" : "";
      }
      wake();
    };

    window.addEventListener("scroll", aim, { passive: true });
    window.addEventListener("resize", aim, { passive: true });
    // Après un choix, la vidéo de bifurcation charge ses métadonnées :
    // on relance la poursuite.
    const onBifMeta = () => aim();
    window.addEventListener("maree-choix", onBifMeta);
    aim();
    return () => {
      window.removeEventListener("scroll", aim);
      window.removeEventListener("resize", aim);
      window.removeEventListener("maree-choix", onBifMeta);
      cancelAnimationFrame(raf);
      document.documentElement.style.overflow = "";
    };
    // Le choix n'est pas une dépendance : relancer l'effet remettrait
    // toutes les vidéos à zéro. La boucle lit choixRef et repart sur
    // l'événement « maree-choix » émis quand la vidéo de bifurcation charge.
  }, [reduit]);

  const choisir = (c: Exclude<Choix, null>) => {
    choixRef.current = c;
    setChoix(c);
    // La vidéo de bifurcation va charger : préviens la boucle.
    setTimeout(() => window.dispatchEvent(new Event("maree-choix")), 100);
  };

  return (
    <div className="lm-page">
      {SCENES.map((sc, i) => (
        <div
          key={sc.id}
          className="lm-track"
          style={{ height: `${sc.pages * 100}vh` }}
          ref={(el) => {
            trackRefs.current[i] = el;
          }}
        >
          <div className="lm-stage">
            <video
              className="lm-video"
              ref={(el) => {
                videoRefs.current[i] = el;
              }}
              src={sc.id === "bifurcation" ? (bifSrc ?? undefined) : sc.src}
              muted
              playsInline
              preload="auto"
              aria-hidden="true"
            />
            <div
              className="lm-overlay"
              ref={(el) => {
                overlayRefs.current[i] = el;
              }}
            >
              {sc.id === "titre" && (
                <div className="lm-texte lm-titre">
                  <h1>La Marée</h1>
                  <p className="lm-soustitre">Une épargne qui monte et descend avec vous.</p>
                  <p className="lm-aide">scrollez</p>
                </div>
              )}
              {sc.id === "cabine" && (
                <div className="lm-texte">
                  <h2>Ce qui reste quand l'eau se retire.</h2>
                  <p>
                    Nous ne construisons pas des vagues. Nous construisons ce qui demeure : un toit,
                    une cabine, un seuil où poser les valises. L'épargne n'est pas un pari sur la
                    prochaine tempête — c'est la cabine que la tempête respecte.
                  </p>
                </div>
              )}
              {sc.id === "temoignages" && (
                <div className="lm-texte">
                  <h2>Nous avons connu onze marées.</h2>
                  <blockquote>
                    « 2008 nous a pris le souffle. Nous n'avons pas vendu la cabine. »
                    <cite>— Claire, cliente depuis 2004</cite>
                  </blockquote>
                  <blockquote>
                    « Chaque crise ressemble à la précédente. Chaque marée aussi — et pourtant
                    toutes diffèrent. »<cite>— Marc, épargnant depuis 2011</cite>
                  </blockquote>
                  <blockquote>
                    « Ce que j'aime ici : on ne me promet pas de dunes. »
                    <cite>— Anaïs, cliente depuis 2018</cite>
                  </blockquote>
                </div>
              )}
              {sc.id === "bifurcation" && choix === null && (
                <div className="lm-texte lm-choix">
                  <h2>La marée vous propose deux directions.</h2>
                  <div className="lm-boutons">
                    <button type="button" onClick={() => choisir("horizon")}>
                      Regarder l'horizon
                      <small>l'épargne de long terme</small>
                    </button>
                    <button type="button" onClick={() => choisir("sable")}>
                      Regarder le sable
                      <small>l'épargne de court terme</small>
                    </button>
                  </div>
                </div>
              )}
              {sc.id === "bifurcation" && choix === "horizon" && (
                <div className="lm-texte">
                  <h2>L'horizon ne se rapproche pas en un après-midi.</h2>
                  <p>
                    L'épargne de long terme, c'est marcher vers un point qui bouge doucement : huit,
                    dix, vingt ans. Les vagues passent, les années passent, la direction reste.
                    C'est peu spectaculaire — c'est exactement le but.
                  </p>
                </div>
              )}
              {sc.id === "bifurcation" && choix === "sable" && (
                <div className="lm-texte">
                  <h2>Ce qui est là, sous vos pieds, aujourd'hui.</h2>
                  <p>
                    L'épargne de court terme, c'est le sable ferme : disponible, liquide, à portée
                    de main quand la vague arrive. Trois mois, un an — jamais plus loin que ce que
                    la marée peut reprendre demain.
                  </p>
                </div>
              )}
              {sc.id === "nuit" && (
                <div className="lm-texte">
                  <h2>Et la nuit, nous veillons.</h2>
                  <ul className="lm-stats">
                    <li>
                      <strong>11</strong>
                      marées traversées depuis 1987
                    </li>
                    <li>
                      <strong>0&nbsp;€</strong>
                      de frais d'entrée
                    </li>
                    <li>
                      <strong>1</strong>
                      horizon : le vôtre
                    </li>
                  </ul>
                  <p className="lm-note">(chiffres de démonstration, à remplacer par les vrais)</p>
                </div>
              )}
            </div>
          </div>
        </div>
      ))}

      {/* Scène 6 : le contact, hors vidéo — le sable s'est retiré. */}
      <section className="lm-contact">
        <h2>Le sable se retire. Laissez une trace.</h2>
        {envoye ? (
          <p className="lm-merci">Merci — nous vous répondrons avant la prochaine marée.</p>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              setEnvoye(true);
            }}
          >
            <label>
              Votre nom
              <input type="text" name="nom" required />
            </label>
            <label>
              Votre courriel
              <input type="email" name="courriel" required />
            </label>
            <label>
              Votre message
              <textarea name="message" rows={4} required />
            </label>
            <button type="submit">Écrire</button>
            <p className="lm-note">(formulaire de démonstration — rien n'est envoyé)</p>
          </form>
        )}
        <figure className="lm-rivage">
          <img src="/image.webp" alt="Le rivage au petit matin" loading="lazy" />
        </figure>
        <footer className="lm-pied">
          <p>
            « La Marée » — maquette. Textes et vidéos sont des brouillons de travail.{" "}
            <a href="/maree-revue">Revoir les brouillons vidéo</a>.
          </p>
        </footer>
      </section>
    </div>
  );
}
