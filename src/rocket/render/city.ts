import * as THREE from "three";
import {
  floorBase,
  FLOOR_H,
  GROUND_FLOOR,
  sideIndex,
  STREET_LENGTH,
  wireY,
  type Building,
  type BuildingStyle,
  type Level,
  type Obstacle,
  type WireObstacle,
} from "../level";
import { GeoBuilder, mulberry } from "./geom";
import type { MaterialSet } from "./materials";
import { SignAtlas } from "./signs";

export const CHUNK = 90;
const ROAD_HALF = 5.0;
const KERB = 0.16;
const DEPTH = 14;

type WallKey = "brick" | "concrete" | "plaster" | "spandrel";
type UnitKind = "brick" | "plaster" | "concrete" | "glass" | "shop" | "glassLobby";

interface UnitGeo {
  refW: number;
  refH: number;
  paneDepth: number;
  reveal: THREE.BufferGeometry;
  frame: THREE.BufferGeometry;
  trim: THREE.BufferGeometry | null;
}

interface UnitInstance {
  matrix: THREE.Matrix4;
  frameColor: THREE.Color;
  trimColor: THREE.Color;
  wallColor: THREE.Color;
  wall: WallKey;
}

interface PaneInstance {
  matrix: THREE.Matrix4;
  room: [number, number, number, number];
  dims: [number, number, number, number];
  key: number;
}

export interface CityChunk {
  index: number;
  d0: number;
  d1: number;
  group: THREE.Group;
  panes: THREE.InstancedMesh | null;
  roomAttr: THREE.InstancedBufferAttribute | null;
}

export interface LampLight {
  x: number;
  y: number;
  d: number;
}

export interface City {
  chunks: CityChunk[];
  windowIndex: Map<number, [number, number]>;
  lamps: LampLight[];
  readonly complete: boolean;
  buildNext(): CityChunk | null;
  refreshInstanced(): void;
  dispose(): void;
}

export const windowKey = (si: number, col: number, floor: number) => si * 1_000_000 + col * 32 + floor;

const FRAME_COLORS = [
  [0.82, 0.8, 0.76],
  [0.05, 0.05, 0.05],
  [0.06, 0.14, 0.1],
  [0.22, 0.13, 0.07],
  [0.38, 0.38, 0.38],
  [0.32, 0.06, 0.05],
];
const BRICK_TINTS = [
  [1, 1, 1],
  [0.78, 0.66, 0.6],
  [1.05, 0.92, 0.78],
  [0.66, 0.5, 0.45],
  [0.92, 0.82, 0.8],
];
const PLASTER_TINTS = [
  [1.0, 0.95, 0.86],
  [1.02, 0.9, 0.66],
  [0.92, 0.6, 0.46],
  [0.76, 0.82, 0.88],
  [0.78, 0.84, 0.72],
  [0.96, 0.78, 0.74],
  [0.86, 0.86, 0.84],
];
const CONCRETE_TINTS = [
  [1, 1, 1],
  [0.86, 0.86, 0.88],
  [1.06, 1.02, 0.95],
  [0.74, 0.74, 0.76],
];
const TRIM_TINTS = [
  [1.15, 1.1, 1.0],
  [0.85, 0.85, 0.85],
  [1.05, 0.9, 0.7],
];

const pickRgb = (rnd: () => number, list: number[][]) => {
  const c = list[Math.floor(rnd() * list.length)];
  return new THREE.Color(c[0], c[1], c[2]);
};

function windowSpec(style: BuildingStyle, bayW: number, rnd: () => number) {
  switch (style) {
    case "brick":
      return { w: bayW * (0.44 + rnd() * 0.08), h: 1.7 + rnd() * 0.25, sill: 0.85, reveal: 0.23, unit: "brick" as UnitKind };
    case "plaster":
      return { w: bayW * (0.46 + rnd() * 0.08), h: 1.6 + rnd() * 0.2, sill: 0.9, reveal: 0.18, unit: "plaster" as UnitKind };
    case "concrete":
      return { w: bayW * (0.58 + rnd() * 0.12), h: 1.45 + rnd() * 0.2, sill: 0.95, reveal: 0.13, unit: "concrete" as UnitKind };
    case "glass":
      return { w: bayW - 0.14, h: FLOOR_H - 0.85, sill: 0.62, reveal: 0.05, unit: "glass" as UnitKind };
  }
}

function frameBars(g: GeoBuilder, w: number, h: number, depth: number, bar: number, mull: boolean, transom: boolean) {
  const U = { x: 0, y: 0, z: -1 };
  const prof: [number, number][] = [
    [0, 0],
    [0.04, 0],
    [0.058, 0.016],
    [0.058, bar],
    [0, bar],
  ];
  const profV: [number, number][] = prof.map(([u, v]) => [u, v]);
  const along = { x: 1, y: 0, z: 0 };
  const up = { x: 0, y: 1, z: 0 };
  const hw = w / 2;
  const hh = h / 2;
  const flip: [number, number][] = prof.map(([u, v]) => [u, -v]);
  g.extrude(prof, { x: -hw, y: -hh, z: depth }, U, up, along, w, { caps: false });
  g.extrude(flip, { x: -hw, y: hh, z: depth }, U, up, along, w, { caps: false });
  g.extrude(profV, { x: -hw, y: -hh, z: depth }, U, along, up, h, { caps: false });
  g.extrude(
    prof.map(([u, v]) => [u, -v]),
    { x: hw, y: -hh, z: depth },
    U,
    along,
    up,
    h,
    { caps: false },
  );
  if (mull) {
    const m: [number, number][] = [
      [0, -bar * 0.45],
      [0.035, -bar * 0.45],
      [0.05, -bar * 0.3],
      [0.05, bar * 0.3],
      [0.035, bar * 0.45],
      [0, bar * 0.45],
    ];
    g.extrude(m, { x: 0, y: -hh, z: depth }, U, along, up, h, { caps: false });
  }
  if (transom) {
    const m: [number, number][] = [
      [0, -bar * 0.45],
      [0.035, -bar * 0.45],
      [0.05, -bar * 0.3],
      [0.05, bar * 0.3],
      [0.035, bar * 0.45],
      [0, bar * 0.45],
    ];
    g.extrude(m, { x: -hw, y: hh * 0.42, z: depth }, U, up, along, w, { caps: false });
  }
}

