import { useEffect, useRef } from "react";
import { Link } from "@tanstack/react-router";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { prefersReducedMotion } from "@/hooks/use-smooth-scroll";

// Page « enseigne » : couloir de panneaux publicitaires néon au-dessus du sol
// miroir. Le scroll fait avancer la caméra ; chaque panneau s'allume en
// clignotant quand on approche. Tout le texte est dessiné sur canvas puis
// plaqué émissif (la police 3D helvetiker n'a pas d'accents français, le
// canvas n'a aucune limite de glyphe et coûte bien moins de RAM que des
// TextGeometry par ligne).
//
// Textes provisoires : bloc SECTIONS à éditer en haut, rien d'autre à toucher.

const MAX_FPS = 30;
const MAX_PIXEL_RATIO = 1.5;
const SPACING = 10; // écart en z entre deux panneaux
const CAMERA_START_Z = 6.5;

type Section = {
  title: string;
  lines: string[];
  color: string; // teinte du halo (le coeur reste blanc)
  width: number; // largeur monde du titre
};

const SECTIONS: Section[] = [
  {
    title: "dev2site",
    lines: ["des sites web qui laissent une trace"],
    color: "#ffffff",
    width: 7.4,
  },
  {
    title: "SITES SUR MESURE",
    lines: ["vitrine · portfolio · boutique", "chaque projet est unique"],
    color: "#7fb4ff",
    width: 5.8,
  },
  {
    title: "LA PHILO",
    lines: ["chaque pixel a une raison d'être", "rien de trop, rien de moins"],
    color: "#ffffff",
    width: 5.2,
  },
  {
    title: "RAPIDE. NET. VIVANT.",
    lines: ["des pages qui chargent vite", "et qu'on n'oublie pas"],
    color: "#ffd48a",
    width: 6.4,
  },
  {
    title: "IDÉE → DESIGN → CODE → EN LIGNE",
    lines: ["de l'ébauche au site en ligne", "vous voyez tout, à chaque étape"],
    color: "#8affc9",
    width: 7.0,
  },
  {
    title: "ON EN PARLE ?",
    lines: ["dev2site.net"],
    color: "#ffffff",
    width: 5.6,
  },
];

export function EnseigneScene() {
  const hostRef = useRef<HTMLDivElement>(null);
  const hintRef = useRef<HTMLDivElement>(null);
  const ctaRef = useRef<HTMLAnchorElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    const cleanup = buildScene(host, hintRef.current, ctaRef.current);
    return () => {
      cleanup();
    };
  }, []);

  return (
    <>
      <div aria-hidden ref={hostRef} className="fixed inset-0 z-0 bg-black" />
      {/* hauteur de défilement : une section par ~120 vh */}
      <div aria-hidden style={{ height: `${SECTIONS.length * 120}vh` }} />
      <div
        ref={hintRef}
        aria-hidden
        className="pointer-events-none fixed bottom-10 left-1/2 z-10 -translate-x-1/2 text-[11px] tracking-[0.35em] text-white/40 uppercase"
      >
        défiler
      </div>
      <Link
        to="/contact"
        ref={ctaRef}
        className="pointer-events-none fixed bottom-12 left-1/2 z-10 -translate-x-1/2 rounded-full border border-white/40 bg-white/5 px-10 py-3 text-xs font-semibold tracking-[0.3em] whitespace-nowrap text-white uppercase opacity-0 backdrop-blur-sm transition-colors hover:bg-white/15"
      >
        Contact
      </Link>
    </>
  );
}

