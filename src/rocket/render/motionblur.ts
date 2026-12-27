import * as THREE from "three";
import { Effect, EffectAttribute } from "postprocessing";

const FRAG = `
uniform mat4 uInvViewProj;
uniform mat4 uPrevViewProj;
uniform float uStrength;
uniform vec3 uMask;
uniform float uAspect;

void mainImage(const in vec4 inputColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
  if (uStrength <= 0.0 || depth >= 1.0) {
    outputColor = inputColor;
    return;
  }
  vec4 ndc = vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0);
  vec4 world = uInvViewProj * ndc;
  world /= world.w;
  vec4 prev = uPrevViewProj * world;
  vec2 prevUv = prev.xy / prev.w * 0.5 + 0.5;
  vec2 vel = (uv - prevUv) * uStrength;
  float len = length(vel);
  float maxLen = 0.2;
  if (len > maxLen) vel *= maxLen / len;
  vec2 dm = (uv - uMask.xy) * vec2(uAspect, 1.0);
  float keep = smoothstep(uMask.z, uMask.z * 1.8, length(dm));
  vel *= keep;
  if (length(vel) < 0.0006) {
    outputColor = inputColor;
    return;
  }
  float j = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
  vec4 acc = vec4(0.0);
  for (int i = 0; i < SAMPLES; i++) {
    float t = (float(i) + j) / float(SAMPLES) - 0.5;
    acc += texture2D(inputBuffer, uv - vel * t);
  }
  outputColor = acc / float(SAMPLES);
}
`;

export class MotionBlurEffect extends Effect {
  private prev = new THREE.Matrix4();
  private cur = new THREE.Matrix4();
  private hasPrev = false;

  constructor(samples = 8) {
    super("MotionBlurEffect", FRAG, {
      attributes: EffectAttribute.CONVOLUTION | EffectAttribute.DEPTH,
      defines: new Map([["SAMPLES", String(samples)]]),
      uniforms: new Map<string, THREE.Uniform>([
        ["uInvViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["uPrevViewProj", new THREE.Uniform(new THREE.Matrix4())],
        ["uStrength", new THREE.Uniform(0.5)],
        ["uMask", new THREE.Uniform(new THREE.Vector3(0.5, 0.5, 0))],
        ["uAspect", new THREE.Uniform(1)],
      ]),
    });
  }

  set strength(v: number) {
    this.uniforms.get("uStrength")!.value = v;
  }

  setMask(x: number, y: number, radius: number, aspect: number) {
    (this.uniforms.get("uMask")!.value as THREE.Vector3).set(x, y, radius);
    this.uniforms.get("uAspect")!.value = aspect;
  }

  track(camera: THREE.Camera) {
    camera.updateMatrixWorld();
    this.cur.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    if (!this.hasPrev) {
      this.prev.copy(this.cur);
      this.hasPrev = true;
    }
    (this.uniforms.get("uPrevViewProj")!.value as THREE.Matrix4).copy(this.prev);
    (this.uniforms.get("uInvViewProj")!.value as THREE.Matrix4).copy(this.cur).invert();
    this.prev.copy(this.cur);
  }

  reset() {
    this.hasPrev = false;
  }
}