function buildUnit(kind: UnitKind): UnitGeo {
  const specs: Record<UnitKind, { w: number; h: number; reveal: number }> = {
    brick: { w: 1.45, h: 1.8, reveal: 0.23 },
    plaster: { w: 1.45, h: 1.7, reveal: 0.18 },
    concrete: { w: 1.9, h: 1.55, reveal: 0.13 },
    glass: { w: 2.7, h: 2.35, reveal: 0.05 },
    shop: { w: 2.5, h: 2.85, reveal: 0.16 },
    glassLobby: { w: 2.7, h: 4.0, reveal: 0.06 },
  };
  const sp = specs[kind];
  const w = sp.w;
  const h = sp.h;
  const hw = w / 2;
  const hh = h / 2;
  const rv = sp.reveal;
  const paneDepth = Math.max(0.03, rv * 0.72);

  const reveal = new GeoBuilder();
  reveal.setColor(0.68, 0.68, 0.68);
  reveal.quad({ x: -hw, y: -hh, z: 0 }, { x: -hw, y: hh, z: 0 }, { x: -hw, y: hh, z: rv }, { x: -hw, y: -hh, z: rv }, [0.85, 0.85, 0.5, 0.5]);
  reveal.quad({ x: hw, y: -hh, z: rv }, { x: hw, y: hh, z: rv }, { x: hw, y: hh, z: 0 }, { x: hw, y: -hh, z: 0 }, [0.5, 0.5, 0.85, 0.85]);
  reveal.quad({ x: -hw, y: hh, z: 0 }, { x: hw, y: hh, z: 0 }, { x: hw, y: hh, z: rv }, { x: -hw, y: hh, z: rv }, [0.7, 0.7, 0.4, 0.4]);
  reveal.quad({ x: -hw, y: -hh, z: rv }, { x: hw, y: -hh, z: rv }, { x: hw, y: -hh, z: 0 }, { x: -hw, y: -hh, z: 0 }, [0.55, 0.55, 0.9, 0.9]);

  const frame = new GeoBuilder();
  const bar = kind === "glass" || kind === "glassLobby" ? 0.06 : kind === "shop" ? 0.09 : 0.075;
  frameBars(frame, w, h, paneDepth - 0.002, bar, kind === "concrete" || kind === "shop" || kind === "glassLobby", kind === "brick" || kind === "plaster");

  let trim: GeoBuilder | null = new GeoBuilder();
  const U = { x: 0, y: 0, z: -1 };
  const up = { x: 0, y: 1, z: 0 };
  const along = { x: 1, y: 0, z: 0 };
  if (kind === "brick" || kind === "plaster" || kind === "concrete") {
    const out = kind === "concrete" ? 0.05 : 0.075;
    const t = kind === "concrete" ? 0.05 : 0.07;
    const sill: [number, number][] = [
      [-rv, -t],
      [out - 0.012, -t],
      [out, -t + 0.012],
      [out, -0.012],
      [out - 0.02, 0.0],
      [-rv * 0.6, 0.012],
      [-rv * 0.6, 0.0],
    ];
    trim.extrude(
      sill.map(([u, v]) => [u, v]),
      { x: -hw - 0.07, y: -hh, z: 0 },
      U,
      up,
      along,
      w + 0.14,
      { crease: 30 },
    );
  }
  if (kind === "brick") {
    const lt: [number, number][] = [
      [0, 0],
      [0.022, 0.0],
      [0.03, 0.01],
      [0.03, 0.19],
      [0.022, 0.2],
      [0, 0.2],
    ];
    trim.extrude(lt, { x: -hw - 0.11, y: hh, z: 0 }, U, up, along, w + 0.22, { crease: 30 });
  } else if (kind === "plaster") {
    const sur: [number, number][] = [
      [0, 0],
      [0.03, 0],
      [0.042, 0.012],
      [0.042, 0.1],
      [0.03, 0.12],
      [0, 0.12],
    ];
    trim.extrude(sur, { x: -hw - 0.12, y: hh, z: 0 }, U, up, along, w + 0.24, { crease: 30 });
    trim.extrude(
      sur.map(([u, v]) => [u, -v]),
      { x: -hw, y: -hh, z: 0 },
      U,
      along,
      up,
      h,
      { crease: 30 },
    );
    trim.extrude(sur, { x: hw, y: -hh, z: 0 }, U, along, up, h, { crease: 30 });
    const cap: [number, number][] = [
      [0, 0],
      [0.06, 0],
      [0.1, 0.05],
      [0.1, 0.1],
      [0, 0.1],
    ];
    trim.extrude(cap, { x: -hw - 0.2, y: hh + 0.12, z: 0 }, U, up, along, w + 0.4, { crease: 30 });
  } else if (kind === "shop") {
    const kick: [number, number][] = [
      [0, 0],
      [0.03, 0],
      [0.04, 0.01],
      [0.04, 0.42],
      [0.03, 0.45],
      [0, 0.45],
    ];
    trim.extrude(kick, { x: -hw, y: -hh - 0.45, z: 0 }, U, up, along, w, { crease: 30 });
  }
  if (trim.empty) trim = null;

  return {
    refW: w,
    refH: h,
    paneDepth,
    reveal: reveal.build(),
    frame: frame.build(),
    trim: trim ? trim.build() : null,
  };
}

function instanceBasis(side: 1 | -1, x: number, y: number, d: number, sx: number, sy: number) {
  const m = new THREE.Matrix4();
  if (side === 1) m.makeBasis(new THREE.Vector3(0, 0, -1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(1, 0, 0));
  else m.makeBasis(new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0), new THREE.Vector3(-1, 0, 0));
  m.scale(new THREE.Vector3(sx, sy, 1));
  m.setPosition(x, y, -d);
  return m;
}

interface ChunkParts {
  walls: Record<WallKey, GeoBuilder>;
  trim: GeoBuilder;
  frame: GeoBuilder;
  metal: GeoBuilder;
  roof: GeoBuilder;
  asphalt: GeoBuilder;
  pavement: GeoBuilder;
  curb: GeoBuilder;
  paint: GeoBuilder;
  rubber: GeoBuilder;
  cloth: GeoBuilder;
  emissive: GeoBuilder;
  glow: GeoBuilder;
  signs: GeoBuilder;
  units: Map<UnitKind, UnitInstance[]>;
  panes: PaneInstance[];
}

function newParts(): ChunkParts {
  return {
    walls: { brick: new GeoBuilder(), concrete: new GeoBuilder(), plaster: new GeoBuilder(), spandrel: new GeoBuilder() },
    trim: new GeoBuilder(),
    frame: new GeoBuilder(),
    metal: new GeoBuilder(),
    roof: new GeoBuilder(),
    asphalt: new GeoBuilder(),
    pavement: new GeoBuilder(),
    curb: new GeoBuilder(),
    paint: new GeoBuilder(),
    rubber: new GeoBuilder(),
    cloth: new GeoBuilder(),
    emissive: new GeoBuilder(),
    glow: new GeoBuilder(),
    signs: new GeoBuilder(),
    units: new Map(),
    panes: [],
  };
}

const wallKeyFor = (style: BuildingStyle): WallKey => (style === "glass" ? "spandrel" : style);

