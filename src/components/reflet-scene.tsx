import { useEffect, useRef } from "react";
import * as THREE from "three";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/addons/postprocessing/OutputPass.js";
import { Reflector } from "three/addons/objects/Reflector.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import { prefersReducedMotion } from "@/hooks/use-smooth-scroll";

// Page « reflet » : texte 3D posé sur un sol miroir, scène quasi noire,
// Unreal Bloom sur le texte. Budget serré volontaire (RAM limitée) :
// 30 fps plafonnés, pixel ratio plafonné, reflet 512x512, bloom en
// demi-résolution — un seul mesh, une seule lumière d'appoint.

const MAX_FPS = 30;
const MAX_PIXEL_RATIO = 1.5;
const REFLECTOR_RES = 1024;
const TEXT = "site2dev";

export function RefletScene() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    let stopped = false;
    const cleanups: Array<() => void> = [];

    new FontLoader().load(
      "/computations/fonts/helvetiker_bold.typeface.json",
      (font: any) => {
        if (stopped) return;
        cleanups.push(buildScene(host, font, cleanups));
      },
      undefined,
      () => {},
    );

    return () => {
      stopped = true;
      while (cleanups.length) cleanups.pop()!();
    };
  }, []);

  return <div aria-hidden ref={hostRef} className="fixed inset-0 z-0 bg-black" />;
}

