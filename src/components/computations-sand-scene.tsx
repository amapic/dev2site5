import { useEffect, useRef } from "react";
import * as THREE from "three/webgpu";
import {
  Fn,
  If,
  instancedArray,
  instanceIndex,
  hash,
  uniform,
  float,
  vec3,
  vec4,
  positionLocal,
  positionView,
  screenUV,
  mix,
  smoothstep,
  clamp,
  max,
  exp,
  pow,
  sin,
  sqrt,
  length,
  oneMinus,
  select,
  step,
  mx_noise_float,
  pass,
  varying,
} from "three/tsl";
import { bloom } from "three/addons/tsl/display/BloomNode.js";
import { FontLoader } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";

// Portage WebGPU de la scène, sur les technos exactes de l'original :
// WebGPURenderer + TSL, 262 144 particules en compute (buffers storage),
// billboards sphériques éclairés au fragment, bloom + vignette en post.
// Repère de sim = repère de l'original (x droite, y profondeur, z up) ;
// les buffers stockent du monde three (x, z_up, -y_profondeur).

// --- constantes du bundle original -----------------------------------------
const WAVE_SCALE = 2.64;
const WAVE_SPEED = 0.74;
const WAVE_AMP = 0.22;
const THICKNESS = 0.188;
const SURFACE_PULL = 5.5;
const DAMPING = 11.0;
const DEGEN_SCALE = 1.02;
const DEGEN_SPEED = 0.2;
const DEGEN_THRESHOLD = 0.6;
const DEGEN_SPREAD = 0.26;
const DEGEN_WARP = 0.84;
const DEGEN_SPARKLE = 0.59;
const DEGEN_RISE = 1.95;
const DEGEN_FALL = 2.7;
const PARTICLE_SIZE = 0.0108;
const SIM_SPEED = 0.48;

const CAMERA_FOV = 18.2;
const CAMERA_POS = new THREE.Vector3(0, 0.96, 2.95);
const CAMERA_LOOK = new THREE.Vector3(0, -0.16, -1.2);

// champ de billes, repère sim (y = profondeur vers le fond)
const FIELD_X = 0.95;
const FIELD_Y_NEAR = -1.7;
const FIELD_Y_FAR = 1.7;

// texte
const TEXT_DELAY_MS = 1500;
const TEXT_RISE_MS = 3000;
const TEXT_PUSH_RADIUS = 0.16;
const TEXT_PUSH_FORCE = 12;
const easeInOutCubic = (x: number) =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;

// --- fonctions TSL -----------------------------------------------------------
// hauteur de dune — structure exacte de surfaceTargetZ : 2 octaves de simplex
// croisées, mix .72/.28, memes scales et speeds que le bundle.
const duneAt = Fn(([x, y, t]: [any, any, any]): any => {
  const p0 = t.mul(WAVE_SPEED * 0.55);
  const p1 = t.mul(WAVE_SPEED * -0.35);
  const p2 = t.mul(WAVE_SPEED);
  const n1 = mx_noise_float(
    vec3(x.mul(WAVE_SCALE).add(p0), y.mul(WAVE_SCALE).add(p1), p2),
  );
  const n2 = mx_noise_float(
    vec3(
      x.mul(WAVE_SCALE * 2.1).sub(p0.mul(1.25)),
      y.mul(WAVE_SCALE * 2.1).add(5.3).sub(p1.mul(1.25)),
      float(5.3).sub(p2.mul(1.25)),
    ),
  );
  return n1.mul(0.72).add(n2.mul(0.28)).mul(WAVE_AMP);
});

// champ degen — fBm warpé du bundle, meme structure
const degenAt = Fn(([p, t]: [any, any]): any => {
  const dx = t.mul(DEGEN_SPEED * 0.6);
  const dy = t.mul(DEGEN_SPEED * 0.35);
  const dz = t.mul(DEGEN_SPEED);
  const warp = mx_noise_float(
    vec3(
      p.x.mul(DEGEN_SCALE * 1.35).add(dx.mul(0.75)).sub(6.4),
      p.y.mul(DEGEN_SCALE * 1.35).add(dy.mul(0.75)).add(11.2),
      p.z.mul(DEGEN_SCALE * 1.35).add(dz.mul(0.75)).add(3.1),
    ),
  ).mul(DEGEN_WARP);
  const gx = p.x.mul(DEGEN_SCALE).add(dx).toVar();
  const gy = p.y.mul(DEGEN_SCALE).add(dy).toVar();
  const gz = p.z.mul(DEGEN_SCALE).add(dz).toVar();
  const n1 = mx_noise_float(vec3(gx.add(warp), gy.add(warp), gz.add(warp)));
  const n2 = mx_noise_float(
    vec3(
      gx.mul(2.25).sub(dx.mul(1.3)).add(17.3),
      gy.mul(2.25).sub(dy.mul(1.3)).sub(9.1),
      gz.mul(2.25).sub(dz.mul(1.3)).add(4.7),
    ),
  );
  return n1.mul(0.72).add(n2.mul(0.28)).mul(0.5).add(0.5);
});