function addBuilding(level: Level, b: Building, P: ChunkParts, atlas: SignAtlas) {
  const rnd = mulberry(b.seed);
  const s = b.side;
  const si = sideIndex(s);
  const xf = s * b.facade;
  const inward = s;
  const facing = (-s) as 1 | -1;
  const wallKey = wallKeyFor(b.style);
  const W = P.walls[wallKey];
  const tint =
    b.style === "brick"
      ? pickRgb(rnd, BRICK_TINTS)
      : b.style === "plaster"
        ? pickRgb(rnd, PLASTER_TINTS).multiplyScalar(0.74)
        : b.style === "concrete"
          ? pickRgb(rnd, CONCRETE_TINTS)
          : new THREE.Color(0.55, 0.6, 0.68);
  const trimTint = b.style === "plaster" ? tint.clone().multiplyScalar(1.08) : pickRgb(rnd, TRIM_TINTS);
  const frameTint = b.style === "glass" ? new THREE.Color(0.25, 0.26, 0.28) : pickRgb(rnd, FRAME_COLORS);
  W.setColor(tint.r, tint.g, tint.b);
  P.trim.setColor(trimTint.r, trimTint.g, trimTint.b);

  const spec = windowSpec(b.style, b.bayW, rnd);
  const cols = level.cols[si].slice(b.col0, b.col0 + b.cols);
  const z0 = -b.d1;
  const z1 = -b.d0;
  const topFloors = floorBase(b.floors);
  const wall = (y0: number, y1: number, a: number, c: number) => {
    if (y1 - y0 < 0.005 || c - a < 0.005) return;
    W.rectX(xf, y0, y1, -c, -a, facing);
  };

  const glassy = b.style === "glass";
  const shopH = glassy ? 4.0 : 2.85;
  const shopY0 = glassy ? 0.12 : 0.45;
  const shopW = glassy ? b.bayW - 0.14 : Math.min(b.bayW - 0.5, 2.5);
  const unitKindGround: UnitKind = glassy ? "glassLobby" : "shop";
  const openings = (f: number) => {
    const w = f === 0 ? shopW : spec.w;
    return cols.map((c) => [c.d - w / 2, c.d + w / 2] as [number, number]);
  };

  for (let f = 0; f < b.floors; f++) {
    const yb = floorBase(f);
    const yt = floorBase(f + 1);
    const y0 = f === 0 ? shopY0 : yb + spec.sill;
    const y1 = f === 0 ? shopY0 + shopH : y0 + spec.h;
    const ops = openings(f);
    if (f === 0 && !glassy) {
      W.setColor(tint.r * 0.9, tint.g * 0.9, tint.b * 0.9);
    } else {
      W.setColor(tint.r, tint.g, tint.b);
    }
    wall(yb, y0, b.d0, b.d1);
    wall(y1, yt, b.d0, b.d1);
    let a = b.d0;
    for (const [o0, o1] of ops) {
      wall(y0, y1, a, o0);
      a = o1;
    }
    wall(y0, y1, a, b.d1);

    const unitKind = f === 0 ? unitKindGround : spec.unit;
    const list = P.units.get(unitKind) ?? [];
    P.units.set(unitKind, list);
    for (let i = 0; i < cols.length; i++) {
      const [o0, o1] = ops[i];
      const cw = o1 - o0;
      const ch = y1 - y0;
      const cd = (o0 + o1) / 2;
      const cy = (y0 + y1) / 2;
      const ref = UNIT_REF[unitKind];
      list.push({
        matrix: instanceBasis(s, xf, cy, cd, cw / ref.w, ch / ref.h),
        frameColor: frameTint,
        trimColor: trimTint,
        wallColor: tint,
        wall: wallKey,
      });
      const kind = f === 0 ? 2 : glassy || (b.style === "concrete" && b.seed % 2 === 0) ? 1 : 0;
      const pd = Math.max(0.03, ref.reveal * 0.72);
      const m = instanceBasis(s, xf + inward * (pd + 0.004), cy, cd, cw, ch);
      const roomSeed = rnd();
      const litNow = rnd() < (f === 0 ? 0.5 : 0.32);
      P.panes.push({
        matrix: m,
        room: [roomSeed, litNow ? 0 : -1, s, kind],
        dims: [cw, ch, kind === 1 ? 6 : kind === 2 ? 5 : 3.6 + rnd() * 1.8, f === 0 ? y0 : spec.sill],
        key: windowKey(si, b.col0 + i, f),
      });
      if (f === 0 && litNow) {
        const reach = 3.4;
        const xi = xf - s * reach;
        const half = cw * 0.85;
        const warm = 0.75 + 0.5 * roomSeed;
        P.glow.setColor(0.42 * warm, 0.3 * warm, 0.17 * warm);
        P.glow.quad(
          { x: xf - s * 0.05, y: 0.172, z: cd + half },
          { x: xf - s * 0.05, y: 0.172, z: cd - half },
          { x: xi, y: 0.172, z: cd - half },
          { x: xi, y: 0.172, z: cd + half },
          [1, 1, 1, 1],
          s > 0
            ? [
                [0, 0.5],
                [1, 0.5],
                [1, 1],
                [0, 1],
              ]
            : [
                [1, 0.5],
                [0, 0.5],
                [0, 1],
                [1, 1],
              ],
        );
      }
    }
  }
  W.setColor(tint.r, tint.g, tint.b);
  wall(topFloors, b.height, b.d0, b.d1);

  const U = { x: -s, y: 0, z: 0 };
  const up = { x: 0, y: 1, z: 0 };
  const alongNeg = { x: 0, y: 0, z: -1 };
  const len = b.d1 - b.d0;
  const startZ = -b.d0;
  const ext = (prof: [number, number][], y: number, under = 0.75) =>
    P.trim.extrude(prof, { x: xf, y, z: startZ }, U, up, alongNeg, len, { crease: 28, shadeLow: under });

  if (!glassy) {
    ext(
      [
        [0, 0],
        [0.06, 0.0],
        [0.075, 0.02],
        [0.075, 0.16],
        [0.06, 0.18],
        [0, 0.18],
      ],
      GROUND_FLOOR - 0.18,
    );
    P.frame.setColor(frameTint.r * 0.6, frameTint.g * 0.6, frameTint.b * 0.6);
    P.frame.box(
      Math.min(xf, xf - s * 0.05),
      3.42,
      -b.d1 + 0.05,
      Math.max(xf, xf - s * 0.05),
      4.22,
      -b.d0 - 0.05,
      0.015,
    );
    const names = Math.floor(rnd() * 1000);
    const signW = Math.min(len - 1.2, 5 + rnd() * 3);
    const signC = (b.d0 + b.d1) / 2;
    atlas.fascia(P.signs, names, s, xf - s * 0.055, 3.5, 4.14, signC - signW / 2, signC + signW / 2);
  }

  const crown = topFloors + 0.05;
  if (b.style === "brick") {
    ext(
      [
        [0, 0],
        [0.07, 0],
        [0.09, 0.03],
        [0.09, 0.12],
        [0.16, 0.16],
        [0.24, 0.2],
        [0.3, 0.27],
        [0.42, 0.3],
        [0.44, 0.34],
        [0.44, 0.42],
        [0, 0.42],
      ],
      crown,
      0.55,
    );
  } else if (b.style === "plaster") {
    ext(
      [
        [0, 0],
        [0.05, 0],
        [0.07, 0.04],
        [0.15, 0.08],
        [0.22, 0.14],
        [0.28, 0.24],
        [0.3, 0.3],
        [0, 0.3],
      ],
      crown,
      0.6,
    );
    for (let f = 1; f < b.floors; f++) {
      ext(
        [
          [0, 0],
          [0.04, 0],
          [0.05, 0.015],
          [0.05, 0.1],
          [0, 0.1],
        ],
        floorBase(f) + 0.3,
        0.8,
      );
    }
  } else if (b.style === "concrete") {
    for (let f = 1; f <= b.floors; f++) {
      ext(
        [
          [0, 0],
          [0.07, 0],
          [0.09, 0.02],
          [0.09, 0.22],
          [0.07, 0.24],
          [0, 0.24],
        ],
        floorBase(f) - 0.12,
        0.7,
      );
    }
  } else {
    P.metal.setColor(0.42, 0.44, 0.47);
    for (const c of cols) {
      const fin = b.bayW / 2;
      for (const off of [-fin, fin]) {
        const z = -(c.d + off);
        P.metal.extrude(
          [
            [0, -0.05],
            [0.16, -0.035],
            [0.18, 0],
            [0.16, 0.035],
            [0, 0.05],
          ],
          { x: xf, y: 0.1, z },
          U,
          alongNeg,
          up,
          b.height - 0.1,
          { crease: 40 },
        );
      }
    }
    for (let f = 1; f <= b.floors; f++) {
      P.metal.extrude(
        [
          [0, 0],
          [0.12, 0],
          [0.14, 0.03],
          [0.14, 0.09],
          [0, 0.09],
        ],
        { x: xf, y: floorBase(f) - 0.05, z: startZ },
        U,
        up,
        alongNeg,
        len,
        { crease: 30 },
      );
    }
  }

  P.trim.extrude(
    [
      [-0.32, 0],
      [0.06, 0],
      [0.07, 0.02],
      [0.07, 0.1],
      [0.04, 0.14],
      [-0.29, 0.14],
      [-0.33, 0.1],
    ],
    { x: xf, y: b.height - 0.02, z: startZ },
    U,
    up,
    alongNeg,
    len,
    { crease: 30 },
  );

  const party = P.walls.brick;
  const pt = pickRgb(rnd, BRICK_TINTS).multiplyScalar(0.72);
  party.setColor(pt.r, pt.g, pt.b);
  const back = xf + inward * DEPTH;
  const xa = Math.min(xf, back);
  const xb = Math.max(xf, back);
  party.rectZ(z1, xa, xb, 0, b.height, 1);
  party.rectZ(z0, xa, xb, 0, b.height, -1);
  W.setColor(tint.r * 0.92, tint.g * 0.92, tint.b * 0.92);
  W.rectX(xf + inward * 0.3, topFloors + 0.3, b.height, z0, z1, (s as 1 | -1));
  P.roof.setColor(0.42, 0.42, 0.44);
  P.roof.rectY(topFloors + 0.3, Math.min(xf + inward * 0.3, back), Math.max(xf + inward * 0.3, back), z0, z1, 1);

  addRoofClutter(b, P, rnd, xf, inward, topFloors + 0.3);
}

