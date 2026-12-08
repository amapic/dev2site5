// Types pour les sous-chemins three/webgpu et three/tsl (non déclarés par
// @types/three en root, mais les sources typées existent dans le paquet).
declare module "three/webgpu" {
  export * from "three/src/Three.WebGPU.js";
}
declare module "three/tsl" {
  export * from "three/src/Three.TSL.js";
}