// tone mapping ACES (fit Narkowicz) + gamma manuels, comme l'original
const aces = Fn(([x]: [any]): any => {
  const num = x.mul(x.mul(2.51).add(0.03));
  const den = x.mul(x.mul(2.43).add(0.59)).add(0.14);
  return clamp(num.div(den), 0.0, 1.0);
});

export function ComputationsSandScene() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    let stopped = false;
    let renderer: THREE.WebGPURenderer | null = null;
    let postProcessing: any = null;
    const cleanups: Array<() => void> = [];

    const isCoarse =
      typeof window !== "undefined" &&
      window.matchMedia?.("(pointer: coarse)").matches;
    const COUNT = isCoarse ? 65536 : 262144;

    // --- buffers + uniforms ----------------------------------------------------
    const positionBuffer = instancedArray(COUNT, "vec4"); // xyz monde three, w taille
    const velocityBuffer = instancedArray(COUNT, "vec4"); // xyz vitesse, w état degen

    const uTime = uniform(0); // temps de sim (t * SIM_SPEED)
    const uDt = uniform(0);
    const uMouse = uniform(new THREE.Vector3(0, 0, -10));
    const uMouseVel = uniform(new THREE.Vector3());
    const uMouseActive = uniform(0);
    const uMouseRadius = uniform(0.3);
    const uMouseStrength = uniform(3.0);
    const uTextCenter = uniform(new THREE.Vector3(0, 0, -10));
    const uTextHalf = uniform(new THREE.Vector3(0.5, 0.05, 0.3));
    const uTextActive = uniform(0);
    const uTextRadius = uniform(TEXT_PUSH_RADIUS);
    const uTextForce = uniform(TEXT_PUSH_FORCE);
    const uLightDirView = uniform(new THREE.Vector3(0, 0, 1));
    const uViewUp = uniform(new THREE.Vector3(0, 1, 0));

    // --- compute init ------------------------------------------------------------
    const computeInit = Fn(() => {
      const i = instanceIndex.toFloat();
      const r1 = hash(i);
      const r2 = hash(i.add(37.7));
      const r3 = hash(i.mul(1.37).add(91.1));
      const r4 = hash(i.add(77.7));
      const sx = r1.mul(2).sub(1).mul(FIELD_X);
      const sy = r2.mul(FIELD_Y_FAR - FIELD_Y_NEAR).add(FIELD_Y_NEAR);
      const sz = duneAt(sx, sy, 0).add(r3.sub(0.5).mul(THICKNESS));
      positionBuffer
        .element(instanceIndex)
        .assign(vec4(sx, sz, sy.negate(), r4.mul(0.35).add(0.85)));
      velocityBuffer.element(instanceIndex).assign(vec4(0, 0, 0, 0));
    })().compute(COUNT);

    // --- compute update (physique + degen, repère sim) ----------------------------
    const computeUpdate = Fn(() => {
      const wpos = positionBuffer.element(instanceIndex);
      const wvel = velocityBuffer.element(instanceIndex);
      // monde three -> sim
      const pos = vec3(wpos.x, wpos.z.negate(), wpos.y).toVar();
      const vel = vec3(wvel.x, wvel.y, wvel.z).toVar();
      const state = wvel.w.toVar();

      const i = instanceIndex.toFloat();
      const r1 = hash(i);
      const r2 = hash(i.add(37.7));

      // ressort vertical vers la dune + épaisseur
      const jitter = r1.sub(0.5).mul(THICKNESS);
      const tz = duneAt(pos.x, pos.y, uTime).add(jitter);
      const force = vec3(0.0, 0.0, tz.sub(pos.z).mul(SURFACE_PULL)).toVar();

      // répulsion par le texte (OBB clampé)
      const cl = clamp(pos, uTextCenter.sub(uTextHalf), uTextCenter.add(uTextHalf));
      const dt3 = pos.sub(cl);
      const dd = length(dt3);
      If(dd.lessThan(uTextRadius).and(uTextActive.greaterThan(0.001)), () => {
        const dir = dt3.div(max(dd, 1e-5));
        force.addAssign(
          dir
            .mul(uTextActive)
            .mul(uTextForce)
            .mul(uTextRadius.sub(dd).div(uTextRadius)),
        );
      });

      // le pointeur écarte le sable
      const dm = pos.sub(uMouse);
      const md = length(dm);
      If(md.lessThan(uMouseRadius).and(uMouseActive.greaterThan(0.001)), () => {
        const fall = oneMinus(md.smoothstep(0.0, uMouseRadius));
        const dir = dm.div(max(md, 1e-5));
        force.addAssign(dir.mul(fall.mul(fall)).mul(uMouseStrength).mul(uMouseActive));
        force.addAssign(uMouseVel.mul(fall).mul(1.2).mul(uMouseActive));
      });

      vel.addAssign(force.mul(uDt));
      vel.mulAssign(exp(uDt.mul(-DAMPING)));

      // champ degen : intégration de l'état 0..1
      const w = degenAt(pos, uTime).add(r1.sub(0.5).mul(0.14)).toVar();
      const C = w.smoothstep(DEGEN_THRESHOLD, DEGEN_THRESHOLD + DEGEN_SPREAD).toVar();
      const band = C.mul(oneMinus(C)).mul(4.0);
      const sparkle = band
        .mul(sin(uTime.mul(0.65).add(r2.mul(91.37))).mul(0.5).add(0.5))
        .mul(DEGEN_SPARKLE);
      const target = clamp(C.add(sparkle.mul(0.5)), 0.0, 1.0).toVar();
      const riseF = clamp(target.sub(state).mul(1e6), 0.0, 1.0);
      const rate = riseF.mul(DEGEN_RISE - DEGEN_FALL).add(DEGEN_FALL).toVar();
      state.addAssign(target.sub(state).mul(oneMinus(exp(uDt.mul(-rate)))));

      // sim -> monde three
      const newSim = pos.add(vel.mul(uDt));
      wpos.assign(vec4(newSim.x, newSim.z, newSim.y.negate(), wpos.w));
      wvel.assign(vec4(vel, state));
    })().compute(COUNT);

    // --- matériau des billes : billboard + sphère éclairée au fragment ------------
    const posAttr = positionBuffer.toAttribute();
    const localV = varying(positionLocal.xy.mul(2.0)); // coin du quad en -1..1
    const rV = localV.dot(localV).sqrt().toVar();
    const stateV = varying(velocityBuffer.toAttribute().w);
    const depthV = varying(positionView.z.negate());

    const colorFn = Fn((): any => {
      const n = vec3(localV, oneMinus(localV.dot(localV)).max(0.0).sqrt()).toVar();
      const ndl = n.dot(uLightDirView).max(0.0);
      const up = n.dot(uViewUp).mul(0.5).add(0.5);
      // hemisphere : sol bleu #0026ff / ciel sombre
      const hemi = mix(vec3(0.0, 0.0185, 1.0), vec3(0.020, 0.024, 0.032), up).mul(0.55);
      // albedo #15171e en linéaire
      const col = vec3(0.0075, 0.0086, 0.0122).toVar();
      col.addAssign(col.mul(hemi).mul(2.0));
      col.addAssign(vec3(1.0, 0.96, 0.9).mul(ndl).mul(0.044));
      const hv = uLightDirView.add(vec3(0.0, 0.0, 1.0)).normalize();
      col.addAssign(
        vec3(1.0, 0.98, 0.95).mul(pow(n.dot(hv).max(0.0), 64.0)).mul(0.35),
      );
      // SSS bleu : #0400ff profond / #1a9cff clair, piloté par l'état degen
      const sss = mix(
        vec3(0.011, 0.33, 1.0),
        vec3(0.0006, 0.0, 1.0),
        clamp(depthV.mul(0.8).sub(1.0), 0.0, 1.0),
      );
      col.addAssign(sss.mul(stateV).mul(0.9));
      // émissif #dffbff sur les pointes
      col.addAssign(vec3(0.955, 0.99, 1.0).mul(pow(stateV, 3.0)).mul(2.2));
      // fog noir
      col.assign(mix(col, vec3(0.0, 0.0006, 0.0015), depthV.smoothstep(2.6, 7.0)));
      col.assign(aces(col.mul(1.45)));
      col.assign(pow(col, vec3(1.0 / 2.2)));
      return col;
    });

    const ballMat = new THREE.SpriteNodeMaterial();
    ballMat.positionNode = vec3(posAttr.x, posAttr.y, posAttr.z);
    ballMat.scaleNode = posAttr.w.mul(PARTICLE_SIZE * 2);
    ballMat.colorNode = colorFn();
    ballMat.opacityNode = oneMinus(step(1.0, rV)); // discard hors du disque
    ballMat.alphaTest = 0.5;
    ballMat.transparent = false;
    ballMat.depthWrite = true;

    // --- scène ---------------------------------------------------------------------
    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      CAMERA_FOV,
      host.clientWidth / host.clientHeight,
      0.02,
      50,
    );
    camera.position.copy(CAMERA_POS);
    camera.lookAt(CAMERA_LOOK);

    // lumières pour le mesh texte uniquement
    scene.add(new THREE.HemisphereLight(0xffffff, 0x0026ff, 0.55));
    const az = (48 * Math.PI) / 180;
    const el = (18 * Math.PI) / 180;
    const key = new THREE.DirectionalLight(0xffffff, 1.6);
    key.position.set(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az),
    );
    scene.add(key);
    scene.add(new THREE.AmbientLight(0x404860, 0.35));

    const balls = new THREE.Sprite(ballMat as any);
    balls.count = COUNT;
    balls.frustumCulled = false;
    scene.add(balls);

    // --- texte -----------------------------------------------------------------------
    let textMesh: THREE.Mesh | null = null;
    let fit = 1;
    const fitScale = (textWidth: number) => {
      const visibleHeight = 2 * Math.tan((camera.fov * Math.PI) / 360) * 3.1;
      const visibleWidth = visibleHeight * camera.aspect;
      return (visibleWidth * 0.62) / textWidth;
    };
    new FontLoader().load(
      "/computations/fonts/helvetiker_bold.typeface.json",
      (font: any) => {
        if (stopped) return;
        const geometry = new TextGeometry("site2dev", {
          font,
          size: 1,
          depth: 0.28,
          curveSegments: 8,
          bevelEnabled: true,
          bevelThickness: 0.045,
          bevelSize: 0.028,
          bevelSegments: 3,
        } as any);
        geometry.computeBoundingBox();
        const bb = geometry.boundingBox!;
        geometry.translate(
          -(bb.max.x + bb.min.x) / 2,
          -(bb.max.y + bb.min.y) / 2,
          -(bb.max.z + bb.min.z) / 2,
        );
        const mat = new THREE.MeshPhysicalMaterial({
          color: 0xb5b5b5,
          roughness: 0.18,
          metalness: 0.0,
          clearcoat: 2.5,
          clearcoatRoughness: 0.015,
          ior: 1.43,
        });
        textMesh = new THREE.Mesh(geometry, mat);
        fit = fitScale(bb.max.x - bb.min.x);
        textMesh.scale.setScalar(fit * 0.25);
        textMesh.position.set(0, -0.42, 0);
        scene.add(textMesh);
      },
    );

    // --- pointeur -----------------------------------------------------------------------
    const pointerWorld = new THREE.Vector3(0, 0, -10);
    const prevPointer = new THREE.Vector3(0, 0, -10);
    const pointerVel = new THREE.Vector3();
    let pointerActive = 0;
    const raycaster = new THREE.Raycaster();
    const ndc = new THREE.Vector2();
    const onMove = (e: PointerEvent) => {
      if (!renderer) return;
      const r = renderer.domElement.getBoundingClientRect();
      ndc.set(
        ((e.clientX - r.left) / r.width) * 2 - 1,
        -((e.clientY - r.top) / r.height) * 2 + 1,
      );
      raycaster.setFromCamera(ndc, camera);
      const t = -raycaster.ray.origin.y / raycaster.ray.direction.y;
      pointerWorld
        .copy(raycaster.ray.origin)
        .addScaledVector(raycaster.ray.direction, t);
      pointerActive = 1;
    };
    window.addEventListener("pointermove", onMove);
    cleanups.push(() => window.removeEventListener("pointermove", onMove));

    // --- boucle ---------------------------------------------------------------------------
    const clock = new THREE.Clock();
    const startAt = performance.now() + TEXT_DELAY_MS;
    const lightDirWorld = new THREE.Vector3(
      Math.cos(el) * Math.sin(az),
      Math.sin(el),
      Math.cos(el) * Math.cos(az),
    );
    const tmpV = new THREE.Vector3();
    const textBox = new THREE.Box3();
    let simT = 0;

    const tick = () => {
      if (stopped || !renderer || !postProcessing) return;
      const dt = Math.min(clock.getDelta(), 1 / 30);
      simT += dt * SIM_SPEED;
      const now = performance.now();
      pointerActive = Math.max(0, pointerActive - dt * 0.5);

      // caméra : brownian shake + parallaxe pointeur
      camera.position.set(
        CAMERA_POS.x + Math.sin(now * 0.00014) * 0.018 + ndc.x * 0.12,
        CAMERA_POS.y + Math.cos(now * 0.00011) * 0.012 + ndc.y * 0.06,
        CAMERA_POS.z,
      );
      camera.lookAt(CAMERA_LOOK);

      // uniforms lumière en espace vue
      uLightDirView.value.copy(lightDirWorld).applyQuaternion(camera.quaternion);
      uViewUp.value.set(0, 1, 0).applyQuaternion(camera.quaternion);

      // uniforms sim : temps, pointeur (monde three -> repère sim)
      uTime.value = simT;
      uDt.value = dt;
      uMouseActive.value = pointerActive;
      uMouse.value.set(pointerWorld.x, -pointerWorld.z, 0);
      tmpV
        .set(pointerWorld.x - prevPointer.x, -(pointerWorld.z - prevPointer.z), 0)
        .divideScalar(Math.max(dt, 1e-4))
        .clampLength(0, 8);
      pointerVel.lerp(tmpV, 0.5);
      uMouseVel.value.copy(pointerVel);
      prevPointer.copy(pointerWorld);

      // répulsion texte : OBB du mesh converti en repère sim
      const riseT = Math.max(0, Math.min(1, (now - startAt) / TEXT_RISE_MS));
      const e = easeInOutCubic(riseT);
      if (textMesh) {
        textMesh.position.y = -0.42 + 0.5 * e;
        textMesh.scale.setScalar(fit * (0.25 + 0.75 * e));
        textMesh.rotation.y = Math.sin(simT * 0.3) * 0.05 * e;
        textMesh.updateMatrixWorld();
        textBox.setFromObject(textMesh);
        uTextCenter.value.set(
          (textBox.min.x + textBox.max.x) / 2,
          -((textBox.min.z + textBox.max.z) / 2),
          (textBox.min.y + textBox.max.y) / 2,
        );
        uTextHalf.value.set(
          (textBox.max.x - textBox.min.x) / 2 + 0.02,
          (textBox.max.z - textBox.min.z) / 2 + 0.05,
          (textBox.max.y - textBox.min.y) / 2 + 0.02,
        );
      }
      uTextActive.value = textMesh ? e : 0;

      renderer.compute(computeUpdate);
      postProcessing.render();
    };

    // --- init asynchrone du renderer ---------------------------------------------------
    (async () => {
      const r = new THREE.WebGPURenderer({ antialias: true });
      await r.init();
      if (stopped) {
        r.dispose();
        return;
      }
      renderer = r;
      r.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
      r.setSize(host.clientWidth, host.clientHeight);
      host.appendChild(r.domElement);
      await r.computeAsync(computeInit);

      // post : bloom + vignette
      postProcessing = new THREE.PostProcessing(r);
      const scenePass = pass(scene, camera);
      const sceneColor = scenePass.getTextureNode();
      const bloomNode = bloom(sceneColor, 0.35, 0.5, 0.75);
      const vig = oneMinus(screenUV.sub(0.5).length().smoothstep(0.3, 0.95));
      postProcessing.outputNode = sceneColor.add(bloomNode).mul(vig.mul(0.55).add(0.45));

      r.setAnimationLoop(tick);
    })();

    const onResize = () => {
      if (!renderer) return;
      camera.aspect = host.clientWidth / host.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(host.clientWidth, host.clientHeight);
    };
    window.addEventListener("resize", onResize);
    cleanups.push(() => window.removeEventListener("resize", onResize));

    return () => {
      stopped = true;
      for (const fn of cleanups) fn();
      if (renderer) {
        renderer.setAnimationLoop(null);
        renderer.dispose();
        renderer.domElement.parentElement?.removeChild(renderer.domElement);
      }
    };
  }, []);

  return <div aria-hidden ref={hostRef} className="fixed inset-0 z-0" />;
}