const UNIT_REF: Record<UnitKind, { w: number; h: number; reveal: number }> = {
  brick: { w: 1.45, h: 1.8, reveal: 0.23 },
  plaster: { w: 1.45, h: 1.7, reveal: 0.18 },
  concrete: { w: 1.9, h: 1.55, reveal: 0.13 },
  glass: { w: 2.7, h: 2.35, reveal: 0.05 },
  shop: { w: 2.5, h: 2.85, reveal: 0.16 },
  glassLobby: { w: 2.7, h: 4.0, reveal: 0.06 },
};

const tankGeo = (() => {
  const g = new THREE.CylinderGeometry(1, 1, 1, 18, 1, true);
  return g;
})();
const capGeo = new THREE.ConeGeometry(1.05, 0.5, 18, 1);
const poleGeo = new THREE.CylinderGeometry(1, 1, 1, 8, 1);
const dishGeo = (() => {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 8; i++) {
    const r = (i / 8) * 0.45;
    pts.push(new THREE.Vector2(r, r * r * 0.9));
  }
  return new THREE.LatheGeometry(pts, 16);
})();

function addRoofClutter(b: Building, P: ChunkParts, rnd: () => number, xf: number, inward: number, roofY: number) {
  const len = b.d1 - b.d0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const place = (geo: THREE.BufferGeometry, x: number, y: number, d: number, sx: number, sy: number, sz: number, B: GeoBuilder) => {
    m.compose(pos.set(x, y, -d), q.identity(), sc.set(sx, sy, sz));
    B.addGeometry(geo, m, 1, "world");
  };
  if (b.style === "brick" && rnd() < 0.45 && len > 9) {
    const d = b.d0 + len * (0.3 + rnd() * 0.4);
    const x = xf + inward * (4 + rnd() * 3);
    const r = 1.3 + rnd() * 0.5;
    P.metal.setColor(0.32, 0.22, 0.15);
    for (const [ox, oz] of [
      [-0.7, -0.7],
      [0.7, -0.7],
      [-0.7, 0.7],
      [0.7, 0.7],
    ]) place(poleGeo, x + ox * r, roofY + 0.8, d + oz * r, 0.08, 1.6, 0.08, P.metal);
    P.trim.setColor(0.42, 0.3, 0.22);
    place(tankGeo, x, roofY + 1.6 + 1.3, d, r, 2.6, r, P.trim);
    P.metal.setColor(0.2, 0.18, 0.16);
    place(capGeo, x, roofY + 1.6 + 2.6 + 0.25, d, r, 1, r, P.metal);
  }
  const ac = Math.floor(rnd() * 4);
  P.metal.setColor(0.6, 0.61, 0.6);
  for (let i = 0; i < ac; i++) {
    const d = b.d0 + 1.5 + rnd() * (len - 3);
    const x = xf + inward * (1.6 + rnd() * 5);
    const w = 0.9 + rnd() * 0.6;
    P.metal.chamferBox(x - w / 2, roofY, -d - 0.6, x + w / 2, roofY + 0.9 + rnd() * 0.3, -d + 0.6, 0.04, 0.6);
  }
  if (rnd() < 0.5) {
    const d = b.d0 + 1 + rnd() * (len - 2);
    const x = xf + inward * (1.2 + rnd() * 2.5);
    const h = 3 + rnd() * 4;
    P.metal.setColor(0.3, 0.3, 0.32);
    place(poleGeo, x, roofY + h / 2, d, 0.035, h, 0.035, P.metal);
    for (let k = 0; k < 3; k++) place(poleGeo, x, roofY + h * (0.55 + k * 0.15), d, 0.6 - k * 0.15, 0.025, 0.025, P.metal);
  }
  if (rnd() < 0.35) {
    const d = b.d0 + 1 + rnd() * (len - 2);
    const x = xf + inward * (1.0 + rnd() * 1.5);
    P.metal.setColor(0.75, 0.75, 0.74);
    place(poleGeo, x, roofY + 0.5, d, 0.03, 1.0, 0.03, P.metal);
    m.compose(pos.set(x - inward * 0.1, roofY + 1.0, -d), q.setFromEuler(new THREE.Euler(0, 0, inward * 1.2)), sc.set(1, 1, 1));
    P.metal.addGeometry(dishGeo, m, 1, "world");
  }
  if (rnd() < 0.5) {
    const d = b.d0 + 1 + rnd() * (len - 2.5);
    const x = xf + inward * (2 + rnd() * 3);
    P.metal.setColor(0.5, 0.5, 0.52);
    place(poleGeo, x, roofY + 0.6, d, 0.18, 1.2, 0.18, P.metal);
  }
}

function addStreet(level: Level, d0: number, d1: number, P: ChunkParts) {
  const zA = -d1;
  const zB = -d0;
  P.asphalt.setColor(1, 1, 1);
  P.asphalt.rectY(0, -ROAD_HALF, ROAD_HALF, zA, zB, 1);
  const crossHere = level.cross.filter((c) => c.d1 > d0 && c.d0 < d1);
  for (const c of crossHere) {
    const a = Math.max(c.d0, d0);
    const e = Math.min(c.d1, d1);
    P.asphalt.rectY(0, -70, -ROAD_HALF, -e, -a, 1);
    P.asphalt.rectY(0, ROAD_HALF, 70, -e, -a, 1);
  }
  const segs: [number, number][] = [];
  let a = d0;
  for (const c of [...crossHere].sort((p, q) => p.d0 - q.d0)) {
    if (c.d0 > a) segs.push([a, Math.min(c.d0, d1)]);
    a = Math.max(a, c.d1);
  }
  if (a < d1) segs.push([a, d1]);
  for (const [s0, s1] of segs) {
    for (const s of [-1, 1]) {
      const xk0 = s * ROAD_HALF;
      const xk1 = s * (ROAD_HALF + 0.28);
      P.curb.setColor(0.72, 0.72, 0.72);
      P.curb.chamferBox(Math.min(xk0, xk1), -0.1, -s1, Math.max(xk0, xk1), KERB, -s0, 0.03, 0.7);
      P.pavement.setColor(1, 1, 1);
      const xp0 = s * (ROAD_HALF + 0.28);
      const xp1 = s * 8.2;
      P.pavement.rectY(KERB - 0.01, Math.min(xp0, xp1), Math.max(xp0, xp1), -s1, -s0, 1);
    }
  }
  P.paint.setColor(0.85, 0.83, 0.75);
  for (let d = Math.ceil(d0 / 9) * 9; d < d1; d += 9) {
    if (crossHere.some((c) => d + 3 > c.d0 - 3 && d < c.d1 + 3)) continue;
    P.paint.rectY(0.006, -0.07, 0.07, -(d + 3), -d, 1);
  }
  for (const s of [-1, 1]) {
    for (const [s0, s1] of segs) P.paint.rectY(0.006, s * 4.65 - 0.06, s * 4.65 + 0.06, -s1, -s0, 1);
  }
  for (const c of crossHere) {
    for (const edge of [c.d0 + 1.2, c.d1 - 4.2]) {
      if (edge < d0 || edge + 3 > d1) continue;
      for (let x = -ROAD_HALF + 0.4; x < ROAD_HALF - 0.4; x += 1.0) P.paint.rectY(0.007, x, x + 0.5, -(edge + 3), -edge, 1);
    }
  }
}