function buildScene(
  host: HTMLDivElement,
  hint: HTMLDivElement | null,
  cta: HTMLAnchorElement | null,
): () => void {
  // --- rendu ---------------------------------------------------------------
  const canvas = document.createElement("canvas");
  host.appendChild(canvas);
  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    powerPreference: "low-power",
  });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 80);

  // --- sol miroir : un long couloir, pas une dalle ---------------------------
  const lastZ = -(SECTIONS.length - 1) * SPACING;
  const floorLen = Math.abs(lastZ) + CAMERA_START_Z + 14;
  const floorMidZ = (CAMERA_START_Z - Math.abs(lastZ)) / 2 - 7;
  const floor = new Reflector(
    new THREE.PlaneGeometry(26, floorLen),
    {
      textureWidth: 1024,
      textureHeight: 1024,
      color: 0x151515,
      clipBias: 0.003,
      multisample: 0,
    },
  );
  floor.rotation.x = -Math.PI / 2;
  floor.position.z = floorMidZ;
  scene.add(floor);

  // voile noir : bords du miroir fondus dans le fond (le Reflector ignore le
  // fog), dans les deux axes pour que le couloir s'éteigne au loin.
  const fadeTex = makeFadeTexture();
  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(26, floorLen),
    new THREE.MeshBasicMaterial({
      map: fadeTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  fade.rotation.x = -Math.PI / 2;
  fade.position.set(0, 0.002, floorMidZ);
  scene.add(fade);

  // --- panneaux néon ----------------------------------------------------------
  type Panel = {
    group: THREE.Group;
    mats: THREE.MeshBasicMaterial[];
    lit: boolean;
    entryUntil: number;
    ambientUntil: number;
    nextAmbient: number;
  };
  const panels: Panel[] = [];

  SECTIONS.forEach((section, i) => {
    const group = new THREE.Group();
    group.position.z = -i * SPACING;
    const mats: THREE.MeshBasicMaterial[] = [];

    const addLine = (
      text: string,
      px: number,
      worldWidth: number,
      y: number,
    ) => {
      const { texture, aspect } = makeTextTexture(text, px, section.color);
      const mat = new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        opacity: 0,
      });
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(worldWidth, worldWidth / aspect),
        mat,
      );
      mesh.position.y = y;
      group.add(mesh);
      mats.push(mat);
    };

    addLine(section.title, 150, section.width, 1.55);
    section.lines.forEach((line, j) => {
      addLine(line, 62, Math.min(section.width * 0.7, 4.8), 0.95 - j * 0.42);
    });

    group.visible = false;
    scene.add(group);
    panels.push({
      group,
      mats,
      lit: false,
      entryUntil: 0,
      ambientUntil: 0,
      nextAmbient: 0,
    });
  });

  // --- lumière d'appoint -------------------------------------------------------
  scene.add(new THREE.HemisphereLight(0x2a3450, 0x000000, 0.3));

  // --- post : Unreal Bloom ------------------------------------------------------
  const composerTarget = new THREE.WebGLRenderTarget(
    host.clientWidth,
    host.clientHeight,
    { samples: 4, type: THREE.HalfFloatType },
  );
  const composer = new EffectComposer(renderer, composerTarget);
  composer.addPass(new RenderPass(scene, camera));
  composer.addPass(
    new UnrealBloomPass(
      new THREE.Vector2(host.clientWidth, host.clientHeight).multiplyScalar(0.5),
      0.5, // strength
      0.5, // radius
      0.45, // threshold : seuls les coeurs de texte dépassent
    ),
  );
  composer.addPass(new OutputPass());

  // --- taille -----------------------------------------------------------------
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
  };
  resize();
  window.addEventListener("resize", resize);

  // --- boucle plafonnée à MAX_FPS ------------------------------------------------
  const frameInterval = 1000 / MAX_FPS;
  let raf = 0;
  let last = -Infinity;
  let stopped2 = false;
  const pointer = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer);

  const camEndZ = lastZ + 4;
  const sstep = (a: number, b: number, x: number) => {
    const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
    return t * t * (3 - 2 * t);
  };
  // pseudo-aléa par tranches de 50 ms : le clignotement néon saute par paliers
  // au lieu de vibrer à chaque frame.
  const bucketRand = (bucket: number, seed: number) => {
    const v = Math.sin((bucket + seed * 31.7) * 12.9898) * 43758.5453;
    return v - Math.floor(v);
  };

  const step = (now: number) => {
    if (stopped2) return;
    raf = requestAnimationFrame(step);
    if (now - last < frameInterval) return;
    last = now - ((now - last) % frameInterval);
    const t = now / 1000;

    // progression du scroll -> position caméra
    const maxScroll =
      SECTIONS.length * 1.2 * window.innerHeight - window.innerHeight;
    const p = Math.min(1, Math.max(0, window.scrollY / Math.max(maxScroll, 1)));
    const camZ = CAMERA_START_Z + (camEndZ - CAMERA_START_Z) * p;

    camera.position.set(
      pointer.x * 0.45 + Math.sin(t * 0.12) * 0.12,
      1.35 - pointer.y * 0.12,
      camZ,
    );
    camera.lookAt(pointer.x * 0.7, 1.02, camZ - 6);

    // panneaux : fondu selon la distance + clignotement néon
    const bucket = Math.floor(now / 50);
    for (const [i, panel] of panels.entries()) {
      const d = camZ - panel.group.position.z;
      const base = sstep(15, 9, d);
      if (base <= 0.01) {
        panel.group.visible = false;
        continue;
      }
      panel.group.visible = true;

      if (!panel.lit && base > 0.05) {
        panel.lit = true;
        panel.entryUntil = now + 650;
        panel.nextAmbient = now + 2200 + Math.random() * 4000;
      }
      let mul = 1;
      if (panel.lit && now < panel.entryUntil) {
        mul = bucketRand(bucket, i) < 0.45 ? 0.08 : 1;
      } else if (panel.lit && now < panel.ambientUntil) {
        mul = bucketRand(bucket, i) < 0.6 ? 0.2 : 1;
      } else if (panel.lit && now > panel.nextAmbient) {
        panel.ambientUntil = now + 130;
        panel.nextAmbient = now + 2500 + Math.random() * 5000;
      }
      for (const mat of panel.mats) mat.opacity = base * mul;
    }

    // habillage DOM
    if (hint)
      hint.style.opacity = String(Math.max(0, 1 - p * 24));
    if (cta) {
      const o = sstep(0.9, 0.98, p);
      cta.style.opacity = String(o);
      cta.style.pointerEvents = o > 0.5 ? "auto" : "none";
    }

    composer.render();
  };

  if (prefersReducedMotion()) {
    // une seule image, premier panneau allumé, pas de clignotement
    const first = panels[0];
    if (first) {
      for (const mat of first.mats) mat.opacity = 1;
      first.group.visible = true;
    }
    camera.position.set(0, 1.35, CAMERA_START_Z);
    camera.lookAt(0, 1.02, CAMERA_START_Z - 6);
    composer.render();
  } else {
    raf = requestAnimationFrame(step);
  }

  // --- nettoyage -----------------------------------------------------------------
  return () => {
    stopped2 = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("resize", resize);
    window.removeEventListener("pointermove", onPointer);
    scene.traverse((obj) => {
      const mesh = obj as THREE.Mesh;
      if (mesh.geometry) mesh.geometry.dispose();
      const mat = (mesh as any).material;
      if (Array.isArray(mat)) mat.forEach((m) => m.dispose());
      else if (mat) mat.dispose();
    });
    panels.forEach((panel) =>
      panel.mats.forEach((m) => m.map?.dispose()),
    );
    floor.getRenderTarget()?.dispose();
    fadeTex.dispose();
    composer.dispose();
    renderer.dispose();
    canvas.remove();
  };
}

