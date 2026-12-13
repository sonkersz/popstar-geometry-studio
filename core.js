"use strict";
const TAU = Math.PI * 2,
  N = 72;
const defaults = {
  seed: 1042,
  unit: 1,
  diameter: 55,
  height: 50,
  lobes: 5,
  asymmetry: 65,
  lobeSize: 70,
  smoothness: 70,
  pipeOD: 25,
  clearance: 0.25,
  wall: 3.2,
  depth: 25,
  chamfer: 1.2,
  hole: 0,
};
const specs = {
  seed: [0, 2147483647, 1],
  unit: [1, 999999, 1],
  diameter: [40, 90, 1],
  height: [30, 90, 1],
  lobes: [2, 8, 1],
  asymmetry: [0, 100, 1],
  lobeSize: [0, 100, 1],
  smoothness: [0, 100, 1],
  pipeOD: [10, 50, 0.1],
  clearance: [-1, 2, 0.05],
  wall: [2.4, 8, 0.1],
  depth: [12, 50, 1],
  chamfer: [0, 2, 0.1],
  hole: [0, 24, 1],
};
function clean(p) {
  let q = {};
  for (let k in defaults) {
    let [lo, hi, step] = specs[k],
      v = Number(p[k]);
    if (!Number.isFinite(v)) v = defaults[k];
    q[k] = Math.max(lo, Math.min(hi, v));
    if (step === 1) q[k] = Math.round(q[k]);
  }
  return q;
}
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function smooth(t) {
  t = Math.max(0, Math.min(1, t));
  return t * t * (3 - 2 * t);
}
function radial(input, growth = 0) {
  let p = clean(input),
    r = (p.pipeOD + p.clearance) / 2,
    outer = r + p.wall,
    roof = p.depth + r,
    base = roof + p.wall + 1;
  let radius = Math.max(outer, p.diameter / 2),
    random = rng(p.seed),
    individual = rng((p.seed ^ Math.imul(p.unit, 0x9e3779b1)) >>> 0),
    phase = Array.from({ length: 8 }, () => random() * TAU),
    amp = Array.from({ length: 8 }, () => 0.65 + random() * 0.35),
    uPhase = Array.from({ length: 4 }, () => individual() * TAU),
    uAmp = 0.65 + individual() * 0.55;
  let v = [],
    f = [],
    prev = null;
  function ring(z, fn) {
    let now = [];
    for (let j = 0; j < N; j++) {
      let a = (j * TAU) / N,
        rr = fn(a);
      now.push(v.length);
      v.push([rr * Math.cos(a), rr * Math.sin(a), z]);
    }
    connect(now);
    prev = now;
  }
  function pole(z) {
    let now = [v.length];
    v.push([0, 0, z]);
    connect(now);
    prev = now;
  }
  function connect(now) {
    if (!prev) return;
    for (let j = 0; j < N; j++) {
      let k = (j + 1) % N;
      if (prev.length === 1) f.push([prev[0], now[k], now[j]]);
      else if (now.length === 1) f.push([prev[j], prev[k], now[0]]);
      else f.push([prev[j], prev[k], now[k]], [prev[j], now[k], now[j]]);
    }
  }
  // Internal tapered roof, bore, entry chamfer and annular mouth. Traverse inside downward then outside upward.
  pole(roof);
  ring(p.depth, () => r);
  let ch = Math.min(p.chamfer, p.wall - 0.8);
  if (ch > 0) ring(ch, () => r);
  ring(0, () => r + ch);
  ring(0, () => outer);
  ring(base, () => outer);

  function body(a, t, g) {
    let env = Math.sin((Math.PI * t) / 1.06);
    let swell = smooth(t / 0.27);
    let end = smooth((t - 0.62) / 0.38);
    let raw = radius * (0.82 + 0.18 * Math.sin(Math.PI * t));
    let l = ((0.2 * p.lobeSize) / 100) * (1 - (0.6 * g) / 8);
    let asym = (0.15 * p.asymmetry) / 100;
    let soft = 1 - (0.65 * p.smoothness) / 100;
    let w =
      l *
        amp[0] *
        Math.sin(p.lobes * a + phase[0] + t * (phase[1] - Math.PI) * 0.75) +
      asym * amp[2] * Math.cos(a + phase[2] + t * 2.1) +
      l * 0.45 * Math.sin(2 * a + phase[3] + t * 4) +
      soft * l * 0.35 * Math.cos((p.lobes + 1) * a + phase[4] - t * 3) +
      l * 0.85 * uAmp * Math.sin(2 * a + uPhase[0] + t * 3.2) +
      l * 0.7 * Math.cos(3 * a + uPhase[1] - t * 4) +
      asym * 0.65 * Math.sin(a + uPhase[2] + t * 6);
    let rr = (outer * (1 - swell) + raw * (1 + w) * swell) * (1 - end); // rounded root, broad lobes, taper to tip
    return Math.max(0.01, rr + g * Math.sin(Math.PI * t));
  }
  let steps = Math.ceil(p.height / 1.15);
  for (let k = 1; k < steps; k++) {
    let t = k / steps;
    ring(base + t * p.height, (a) => body(a, t, growth));
  }
  pole(base + p.height);
  return {
    v,
    f,
    p,
    base,
    radius,
    descriptor: Array.from({ length: 9 }, (_, k) =>
      Array.from(
        { length: 36 },
        (_, j) => body((j * TAU) / 36, (k + 1) / 11, 0) / radius,
      ),
    ),
  };
}
function validate(m) {
  let unique = new Set(m.v.map((v) => v.map(Math.fround).join(",")));
  let collision = unique.size !== m.v.length;
  let edges = new Map(),
    vol = 0,
    deg = 0;
  for (let [a, b, c] of m.f) {
    let A = m.v[a],
      B = m.v[b],
      C = m.v[c];
    let u = B.map((x, i) => x - A[i]),
      w = C.map((x, i) => x - A[i]),
      n = [
        u[1] * w[2] - u[2] * w[1],
        u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0],
      ];
    if (Math.hypot(...n) < 1e-8) deg++;
    vol +=
      (A[0] * (B[1] * C[2] - B[2] * C[1]) +
        A[1] * (B[2] * C[0] - B[0] * C[2]) +
        A[2] * (B[0] * C[1] - B[1] * C[0])) /
      6;
    for (let [x, y] of [
      [a, b],
      [b, c],
      [c, a],
    ]) {
      let key = x < y ? x + "," + y : y + "," + x;
      let e = edges.get(key) || [0, 0];
      e[0]++;
      e[1] += x < y ? 1 : -1;
      edges.set(key, e);
    }
  }
  let boundary = 0,
    winding = 0;
  for (let [count, balance] of edges.values()) {
    if (count !== 2) boundary++;
    if (balance !== 0) winding++;
  }
  return {
    valid: !collision && !boundary && !winding && !deg && vol > 0,
    boundary,
    winding,
    deg,
    vol,
  };
}
function stl(m) {
  let test = validate(m);
  if (!test.valid) throw Error("Mesh failed topology checks");
  let b = new ArrayBuffer(84 + 50 * m.f.length),
    d = new DataView(b);
  d.setUint32(80, m.f.length, true);
  let off = 84;
  for (let face of m.f) {
    let [a, c, e] = face.map((i) => m.v[i]),
      u = c.map((x, i) => x - a[i]),
      w = e.map((x, i) => x - a[i]),
      n = [
        u[1] * w[2] - u[2] * w[1],
        u[2] * w[0] - u[0] * w[2],
        u[0] * w[1] - u[1] * w[0],
      ],
      len = Math.hypot(...n) || 1;
    for (let x of [...n.map((x) => x / len), ...a, ...c, ...e]) {
      d.setFloat32(off, x, true);
      off += 4;
    }
    off += 2;
  }
  return new Uint8Array(b);
}
function batchID(p) {
  return "PS-B" + String(p.seed).padStart(6, "0");
}
function uid(p) {
  return batchID(p) + "-U" + String(p.unit).padStart(4, "0");
}
function crc32(a) {
  let c = ~0;
  for (let x of a) {
    c ^= x;
    for (let i = 0; i < 8; i++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0);
  }
  return ~c >>> 0;
}
function zip(files) {
  let enc = new TextEncoder(),
    chunks = [],
    central = [],
    offset = 0,
    cs = 0;
  for (let [name, data] of files) {
    let n = enc.encode(name),
      d = typeof data === "string" ? enc.encode(data) : data,
      crc = crc32(d),
      h = new Uint8Array(30 + n.length),
      v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true);
    v.setUint16(4, 20, true);
    v.setUint16(12, 33, true);
    v.setUint32(14, crc, true);
    v.setUint32(18, d.length, true);
    v.setUint32(22, d.length, true);
    v.setUint16(26, n.length, true);
    h.set(n, 30);
    chunks.push(h, d);
    let c = new Uint8Array(46 + n.length),
      w = new DataView(c.buffer);
    w.setUint32(0, 0x02014b50, true);
    w.setUint16(4, 20, true);
    w.setUint16(6, 20, true);
    w.setUint16(14, 33, true);
    w.setUint32(16, crc, true);
    w.setUint32(20, d.length, true);
    w.setUint32(24, d.length, true);
    w.setUint16(28, n.length, true);
    w.setUint32(42, offset, true);
    c.set(n, 46);
    central.push(c);
    cs += c.length;
    offset += h.length + d.length;
  }
  let e = new Uint8Array(22),
    q = new DataView(e.buffer);
  q.setUint32(0, 0x06054b50, true);
  q.setUint16(8, files.length, true);
  q.setUint16(10, files.length, true);
  q.setUint32(12, cs, true);
  q.setUint32(16, offset, true);
  return new Blob([...chunks, ...central, e], { type: "application/zip" });
}
import init from "./lib/manifold.js";
const wasm = await init();
wasm.setup();
const M = wasm.Manifold;
export const canopy = "canopy-v3";
const version = "reef-v4",
  legacy = "radial-batch-v2";