function tubeAlong(B: GeoBuilder, pts: THREE.Vector3[], r: number, radial = 6) {
  const curve = new THREE.CatmullRomCurve3(pts);
  const g = new THREE.TubeGeometry(curve, Math.max(8, pts.length * 2), r, radial, false);
  B.addGeometry(g, new THREE.Matrix4(), 1, "local");
  g.dispose();
}

function addObstacle(o: Obstacle, P: ChunkParts, atlas: SignAtlas, lamps: LampLight[], level: Level) {
  const rnd = mulberry(o.seed);
  if (o.shape === "wire") {
    addWire(o, P, rnd);
    return;
  }
  const zA = -o.d1;
  const zB = -o.d0;
  const s = o.side;
  switch (o.kind) {
    case "lampPole": {
      const xc = (o.x0 + o.x1) / 2;
      const dc = (o.d0 + o.d1) / 2;
      P.metal.setColor(0.13, 0.14, 0.15);
      P.metal.addGeometry(new THREE.CylinderGeometry(0.055, 0.085, o.y1, 10), new THREE.Matrix4().makeTranslation(xc, o.y1 / 2, -dc), 1, "world");
      P.metal.addGeometry(new THREE.CylinderGeometry(0.15, 0.17, 0.5, 10), new THREE.Matrix4().makeTranslation(xc, 0.25 + KERB, -dc), 1, "world");
      break;
    }
    case "lampHead": {
      const dc = (o.d0 + o.d1) / 2;
      const inner = s === 1 ? o.x0 : o.x1;
      const outer = s === 1 ? o.x1 : o.x0;
      const yArm = o.y1 - 0.12;
      P.metal.setColor(0.13, 0.14, 0.15);
      const pts = [new THREE.Vector3(outer, o.y0 - 0.2, -dc), new THREE.Vector3(outer - s * 0.35, yArm + 0.05, -dc), new THREE.Vector3(inner + s * 0.45, yArm, -dc)];
      tubeAlong(P.metal, pts, 0.04);
      P.metal.chamferBox(Math.min(inner, inner + s * 0.62), yArm - 0.14, zA + 0.02, Math.max(inner, inner + s * 0.62), yArm + 0.06, zB - 0.02, 0.03);
      P.emissive.setColor(9, 6.8, 4.6);
      P.emissive.rectY(yArm - 0.145, Math.min(inner + s * 0.06, inner + s * 0.56), Math.max(inner + s * 0.06, inner + s * 0.56), zA + 0.06, zB - 0.06, -1);
      const lx = inner + s * 0.31;
      lamps.push({ x: lx, y: yArm - 0.2, d: dc });
      P.glow.setColor(0.55, 0.42, 0.28);
      P.glow.quad(
        { x: lx - 4.2, y: 0.03, z: -dc + 4.2 },
        { x: lx + 4.2, y: 0.03, z: -dc + 4.2 },
        { x: lx + 4.2, y: 0.03, z: -dc - 4.2 },
        { x: lx - 4.2, y: 0.03, z: -dc - 4.2 },
        [1, 1, 1, 1],
        [
          [0, 0],
          [1, 0],
          [1, 1],
          [0, 1],
        ],
      );
      const b = level.buildings.find((bb) => bb.side === s && bb.d0 <= dc && bb.d1 > dc);
      if (b) {
        const xw = s * (b.facade - 0.03);
        P.glow.setColor(0.32, 0.25, 0.17);
        P.glow.quad(
          { x: xw, y: 0, z: -dc + 3.5 },
          { x: xw, y: 0, z: -dc - 3.5 },
          { x: xw, y: 9.5, z: -dc - 3.5 },
          { x: xw, y: 9.5, z: -dc + 3.5 },
          [1, 1, 1, 1],
          [
            [0, 0.08],
            [1, 0.08],
            [1, 0.92],
            [0, 0.92],
          ],
        );
      }
      break;
    }
    case "signalPole": {
      const xc = (o.x0 + o.x1) / 2;
      const dc = (o.d0 + o.d1) / 2;
      P.metal.setColor(0.2, 0.21, 0.2);
      P.metal.addGeometry(new THREE.CylinderGeometry(0.1, 0.12, o.y1, 12), new THREE.Matrix4().makeTranslation(xc, o.y1 / 2, -dc), 1, "world");
      break;
    }
    case "signalArm": {
      const dc = (o.d0 + o.d1) / 2;
      const inner = s === 1 ? o.x0 : o.x1;
      const outer = s === 1 ? o.x1 : o.x0;
      P.metal.setColor(0.2, 0.21, 0.2);
      P.metal.chamferBox(Math.min(inner, outer), o.y1 - 0.2, -dc - 0.09, Math.max(inner, outer), o.y1 - 0.02, -dc + 0.09, 0.03);
      for (const t of [0.22, 0.62]) {
        const hx = inner + (outer - inner) * t;
        P.metal.setColor(0.08, 0.08, 0.07);
        P.metal.chamferBox(hx - 0.2, o.y0, -dc - 0.15, hx + 0.2, o.y1 - 0.2, -dc + 0.15, 0.04);
        const lit = rnd() < 0.5 ? 0 : 2;
        for (let k = 0; k < 3; k++) {
          const ly = o.y1 - 0.45 - k * 0.38;
          const on = k === lit;
          const c = k === 0 ? [8, 0.5, 0.25] : k === 1 ? [7, 4, 0.3] : [0.3, 6, 3];
          P.emissive.setColor(on ? c[0] : c[0] * 0.02, on ? c[1] : c[1] * 0.02, on ? c[2] : c[2] * 0.02);
          P.emissive.rectZ(-dc + 0.155, hx - 0.12, hx + 0.12, ly - 0.12, ly + 0.12, 1);
        }
      }
      break;
    }
    case "skybridge": {
      P.trim.setColor(0.78, 0.78, 0.8);
      P.trim.chamferBox(o.x0, o.y0, zA, o.x1, o.y0 + 0.42, zB, 0.05, 0.6);
      P.trim.chamferBox(o.x0, o.y1 - 0.38, zA - 0.1, o.x1, o.y1, zB + 0.1, 0.05, 0.6);
      P.walls.spandrel.setColor(0.3, 0.34, 0.4);
      P.walls.spandrel.rectZ(zB - 0.02, o.x0, o.x1, o.y0 + 0.42, o.y1 - 0.38, 1);
      P.walls.spandrel.rectZ(zA + 0.02, o.x0, o.x1, o.y0 + 0.42, o.y1 - 0.38, -1);
      P.metal.setColor(0.25, 0.26, 0.28);
      for (let x = o.x0 + 1.5; x < o.x1 - 0.5; x += 1.5) {
        P.metal.box(x - 0.05, o.y0 + 0.42, zB - 0.06, x + 0.05, o.y1 - 0.38, zB + 0.02);
        P.metal.box(x - 0.05, o.y0 + 0.42, zA - 0.02, x + 0.05, o.y1 - 0.38, zA + 0.06);
      }
      P.emissive.setColor(2.6, 2.3, 1.9);
      P.emissive.rectZ(zB - 0.03, o.x0 + 0.3, o.x1 - 0.3, o.y1 - 0.62, o.y1 - 0.48, 1);
      break;
    }
    case "banner": {
      const pal = [
        [0.85, 0.08, 0.1],
        [0.95, 0.7, 0.12],
        [0.05, 0.5, 0.25],
      ];
      const c = pal[Math.floor(rnd() * pal.length)];
      P.cloth.setColor(c[0], c[1], c[2]);
      const zc = (zA + zB) / 2;
      const W = o.x1 - o.x0;
      const H = o.y1 - o.y0;
      const ph = rnd() * 6.28;
      const fold = 0.05 + rnd() * 0.05;
      const surf = (u: number, v: number, off: number, out: THREE.Vector3) => {
        const s = 1 - (2 * u - 1) ** 2;
        const loose = 1 - v;
        const edge = Math.max(0, 1 - Math.min(u, 1 - u) * 7);
        return out.set(
          o.x0 + W * u,
          o.y0 + H * v - 0.24 * s - 0.08 * loose * s,
          zc + off + fold * Math.sin(u * 21 + ph) * (0.3 + 0.7 * loose) + 0.03 * Math.sin(u * 57 + ph * 2) * loose + 0.06 * edge * Math.sin(v * 7 + u * 35),
        );
      };
      const p = new THREE.Vector3();
      const pu = new THREE.Vector3();
      const pv = new THREE.Vector3();
      const nrm = new THREE.Vector3();
      const sheet = (B: GeoBuilder, u0: number, u1: number, v0: number, v1: number, off: number, nx: number, ny: number, uv: (u: number, v: number) => [number, number], shade: boolean) => {
        const base = B.vertexCount;
        for (let j = 0; j <= ny; j++)
          for (let i = 0; i <= nx; i++) {
            const u = u0 + ((u1 - u0) * i) / nx;
            const v = v0 + ((v1 - v0) * j) / ny;
            surf(u, v, off, p);
            surf(u + 1e-3, v, off, pu).sub(p);
            surf(u, v + 1e-3, off, pv).sub(p);
            nrm.crossVectors(pu, pv).normalize();
            const [tu, tv] = uv(u, v);
            B.vertex(p.x, p.y, p.z, nrm.x, nrm.y, nrm.z, tu, tv, shade ? 0.8 + 0.2 * v : 1);
          }
        for (let j = 0; j < ny; j++)
          for (let i = 0; i < nx; i++) {
            const a = base + j * (nx + 1) + i;
            B.tri(a, a + 1, a + nx + 2);
            B.tri(a, a + nx + 2, a + nx + 1);
          }
      };
      sheet(P.cloth, 0, 1, 0, 1, 0, 36, 5, (u, v) => [u, v], true);
      const [t0, s0, t1, s1] = atlas.bannerUV(Math.floor(rnd() * 3));
      const uA = 1 / W;
      const vA = 0.15 / H;
      const vB = 1 - 0.12 / H;
      P.signs.setColor(0.9, 0.9, 0.9);
      sheet(P.signs, uA, 1 - uA, vA, vB, 0.012, 30, 3, (u, v) => [t0 + ((t1 - t0) * (u - uA)) / (1 - 2 * uA), s0 + ((s1 - s0) * (v - vA)) / (vB - vA)], false);
      P.rubber.setColor(0.08, 0.08, 0.08);
      tubeAlong(P.rubber, [new THREE.Vector3(-7.8, o.y1 + 0.2, zc), new THREE.Vector3(0, o.y1 - 0.22, zc), new THREE.Vector3(7.8, o.y1 + 0.2, zc)], 0.012, 4);
      break;
    }
    case "sign": {
      const inner = s === 1 ? o.x0 : o.x1;
      const outer = s === 1 ? o.x1 - 0.3 : o.x0 + 0.3;
      P.frame.setColor(0.07, 0.07, 0.08);
      P.frame.chamferBox(Math.min(inner, outer - s * 0.25), o.y0, zA + 0.03, Math.max(inner, outer - s * 0.25), o.y1, zB - 0.03, 0.035);
      P.metal.setColor(0.15, 0.15, 0.15);
      for (const yy of [o.y0 + 0.35, o.y1 - 0.35]) P.metal.box(Math.min(outer - s * 0.25, outer), yy - 0.04, -((o.d0 + o.d1) / 2) - 0.04, Math.max(outer - s * 0.25, outer), yy + 0.04, -((o.d0 + o.d1) / 2) + 0.04);
      atlas.blade(P.signs, Math.floor(rnd() * 1000), inner, outer - s * 0.25, o.y0 + 0.12, o.y1 - 0.12, zA + 0.025, zB - 0.025);
      break;
    }
    case "balcony": {
      P.trim.setColor(0.8, 0.78, 0.74);
      const inner = s === 1 ? o.x0 : o.x1;
      const outer = s === 1 ? o.x1 : o.x0;
      P.trim.chamferBox(Math.min(inner, outer), o.y0, zA, Math.max(inner, outer), o.y0 + 0.2, zB, 0.03, 0.55);
      P.metal.setColor(0.06, 0.06, 0.06);
      const top = o.y1;
      P.metal.chamferBox(Math.min(inner, inner + s * 0.06), top - 0.06, zA, Math.max(inner, inner + s * 0.06), top, zB, 0.015);
      for (let z = zA + 0.06; z < zB - 0.03; z += 0.13) P.metal.box(inner + s * 0.01, o.y0 + 0.2, z, inner + s * 0.035, top - 0.06, z + 0.022);
      for (const zz of [zA, zB - 0.06]) P.metal.chamferBox(Math.min(inner, outer), top - 0.06, zz, Math.max(inner, outer), top, zz + 0.06, 0.012);
      break;
    }
    case "ac": {
      P.metal.setColor(0.72, 0.72, 0.7);
      const inner = s === 1 ? o.x0 : o.x1;
      const outer = s === 1 ? o.x1 - 0.3 : o.x0 + 0.3;
      P.metal.chamferBox(Math.min(inner, outer), o.y0 + 0.05, zA, Math.max(inner, outer), o.y1, zB, 0.035, 0.6);
      P.metal.setColor(0.2, 0.2, 0.2);
      P.metal.rectZ(zB + 0.003, Math.min(inner, outer) + 0.08, Math.max(inner, outer) - 0.08, o.y0 + 0.12, o.y1 - 0.08, 1);
      P.metal.setColor(0.25, 0.25, 0.25);
      P.metal.box(Math.min(inner, outer), o.y0, zA + 0.1, Math.max(inner, outer), o.y0 + 0.05, zA + 0.16);
      P.metal.box(Math.min(inner, outer), o.y0, zB - 0.16, Math.max(inner, outer), o.y0 + 0.05, zB - 0.1);
      break;
    }
    case "fireEscape": {
      P.metal.setColor(0.05, 0.05, 0.055);
      const inner = s === 1 ? o.x0 : o.x1;
      const wallX = s === 1 ? o.x1 - 0.3 : o.x0 + 0.3;
      const xa = Math.min(inner, wallX);
      const xb = Math.max(inner, wallX);
      for (let y = Math.max(GROUND_FLOOR - 0.3, o.y0); y <= o.y1 - 0.4; y += FLOOR_H) {
        P.metal.box(xa, y, zA, xb, y + 0.05, zB);
        P.metal.box(xa, y + 1.0, zA, xa + 0.04, y + 1.05, zB);
        if (s === -1) P.metal.box(xb - 0.04, y + 1.0, zA, xb, y + 1.05, zB);
        for (let z = zA; z <= zB; z += 0.55) P.metal.box(s === 1 ? xa : xb - 0.03, y + 0.05, z, s === 1 ? xa + 0.03 : xb, y + 1.0, z + 0.03);
        for (const zz of [zA, zB - 0.04]) P.metal.box(xa, y + 1.0, zz, xb, y + 1.05, zz + 0.04);
        if (y + FLOOR_H <= o.y1 - 0.4) {
          const za = zA + 0.4;
          const zb = zB - 0.4;
          tubeAlong(P.metal, [new THREE.Vector3((xa + xb) / 2, y + 0.05, za), new THREE.Vector3((xa + xb) / 2, y + FLOOR_H, zb)], 0.035, 4);
          for (let k = 1; k < 10; k++) {
            const t = k / 10;
            const zz = za + (zb - za) * t;
            const yy = y + 0.05 + FLOOR_H * t;
            P.metal.box(xa + 0.15, yy - 0.02, zz - 0.1, xb - 0.15, yy + 0.02, zz + 0.1);
          }
        }
      }
      break;
    }
    case "flag": {
      const inner = s === 1 ? o.x0 : o.x1;
      const wallX = s === 1 ? o.x1 - 0.3 : o.x0 + 0.3;
      const dc = (o.d0 + o.d1) / 2;
      P.metal.setColor(0.85, 0.85, 0.82);
      tubeAlong(P.metal, [new THREE.Vector3(wallX, o.y1 - 0.35, -dc), new THREE.Vector3(inner, o.y1 - 0.02, -dc)], 0.03, 6);
      const pal = [
        [0.82, 0.07, 0.1],
        [0.05, 0.45, 0.22],
        [0.95, 0.72, 0.12],
        [0.9, 0.88, 0.82],
      ];
      const bands = 3;
      const fx0 = wallX - s * 0.25;
      const fx1 = inner + s * 0.05;
      for (let k = 0; k < bands; k++) {
        const c = pal[(Math.floor(rnd() * 4) + k) % 4];
        P.cloth.setColor(c[0], c[1], c[2]);
        const yt = o.y1 - 0.1 - (k * 1.0) / bands;
        const yb = o.y1 - 0.1 - ((k + 1) * 1.0) / bands;
        const wob = (x: number, y: number) => -dc + 0.12 * Math.sin(x * 2.2 + y * 1.3 + o.seed);
        P.cloth.quad({ x: fx0, y: yb, z: wob(fx0, yb) }, { x: fx1, y: yb, z: wob(fx1, yb) }, { x: fx1, y: yt, z: wob(fx1, yt) }, { x: fx0, y: yt, z: wob(fx0, yt) });
      }
      break;
    }
    default:
      break;
  }
}

