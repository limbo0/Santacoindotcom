import * as THREE from "three";
import { Pass, type EffectComposer } from "postprocessing";

export const PARTICLE_LAYER = 1;

export class ParticlePass extends Pass {
  constructor(
    private composer: EffectComposer,
    scene: THREE.Scene,
    camera: THREE.Camera,
  ) {
    super("ParticlePass", scene, camera);
    this.needsSwap = false;
  }

  render(renderer: THREE.WebGLRenderer, inputBuffer: THREE.WebGLRenderTarget) {
    const depth = (this.composer as unknown as { depthRenderTarget: THREE.WebGLRenderTarget | null }).depthRenderTarget;
    const props = renderer.properties as unknown as { get(o: object): { __webglFramebuffer?: WebGLFramebuffer } };
    const gl = renderer.getContext() as WebGL2RenderingContext;
    renderer.setRenderTarget(inputBuffer);
    if (depth) {
      const src = props.get(depth).__webglFramebuffer;
      const dst = props.get(inputBuffer).__webglFramebuffer;
      if (src && dst) {
        gl.bindFramebuffer(gl.READ_FRAMEBUFFER, src);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, dst);
        gl.blitFramebuffer(0, 0, depth.width, depth.height, 0, 0, inputBuffer.width, inputBuffer.height, gl.DEPTH_BUFFER_BIT, gl.NEAREST);
        renderer.setRenderTarget(inputBuffer);
      }
    }
    const cam = this.camera!;
    const scene = this.scene!;
    const mask = cam.layers.mask;
    const background = scene.background;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    scene.background = null;
    cam.layers.set(PARTICLE_LAYER);
    renderer.render(scene, cam);
    cam.layers.mask = mask;
    scene.background = background;
    renderer.autoClear = autoClear;
  }
}