const families = [
  ["Fork", [-58, 58, 178]],
  ["Arc", [-105, -36, 36, 105]],
  ["Cross", [0, 85, 180, 265]],
  ["Fan", [-89, -31, 30, 89, 202]],
  ["Wing", [0, 47, 177, 230]],
  ["Crown", [0, 65, 116, 185, 250, 308]],
  ["Twin", [0, 135, 213]],
  ["Trident", [-65, 0, 65, 185]],
];
const reefFamilies = families.slice();
reefFamilies[0] = ["Antler", [-50, 74, 184]];
reefFamilies[1] = ["Fold", [112, 180, 239]];
reefFamilies[4] = ["Elkhorn", [0, 74, 182, 269]];
reefFamilies[6] = ["Scroll", [92, 143, 217, 268]];
function family(p, algorithm = version) {
  return (algorithm === canopy ? families : reefFamilies)[
    p.seed % families.length
  ];
}
function plan(p, algorithm = version) {
  let [, layout] = family(p, algorithm),
    r = rng(p.seed),
    u = rng(p.seed ^ Math.imul(p.unit, 0x9e3779b1));
  let count = Math.max(2, layout.length + p.lobes - 5),
    scale = p.diameter / 55;
  let angles = layout.slice(0, count);
  while (angles.length < count) {
    let gaps = angles.map((a, i) => (angles[i + 1] ?? angles[0] + 360) - a);
    let i = gaps.indexOf(Math.max(...gaps));
    angles.splice(i + 1, 0, angles[i] + gaps[i] / 2);
  }
  let spread = 0.36 + p.asymmetry * 0.009 + (algorithm === version ? 0.26 : 0),
    dominant = Math.floor(u() * count);
  return angles.map((angle, i) => {
    let a =
      ((angle +
        (r() - 0.5) * 17 +
        (u() - 0.5) * Math.min(40, 170 / count) * spread) *
        TAU) /
      360;
    let reach =
      (0.84 + r() * 0.28) *
      (i === dominant ? 1.37 : 1 + (u() - 0.55) * 0.99 * spread);
    let radius = Math.max(
      6,
      (6.3 + 5.7 * u()) * (0.7 + p.lobeSize * 0.004) * Math.sqrt(scale),
    );
    let length = scale * (17 + p.lobeSize * 0.105) * reach;
    let height = Math.max(
      radius + 4,
      p.height * (0.48 + 0.26 * r() + 0.42 * (u() - 0.5)) +
        (i === dominant ? 5 : 0),
    );
    return {
      x: length * Math.cos(a),
      y: length * Math.sin(a),
      z: height,
      radius,
    };
  });
}
function blend(a, b, k) {
  let h = Math.max(k - Math.abs(a - b), 0);
  return Math.max(a, b) + (h * h) / (4 * k);
}
function model(
  input,
  growth = 0,
  coupon = false,
  algorithm = version,
  tool = null,
) {
  let p = clean(input);
  if (algorithm === legacy && !coupon) return radial(p, growth);
  let r = (p.pipeOD + p.clearance) / 2,
    R = r + p.wall,
    ch = Math.min(p.chamfer, p.wall - 0.8),
    base = p.depth + r + p.wall + 1;
  let pool = [],
    keep = (x) => (pool.push(x), x);
  try {
    let profile = [
      [r + ch, 0],
      [R, 0],
    ];
    if (coupon) profile.push([R, p.depth], [r, p.depth]);
    else
      profile.push(
        [R, base + 2],
        [0, base + 2],
        [0, p.depth + r],
        [r, p.depth],
      );
    if (ch) profile.push([r, ch]);
    let solid = keep(M.revolve([profile], 128));
    if (!coupon) {
      let arms = plan(p, algorithm),
        hub = Math.max(12, p.diameter * 0.234, p.hole / 2 + 5),
        k = 3 + p.smoothness * 0.066;
      let mid = Math.max(hub + 2, p.height * 0.48),
        root = Math.min(R, hub);
      // New families retain their topology across a batch. All variation is
      // derived from the two IDs so rejected neighbours never change a unit.
      const kind = algorithm === version ? p.seed % 8 : -1;
      const random = rng(Math.imul(p.unit, 0x41c64e6d) ^ p.seed);
      let fold,
        forks = [];
      if (kind === 1 || kind === 6) {
        const width = 6.3 + (2.1 * p.lobeSize) / 100;
        const radius =
          width + Math.max(9, p.diameter * (0.15 + 0.09 * random()));
        const tilt = (random() - 0.5) * 0.42;
        const cx = hub + radius - 4;
        const stretch =
          kind === 1 ? 0.85 + 0.28 * random() : 1.23 + 0.25 * random();
        fold = { width, radius, cx, tilt, stretch };
        for (const a of arms) {
          // Keep companion branches clear of the aperture.
          a.x = Math.min(a.x, 0);
          a.x *= 1.12;
        }
      }
      if (kind === 0 || kind === 4) {
        const index = kind === 0 ? 0 : Math.floor(random() * arms.length);
        const a = arms[index],
          angle = Math.atan2(a.y, a.x);
        const reach = Math.max(15, p.diameter * 0.34);
        a.x = reach * Math.cos(angle);
        a.y = reach * Math.sin(angle);
        a.z = Math.max(a.z, reach + 4);
        a.radius = Math.max(8, a.radius);
        for (const sign of [-1, 1]) {
          let yaw = angle + sign * (0.61 + 0.37 * random());
          let len = (0.33 + 0.16 * random()) * p.diameter;
          let x = len * Math.cos(yaw),
            y = len * Math.sin(yaw),
            z = len * (0.64 + 0.42 * random());
          forks.push({
            a,
            x,
            y,
            z,
            inv: 1 / (x * x + y * y + z * z),
            w: 6.1 + random() * 2.6,
          });
        }
      }
      let bound =
        Math.max(
          R,
          hub,
          ...arms.map((a) => Math.max(Math.abs(a.x), Math.abs(a.y)) + a.radius),
        ) +
        growth +
        k +
        4;
      let high =
        Math.max(mid + hub, ...arms.map((a) => a.z + a.radius)) +
        k +
        growth +
        4;
      if (fold) {
        bound = Math.max(
          bound,
          fold.cx + fold.radius + fold.width + growth + 5,
        );
        high = Math.max(
          high,
          mid + fold.cx + fold.radius + fold.width + growth + 12,
        );
      }
      for (let b of forks) {
        bound = Math.max(
          bound,
          Math.max(Math.abs(b.a.x + b.x), Math.abs(b.a.y + b.y)) +
            b.w +
            growth +
            k,
        );
        high = Math.max(high, b.a.z + b.z + b.w + growth + k);
      }
      let branches = arms.map(({ x, y, z, radius }) => {
        let start = Math.min(mid * 0.56, z * 0.38),
          dz = z - start,
          inv = 1 / (x * x + y * y + dz * dz);
        return [x, y, dz, start, inv, radius];
      });
      function field([x, y, Z]) {
        let z = Z - base,
          d = Math.sqrt(x * x + y * y);
        let t = Math.max(0, Math.min(1, (z - 1) / (mid - 1)));
        let f =
          R +
          (hub - R) * smooth(t) -
          Math.sqrt(d * d + (z - 1 - t * (mid - 1)) ** 2);
        for (let i = 0; i < branches.length; i++) {
          let [a, b, c, s, inv, w] = branches[i],
            v = Math.max(0, Math.min(1, (x * a + y * b + (z - s) * c) * inv));
          let dist = Math.sqrt(
            (x - v * a) ** 2 + (y - v * b) ** 2 + (z - s - v * c) ** 2,
          );
          f = blend(f, w + (Math.max(w, root * 0.82) - w) * (1 - v) - dist, k);
        }
        for (let b of forks) {
          let X = x - b.a.x,
            Y = y - b.a.y,
            Z = z - b.a.z;
          let v = Math.max(
            0,
            Math.min(1, (X * b.x + Y * b.y + Z * b.z) * b.inv),
          );
          let dist = Math.sqrt(
            (X - b.x * v) ** 2 + (Y - b.y * v) ** 2 + (Z - b.z * v) ** 2,
          );
          f = blend(f, b.w - dist, k * 0.7);
        }
        if (fold) {
          let { cx, radius, width, tilt, stretch } = fold;
          let Y = y / stretch;
          let arc = Math.sqrt((x - cx) ** 2 + Y * Y) - radius;
          let rise = z - mid - 0.77 * (x - hub + 4) - tilt * y;
          f = blend(
            f,
            width - Math.sqrt(arc * arc + 0.61 * rise * rise),
            k * 0.78,
          );
        }
        let shoulder = -blend(-f, d - R - Math.max(0, z - 2) * 1.08, 2);
        let joint = smooth((z - 1) / 6);
        return Math.min(
          z + 1.3,
          (R - 0.12 - d) * (1 - joint) + shoulder * joint + growth,
        );
      }
      let body = keep(
        M.levelSet(
          field,
          {
            min: [-bound - 0.131, -bound - 0.279, base - 4.083],
            max: [bound + 0.071, bound + 0.151, base + high + 0.037],
          },
          2,
          0,
          0.015,
        ),
      );
      let surface = keep(body.simplify(0.065));
      solid = keep(solid.add(surface));
      if (p.hole > 2 * growth) {
        let tube = keep(
          M.cylinder(
            bound * 3,
            p.hole / 2 - growth,
            p.hole / 2 - growth,
            96,
            true,
          ),
        );
        let across = keep(tube.rotate([90, 0, 0]));
        solid = keep(
          solid.subtract(keep(across.translate([0, 0, base + mid]))),
        );
      }
      if (tool) {
        let mesh = new wasm.Mesh({
          numProp: 3,
          vertProperties: tool.coords,
          triVerts: Uint32Array.from(
            { length: tool.coords.length / 3 },
            (_, i) => i,
          ),
        });
        let object = keep(new M(mesh.merge()));
        if (object.status() !== "NoError" || object.volume() <= 0)
          throw Error("Import a closed, outward-facing STL.");
        if (object.boundingBox().min[2] < base + 2)
          throw Error("Keep tool above the sleeve.");
        let before = solid.volume();
        solid = keep(tool.cut ? solid.subtract(object) : solid.add(object));
        if (Math.abs(solid.volume() - before) < 0.001)
          throw Error("No change from Boolean.");
      }
    }
    let parts = solid.decompose();
    pool.push(...parts);
    if (
      solid.status() !== "NoError" ||
      parts.length !== 1 ||
      (!coupon &&
        !growth &&
        !tool &&
        solid.genus() !==
          (p.hole ? 1 : 0) +
            (algorithm === version && [1, 6].includes(p.seed % 8) ? 1 : 0))
    )
      throw Error("Unexpected shell or opening. Adjust the shape.");
    let { vertProperties: v0, triVerts: f0 } = solid.getMesh(),
      v = [],
      f = [];
    for (let i = 0; i < v0.length; i += 3)
      v.push([v0[i], v0[i + 1], v0[i + 2]]);
    for (let i = 0; i < f0.length; i += 3)
      f.push([f0[i], f0[i + 1], f0[i + 2]]);
    return { p, v, f, base };
  } finally {
    for (let x of pool) x.delete();
  }
}
export {
  defaults,
  specs,
  clean,
  rng,
  model,
  validate,
  stl,
  uid,
  batchID,
  zip,
  version,
  legacy,
  family,
  plan,
};
// Project every triangle edge onto socket-centred rays. Keep the outermost hit.
const bins = 72;
const cos = Array.from({ length: bins }, (_, i) => Math.cos((TAU * i) / bins)),
  sin = cos.map((_, i) => Math.sin((TAU * i) / bins));