function addWire(o: WireObstacle, P: ChunkParts, rnd: () => number) {
  const z = -o.d0;
  const span = 8.2;
  const sample = (dy: number) => {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 16; i++) {
      const x = -span + (2 * span * i) / 16;
      pts.push(new THREE.Vector3(x, wireY(o, Math.max(-7.9, Math.min(7.9, x))) + dy, z));
    }
    return pts;
  };
  P.rubber.setColor(0.04, 0.04, 0.045);
  const r = o.kind === "lights" ? 0.012 : 0.024;
  for (let k = 0; k < o.strands; k++) {
    const dy = (k - (o.strands - 1) / 2) * 0.56;
    tubeAlong(P.rubber, sample(dy), r, 5);
  }
  P.metal.setColor(0.2, 0.2, 0.2);
  for (const sx of [-1, 1]) P.metal.chamferBox(sx * 7.85 - 0.12, o.y - 0.1 - (o.strands - 1) * 0.3, z - 0.08, sx * 7.85 + 0.12, o.y + 0.1 + (o.strands - 1) * 0.3, z + 0.08, 0.02);
  if (o.kind === "lights") {
    const palettes = [
      [
        [9, 6, 2.6],
        [9, 6, 2.6],
      ],
      [
        [9, 1.2, 0.8],
        [1.2, 7, 2],
        [9, 6.5, 1.5],
        [1.5, 3, 9],
      ],
      [
        [9, 6.5, 3],
        [9, 1.5, 1],
      ],
    ];
    const pal = palettes[Math.floor(rnd() * palettes.length)];
    const bulb = new THREE.IcosahedronGeometry(0.055, 1);
    let i = 0;
    for (let x = -7.4; x <= 7.4; x += 0.55) {
      const c = pal[i++ % pal.length];
      const k = 0.7 + rnd() * 0.5;
      P.emissive.setColor(c[0] * k, c[1] * k, c[2] * k);
      P.emissive.addGeometry(bulb, new THREE.Matrix4().makeTranslation(x, wireY(o, x) - 0.09, z), 1, "none");
    }
    bulb.dispose();
  }
}