// Texte -> texture lumineuse : halo coloré (shadowBlur) + coeur blanc.
// Le coeur dépasse le seuil du bloom, le halo colore la lueur.
function makeTextTexture(
  text: string,
  px: number,
  color: string,
): { texture: THREE.CanvasTexture; aspect: number } {
  const font = `900 ${px}px 'Arial Black', Arial, sans-serif`;
  const probe = document.createElement("canvas").getContext("2d")!;
  probe.font = font;
  const m = probe.measureText(text);
  const pad = Math.ceil(px * 0.7); // marge pour le halo
  const w = Math.ceil(m.width) + pad * 2;
  const h = Math.ceil(px * 1.35) + pad * 2;

  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const ctx = c.getContext("2d")!;
  ctx.font = font;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  // halo : deux passes pour l'intensité
  ctx.shadowColor = color;
  ctx.shadowBlur = px * 0.32;
  ctx.fillStyle = color;
  ctx.fillText(text, w / 2, h / 2);
  ctx.fillText(text, w / 2, h / 2);
  // coeur blanc
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, w / 2, h / 2);

  const texture = new THREE.CanvasTexture(c);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.anisotropy = 4;
  return { texture, aspect: w / h };
}

// voile noir du miroir : alpha fondu vers les bords dans les deux axes.
function makeFadeTexture(): THREE.CanvasTexture {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  const edge = (x: number, start: number, end: number) => {
    // 1 au bord (noir), 0 au centre ; fondu entre start et end
    const half = size / 2;
    const d = Math.abs(x - half) / half;
    return Math.min(1, Math.max(0, (d - start) / (end - start)));
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const a = Math.min(edge(x, 0.62, 0.95), edge(y, 0.8, 0.98));
      const i = (y * size + x) * 4;
      img.data[i] = 0;
      img.data[i + 1] = 0;
      img.data[i + 2] = 0;
      img.data[i + 3] = Math.round(a * 255);
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
