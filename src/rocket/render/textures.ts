import * as THREE from "three";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

export type SurfaceName = "brick" | "concrete" | "plaster" | "asphalt" | "metal" | "pavement";

export const SURFACE_SIZE: Record<SurfaceName, number> = {
  brick: 1.4,
  concrete: 2.7,
  plaster: 3.0,
  asphalt: 2.1,
  metal: 1.2,
  pavement: 2.1,
};

export interface Surface {
  map: THREE.Texture;
  normalMap: THREE.Texture;
  arm: THREE.Texture;
}

function solid(r: number, g: number, b: number, srgb: boolean) {
  const t = new THREE.DataTexture(new Uint8Array([r, g, b, 255]), 1, 1);
  t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.needsUpdate = true;
  return t;
}

export class TextureBank {
  readonly placeholder: Surface;
  private users = new Map<SurfaceName, ((s: Surface) => void)[]>();
  readonly loaded = new Map<SurfaceName, Surface>();
  base = "/rocket/";

  constructor() {
    this.placeholder = {
      map: solid(255, 255, 255, true),
      normalMap: solid(128, 128, 255, false),
      arm: solid(255, 235, 0, false),
    };
  }

  use(name: SurfaceName, apply: (s: Surface) => void) {
    const ready = this.loaded.get(name);
    apply(ready ?? this.placeholder);
    const list = this.users.get(name) ?? [];
    list.push(apply);
    this.users.set(name, list);
  }

  async loadSurfaces(renderer: THREE.WebGLRenderer, names: SurfaceName[]) {
    const loader = new KTX2Loader().setTranscoderPath(`${this.base}basis/`).detectSupport(renderer);
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const one = (file: string, srgb: boolean, size: number) =>
      loader.loadAsync(`${this.base}tex/${file}.ktx2`).then((t) => {
        t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
        t.wrapS = t.wrapT = THREE.RepeatWrapping;
        t.anisotropy = aniso;
        t.repeat.set(1 / size, 1 / size);
        t.needsUpdate = true;
        return t;
      });
    await Promise.all(
      names.map(async (name) => {
        try {
          const size = SURFACE_SIZE[name];
          const [map, normalMap, arm] = await Promise.all([
            one(`${name}_diff`, true, size),
            one(`${name}_nor`, false, size),
            one(`${name}_arm`, false, size),
          ]);
          const s = { map, normalMap, arm };
          for (const t of [map, normalMap, arm]) renderer.initTexture(t);
          this.loaded.set(name, s);
          for (const f of this.users.get(name) ?? []) f(s);
        } catch (e) {
          console.warn(`[rocket] texture set ${name} failed`, e);
        }
      }),
    );
    loader.dispose();
  }

  async loadEnvironment(renderer: THREE.WebGLRenderer): Promise<THREE.Texture | null> {
    try {
      const hdr = await new HDRLoader().setDataType(THREE.HalfFloatType).loadAsync(`${this.base}env/night_1k.hdr`);
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pmrem = new THREE.PMREMGenerator(renderer);
      const rt = pmrem.fromEquirectangular(hdr);
      hdr.dispose();
      pmrem.dispose();
      return rt.texture;
    } catch (e) {
      console.warn("[rocket] environment failed", e);
      return null;
    }
  }
}