function buildScene(
  host: HTMLDivElement,
  font: any,
  cleanups: Array<() => void>,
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
  renderer.toneMappingExposure = 1.1;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, MAX_PIXEL_RATIO));

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x000000);

  const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 60);
  const camBase = new THREE.Vector3(1.3, 1.4, 6.2);
  camera.position.copy(camBase);
  camera.lookAt(0, 0.55, 0);

  // --- sol miroir (peu réfléchissant : couleur sombre) ----------------------
  const floor = new Reflector(new THREE.PlaneGeometry(22, 22), {
    textureWidth: REFLECTOR_RES,
    textureHeight: REFLECTOR_RES,
    multisample: 0, // résolution doublée au lieu du MSAA : RAM équivalente
    color: 0x151515,
    clipBias: 0.003,
  });
  floor.rotation.x = -Math.PI / 2;
  scene.add(floor);

  // voile noir radial par-dessus le miroir : le bord du sol se fond dans le
  // fond noir (le Reflector ignore le fog, on le remplace par ce dégradé).
  const fadeTex = makeRadialFadeTexture();
  const fade = new THREE.Mesh(
    new THREE.PlaneGeometry(22, 22),
    new THREE.MeshBasicMaterial({
      map: fadeTex,
      transparent: true,
      depthWrite: false,
    }),
  );
  fade.rotation.x = -Math.PI / 2;
  fade.position.y = 0.002;
  scene.add(fade);

  // --- texte émissif (source du bloom) --------------------------------------
  const geometry = new TextGeometry(TEXT, {
    font,
    size: 1,
    depth: 0.24,
    curveSegments: 8,
    bevelEnabled: true,
    bevelThickness: 0.04,
    bevelSize: 0.025,
    bevelSegments: 3,
  } as any);
  geometry.computeBoundingBox();
  const bb = geometry.boundingBox!;
  geometry.translate(
    -(bb.max.x + bb.min.x) / 2,
    -bb.min.y,
    -(bb.max.z + bb.min.z) / 2,
  );
  const textWidth = bb.max.x - bb.min.x;

  const material = new THREE.MeshStandardMaterial({
    color: 0x1a1a1a,
    emissive: 0xffffff,
    emissiveIntensity: 0.5,
    roughness: 0.4,
    metalness: 0.1,
  });
  const text = new THREE.Mesh(geometry, material);
  text.position.y = 0.02;
  scene.add(text);

  // scale : ~66% de la largeur visible à la distance du texte
  const fit = () => {
    const dist = camBase.length();
    const visibleWidth =
      2 * Math.tan((camera.fov * Math.PI) / 360) * dist * camera.aspect;
    text.scale.setScalar((visibleWidth * 0.66) / textWidth);
  };

  // --- lumière : juste de quoi s'y retrouver ---------------------------------
  const hemi = new THREE.HemisphereLight(0x2a3450, 0x000000, 0.35);
  scene.add(hemi);
  const spot = new THREE.SpotLight(0xffffff, 40, 30, 0.6, 1);
  spot.position.set(3, 5, 4);
  spot.target = text;
  scene.add(spot);

  // --- projecteur : le texte envoie sa lumière vers le sol --------------------
  const beamTex = makeBeamTexture();
  const beamMat = new THREE.MeshBasicMaterial({
    color: 0xcfe0ff,
    map: beamTex,
    transparent: true,
    opacity: 0.25,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const beam = new THREE.Mesh(
    new THREE.ConeGeometry(1.05, 0.58, 48, 1, true),
    beamMat,
  );
  beam.position.set(0, 0.29, 0); // sommet du cône au texte, base posée au sol
  scene.add(beam);

  // flaque de lumière au pied du texte
  const poolTex = makeGlowTexture();
  const pool = new THREE.Mesh(
    new THREE.CircleGeometry(1.15, 48),
    new THREE.MeshBasicMaterial({
      map: poolTex,
      color: 0xcfe0ff,
      transparent: true,
      opacity: 0.12,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 0.004;
  scene.add(pool);

  // --- post : Unreal Bloom ---------------------------------------------------
  // MSAA sur l'image finale (sinon tout le rendu post-processing est crénelé)
  const composerTarget = new THREE.WebGLRenderTarget(
    host.clientWidth,
    host.clientHeight,
    { samples: 4, type: THREE.HalfFloatType },
  );
  const composer = new EffectComposer(renderer, composerTarget);
  composer.addPass(new RenderPass(scene, camera));
  const bloom = new UnrealBloomPass(
    new THREE.Vector2(window.innerWidth, window.innerHeight).multiplyScalar(
      0.5,
    ),
    0.28, // strength
    0.45, // radius
    0.4, // threshold : seul le texte émissif dépasse
  );
  composer.addPass(bloom);
  composer.addPass(new OutputPass());

  // --- taille -----------------------------------------------------------------
  const resize = () => {
    const w = host.clientWidth;
    const h = host.clientHeight;
    renderer.setSize(w, h);
    composer.setSize(w, h);
    camera.aspect = w / Math.max(h, 1);
    camera.updateProjectionMatrix();
    fit();
  };
  resize();
  window.addEventListener("resize", resize);

  // --- parallaxe pointeur (léger) ---------------------------------------------
  const pointer = { x: 0, y: 0 };
  const onPointer = (e: PointerEvent) => {
    pointer.x = (e.clientX / window.innerWidth) * 2 - 1;
    pointer.y = (e.clientY / window.innerHeight) * 2 - 1;
  };
  window.addEventListener("pointermove", onPointer);

  // --- boucle plafonnée à MAX_FPS ---------------------------------------------
  const frameInterval = 1000 / MAX_FPS;
  let raf = 0;
  let last = -Infinity;
  let stopped2 = false;
  const lookTarget = new THREE.Vector3(0, 0.55, 0);
  const camPos = new THREE.Vector3();

  const step = (now: number) => {
    if (stopped2) return;
    raf = requestAnimationFrame(step);
    if (now - last < frameInterval) return;
    last = now - ((now - last) % frameInterval);

    const t = now / 1000;
    camPos.set(
      camBase.x + pointer.x * 0.35 + Math.sin(t * 0.25) * 0.08,
      camBase.y - pointer.y * 0.2 + Math.sin(t * 0.4) * 0.04,
      camBase.z,
    );
    camera.position.lerp(camPos, 0.06);
    camera.lookAt(lookTarget);

    // très légère pulsation de l'émissif : le bloom respire
    material.emissiveIntensity = 0.5 + Math.sin(t * 0.8) * 0.08;
    beamMat.opacity = 0.25 + Math.sin(t * 0.8) * 0.04;
    composer.render();
  };
  if (prefersReducedMotion()) {
    composer.render();
  } else {
    raf = requestAnimationFrame(step);
  }

  // --- nettoyage ---------------------------------------------------------------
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
    floor.getRenderTarget()?.dispose();
    fadeTex.dispose();
    beamTex.dispose();
    poolTex.dispose();
    composer.dispose();
    renderer.dispose();
    canvas.remove();
  };
}

// dégradé vertical pour le faisceau : lumineux au sommet (apex du cône),
// fondu vers le sol — v=1 (haut du canvas) = pointe du cône.
function makeBeamTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 16;
  c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createLinearGradient(0, 0, 0, 256);
  g.addColorStop(0, "rgba(255,255,255,0.9)");
  g.addColorStop(0.75, "rgba(255,255,255,0.25)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 16, 256);
  return new THREE.CanvasTexture(c);
}

// halo radial blanc pour la flaque de lumière au sol
function makeGlowTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(64, 64, 4, 64, 64, 64);
  g.addColorStop(0, "rgba(255,255,255,0.8)");
  g.addColorStop(0.5, "rgba(255,255,255,0.25)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeRadialFadeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  const g = ctx.createRadialGradient(128, 128, 40, 128, 128, 128);
  g.addColorStop(0, "rgba(0,0,0,0)");
  g.addColorStop(0.55, "rgba(0,0,0,0.35)");
  g.addColorStop(1, "rgba(0,0,0,1)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