export function outline({ v, f }) {
  let out = Array(bins).fill(0),
    angles = v.map(([x, y]) => (Math.atan2(y, x) * bins) / TAU);
  for (let face of f)
    for (let i = 0; i < 3; i++) {
      let a = face[i],
        b = face[(i + 1) % 3];
      if (a > b) continue;
      let [x, y] = v[a],
        [X, Y] = v[b],
        lo = angles[a],
        hi = angles[b];
      if (hi - lo > bins / 2) hi -= bins;
      if (lo - hi > bins / 2) hi += bins;
      for (let n = Math.ceil(Math.min(lo, hi)); n <= Math.max(lo, hi); n++) {
        let j = (n + bins * 2) % bins,
          den = (Y - y) * cos[j] - (X - x) * sin[j];
        if (Math.abs(den) > 1e-9)
          out[j] = Math.max(out[j], (x * Y - y * X) / den);
      }
    }
  return out.map((x) => Math.round(x * 100) / 100);
}
export function grow(a, g) {
  if (!g) return a;
  return a.map((r, i) => {
    let best = r + g;
    for (let j = 0; j < bins; j++) {
      let k = Math.abs(i - j),
        sq = g * g - (a[j] * sin[k]) ** 2;
      if (sq >= 0 && cos[k] > 0)
        best = Math.max(best, a[j] * cos[k] + Math.sqrt(sq));
    }
    return best;
  });
}
// Remove the most discriminative contiguous 60 degrees at every yaw.
export function difference(a, b) {
  let best = Infinity,
    errors = new Float64Array(bins),
    norm = 0;
  for (let i = 0; i < bins; i++) norm += (a[i] + b[i]) / 2;
  for (let shift = 0; shift < bins; shift++) {
    let sum = 0,
      mask = 0;
    for (let j = 0; j < bins; j++) {
      let d = a[j] - b[(j + shift) % bins];
      sum += errors[j] = d * d;
      if (j < 12) mask += d * d;
    }
    let worst = mask;
    for (let j = 0; j < bins - 1; j++) {
      mask += errors[(j + 12) % bins] - errors[j];
      worst = Math.max(worst, mask);
    }
    best = Math.min(best, Math.max(0, sum - worst));
  }
  return (Math.sqrt(best / 60) * 100 * bins) / norm;
}
export function signature(m) {
  const raw = outline(m);
  return [raw, grow(raw, 6)];
}
export function distance(a, b) {
  return Math.min(difference(a[0], b[0]), difference(a[1], b[1]));
}