function buildChunk(
  level: Level,
  index: number,
  mats: MaterialSet,
  atlas: SignAtlas,
  units: Map<UnitKind, UnitGeo>,
  lamps: LampLight[],
  size: number,
  inst: (m: THREE.Material) => THREE.Material,
): CityChunk {
  const d0 = index * size;
  const d1 = d0 + size;
  const P = newParts();
  for (const b of level.buildings) if (b.d0 >= d0 && b.d0 < d1) addBuilding(level, b, P, atlas);
  if (index === 0) for (const b of level.buildings) if (b.d0 < 0) addBuilding(level, b, P, atlas);
  addStreet(level, index === 0 ? -120 : d0, d1, P);
  for (const o of level.obstacles) if (o.d0 >= d0 && o.d0 < d1) addObstacle(o, P, atlas, lamps, level);
  for (const c of level.cross) if (c.d0 >= d0 && c.d0 < d1) addCrossStreetBlocks(c.d0, c.d1, P, Math.floor(c.d0 / CHUNK));

  const group = new THREE.Group();
  group.name = `chunk-${index}`;
  const add = (B: GeoBuilder, m: THREE.Material, name: string) => {
    if (B.empty) return;
    const mesh = new THREE.Mesh(B.build(), m);
    mesh.name = name;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  };
  add(P.walls.brick, mats.brick, "brick");
  add(P.walls.concrete, mats.concrete, "concrete");
  add(P.walls.plaster, mats.plaster, "plaster");
  add(P.walls.spandrel, mats.spandrel, "spandrel");
  add(P.trim, mats.trim, "trim");
  add(P.frame, mats.frame, "frame");
  add(P.metal, mats.metal, "metal");
  add(P.roof, mats.roof, "roof");
  add(P.asphalt, mats.asphalt, "asphalt");
  add(P.pavement, mats.pavement, "pavement");
  add(P.curb, mats.curb, "curb");
  add(P.paint, mats.paint, "paint");
  add(P.rubber, mats.rubber, "rubber");
  add(P.cloth, mats.cloth, "cloth");
  add(P.emissive, mats.emissive, "emissive");
  add(P.signs, atlas.material, "signs");
  if (!P.glow.empty) {
    const mesh = new THREE.Mesh(P.glow.build(), mats.glow);
    mesh.renderOrder = 2;
    mesh.matrixAutoUpdate = false;
    group.add(mesh);
  }

  for (const [kind, list] of P.units) {
    if (list.length === 0) continue;
    const u = units.get(kind)!;
    const byWall = new Map<WallKey, UnitInstance[]>();
    for (const it of list) {
      const arr = byWall.get(it.wall) ?? [];
      arr.push(it);
      byWall.set(it.wall, arr);
    }
    for (const [wall, arr] of byWall) {
      const rm = new THREE.InstancedMesh(u.reveal, inst(mats[wall]), arr.length);
      arr.forEach((it, i) => {
        rm.setMatrixAt(i, it.matrix);
        rm.setColorAt(i, it.wallColor);
      });
      rm.computeBoundingSphere();
      group.add(rm);
    }
    const fm = new THREE.InstancedMesh(u.frame, inst(mats.frame), list.length);
    list.forEach((it, i) => {
      fm.setMatrixAt(i, it.matrix);
      fm.setColorAt(i, it.frameColor);
    });
    fm.computeBoundingSphere();
    group.add(fm);
    if (u.trim) {
      const tm = new THREE.InstancedMesh(u.trim, inst(mats.trim), list.length);
      list.forEach((it, i) => {
        tm.setMatrixAt(i, it.matrix);
        tm.setColorAt(i, it.trimColor);
      });
      tm.computeBoundingSphere();
      group.add(tm);
    }
  }

  let panes: THREE.InstancedMesh | null = null;
  let roomAttr: THREE.InstancedBufferAttribute | null = null;
  if (P.panes.length) {
    const geo = new THREE.PlaneGeometry(1, 1);
    geo.rotateY(Math.PI);
    const room = new Float32Array(P.panes.length * 4);
    const dims = new Float32Array(P.panes.length * 4);
    P.panes.forEach((p, i) => {
      room.set(p.room, i * 4);
      dims.set(p.dims, i * 4);
    });
    roomAttr = new THREE.InstancedBufferAttribute(room, 4);
    roomAttr.setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute("aRoom", roomAttr);
    geo.setAttribute("aDims", new THREE.InstancedBufferAttribute(dims, 4));
    panes = new THREE.InstancedMesh(geo, mats.window, P.panes.length);
    P.panes.forEach((p, i) => panes!.setMatrixAt(i, p.matrix));
    panes.computeBoundingSphere();
    panes.name = "panes";
    group.add(panes);
  }
  group.updateMatrixWorld(true);
  const chunk: CityChunk = { index, d0, d1, group, panes, roomAttr };
  (chunk as CityChunk & { keys: number[] }).keys = P.panes.map((p) => p.key);
  return chunk;
}

function addCrossStreetBlocks(c0: number, c1: number, P: ChunkParts, index: number) {
  const rnd = mulberry(Math.floor(c0 * 1000) ^ (index * 7919));
  for (const s of [-1, 1]) {
    for (const [z, facing] of [
      [-c0, -1],
      [-c1, 1],
    ] as const) {
      let x = s * 8.2;
      while (Math.abs(x) < 60) {
        const w = 8 + rnd() * 12;
        const floors = 3 + Math.floor(rnd() * 8);
        const h = floorBase(floors) + 0.8;
        const styles: WallKey[] = ["brick", "plaster", "concrete", "brick"];
        const key = styles[Math.floor(rnd() * styles.length)];
        const tint = key === "brick" ? pickRgb(rnd, BRICK_TINTS) : key === "plaster" ? pickRgb(rnd, PLASTER_TINTS) : pickRgb(rnd, CONCRETE_TINTS);
        const B = P.walls[key];
        B.setColor(tint.r, tint.g, tint.b);
        const xa = Math.min(x, x + s * w);
        const xb = Math.max(x, x + s * w);
        B.rectZ(z, xa, xb, 0, h, facing as 1 | -1);
        const zb = z - facing * 12;
        const pb = pickRgb(rnd, BRICK_TINTS).multiplyScalar(0.7);
        P.walls.brick.setColor(pb.r, pb.g, pb.b);
        P.walls.brick.box(xa, 0, Math.min(z, zb), xb, h, Math.max(z, zb), 0, 1, facing === 1 ? "pzny" : "nzny");
        P.trim.setColor(0.9, 0.88, 0.82);
        P.trim.chamferBox(xa, h - 0.05, Math.min(z, z + facing * 0.35), xb, h + 0.12, Math.max(z, z + facing * 0.35), 0.03);
        const bays = Math.max(1, Math.floor(w / 3));
        for (let f = 0; f < floors; f++) {
          for (let i = 0; i < bays; i++) {
            const cx = xa + (i + 0.5) * (w / bays);
            const y0 = f === 0 ? 0.5 : floorBase(f) + 0.9;
            const hh = f === 0 ? 2.6 : 1.6;
            const ww = f === 0 ? 2.2 : 1.3;
            const m = new THREE.Matrix4();
            if (facing === 1) m.makeBasis(new THREE.Vector3(-1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, -1));
            else m.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 1, 0), new THREE.Vector3(0, 0, 1));
            m.scale(new THREE.Vector3(ww, hh, 1));
            m.setPosition(cx, y0 + hh / 2, z - facing * 0.12);
            P.panes.push({
              matrix: m,
              room: [rnd(), rnd() < 0.3 ? 0.0 : -1, 1, f === 0 ? 2 : 0],
              dims: [ww, hh, 4, f === 0 ? 0.5 : 0.9],
              key: -1,
            });
            B.setColor(tint.r * 0.6, tint.g * 0.6, tint.b * 0.6);
            const xr0 = cx - ww / 2;
            const xr1 = cx + ww / 2;
            const zr = z - facing * 0.12;
            B.rectX(xr0, y0, y0 + hh, Math.min(z, zr), Math.max(z, zr), 1);
            B.rectX(xr1, y0, y0 + hh, Math.min(z, zr), Math.max(z, zr), -1);
            B.rectY(y0 + hh, xr0, xr1, Math.min(z, zr), Math.max(z, zr), -1);
            B.rectY(y0, xr0, xr1, Math.min(z, zr), Math.max(z, zr), 1);
            B.setColor(tint.r, tint.g, tint.b);
          }
        }
        x += s * w;
      }
    }
  }
}

export async function buildCity(
  level: Level,
  mats: MaterialSet,
  atlas: SignAtlas,
  onChunk?: (c: CityChunk, i: number, n: number) => void,
  yieldEvery = 1,
  size = CHUNK,
  initial = Infinity,
): Promise<City> {
  const units = new Map<UnitKind, UnitGeo>();
  for (const k of ["brick", "plaster", "concrete", "glass", "shop", "glassLobby"] as UnitKind[]) units.set(k, buildUnit(k));
  const chunks: CityChunk[] = [];
  const windowIndex = new Map<number, [number, number]>();
  const lamps: LampLight[] = [];
  const instanced = new Map<THREE.Material, THREE.Material>();
  const inst = (m: THREE.Material) => {
    let c = instanced.get(m);
    if (!c) {
      c = m.clone();
      c.onBeforeCompile = m.onBeforeCompile;
      c.customProgramCacheKey = m.customProgramCacheKey;
      instanced.set(m, c);
    }
    return c;
  };
  const n = Math.ceil(STREET_LENGTH / size);
  const first = Math.min(n, initial);
  let next = 0;
  const buildOne = () => {
    const i = next++;
    const c = buildChunk(level, i, mats, atlas, units, lamps, size, inst);
    const keys = (c as CityChunk & { keys: number[] }).keys;
    keys.forEach((k, j) => {
      if (k >= 0) windowIndex.set(k, [i, j]);
    });
    chunks.push(c);
    onChunk?.(c, i, first);
    return c;
  };
  while (next < first) {
    buildOne();
    if (yieldEvery > 0 && (next - 1) % yieldEvery === 0) await new Promise((r) => setTimeout(r, 0));
  }
  return {
    chunks,
    windowIndex,
    lamps,
    get complete() {
      return next >= n;
    },
    buildNext() {
      return next < n ? buildOne() : null;
    },
    refreshInstanced() {
      for (const [m, c] of instanced) c.copy(m);
    },
    dispose() {
      for (const c of chunks) {
        c.group.traverse((o) => {
          const mesh = o as THREE.Mesh;
          if (mesh.geometry && !Array.from(units.values()).some((u) => u.reveal === mesh.geometry || u.frame === mesh.geometry || u.trim === mesh.geometry))
            mesh.geometry.dispose();
        });
      }
      for (const m of instanced.values()) m.dispose();
      for (const u of units.values()) {
        u.reveal.dispose();
        u.frame.dispose();
        u.trim?.dispose();
      }
    },
  };
}
