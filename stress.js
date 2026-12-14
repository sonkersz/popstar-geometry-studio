// Orthographic occupancy grids, 1 mm per pixel. Coordinates are centred on
// the pipe axis at the base of the crown, with +y upwards.
const N = 320,
  C = N / 2,
  angles = 60,
  step = (2 * Math.PI) / angles;
export const scenarios = [
  { name: "Clean", angle: 0, mm: 0, hidden: 0 },
  { name: "Moderate growth", angle: 0, mm: 6, hidden: 10 },
  { name: "Bridged gaps", angle: 0, mm: 10, hidden: 18, fill: true },
  { name: "Obstructed", angle: 0, mm: 6, hidden: 24, fill: true },
  { name: "Angled view", angle: 35, mm: 8, hidden: 18, fill: true },
  {
    name: "Side approach",
    angle: 35,
    side: true,
    mm: 8,
    hidden: 18,
    fill: true,
  },
  { name: "One-sided growth", angle: 0, mm: 12, hidden: 12, uneven: true },
  { name: "Broken arm", angle: 0, mm: 4, hidden: 10, damage: true },
];
export function project({ v, f, base }, s) {
  const a = (s.angle * Math.PI) / 180,
    c = Math.cos(a),
    d = Math.sin(a);
  const points = v.map(([x, y, z]) => [
    C + (s.side ? y : x),
    C - ((s.side ? -x : y) * c + (z - base) * d),
  ]);
  const pixels = new Uint8Array(N * N);
  for (const face of f) {
    const A = points[face[0]],
      B = points[face[1]],
      D = points[face[2]];
    const lo = Math.max(0, Math.ceil(Math.min(A[1], B[1], D[1])));
    const hi = Math.min(N - 1, Math.floor(Math.max(A[1], B[1], D[1])));
    for (let y = lo; y <= hi; y++) {
      let min = N,
        max = -1;
      for (let k = 0; k < 3; k++) {
        const p = points[face[k]],
          q = points[face[(k + 1) % 3]];
        if (p[1] > y === q[1] > y) continue;
        const x = p[0] + ((y - p[1]) * (q[0] - p[0])) / (q[1] - p[1]);
        min = Math.min(min, x);
        max = Math.max(max, x);
      }
      if (max >= min)
        pixels.fill(
          1,
          y * N + Math.max(0, Math.ceil(min)),
          y * N + Math.min(N, Math.floor(max) + 1),
        );
    }
  }
  return pixels;
}
// Eight-neighbour chamfer distance, then optionally flood from the exterior
// to model total loss of enclosed negative space.
export function degrade(source, mm, fill, uneven = false) {
  if (!mm && !fill) return source;
  const a = new Float32Array(source.length);
  for (let i = 0; i < a.length; i++) a[i] = source[i] ? 0 : 1000;
  for (let i = N + 1; i < a.length - N - 1; i++) {
    a[i] = Math.min(
      a[i],
      a[i - N] + 1,
      a[i - 1] + 1,
      a[i - N - 1] + 1.414,
      a[i - N + 1] + 1.414,
    );
  }
  for (let i = a.length - N - 2; i > N; i--) {
    a[i] = Math.min(
      a[i],
      a[i + N] + 1,
      a[i + 1] + 1,
      a[i + N + 1] + 1.414,
      a[i + N - 1] + 1.414,
    );
  }
  const mask = new Uint8Array(a.length);
  if (!fill) {
    for (let i = 0; i < a.length; i++) {
      const limit = uneven
        ? mm * Math.min(1, Math.max(0.15, 0.58 + ((i % N) - C) * 0.024))
        : mm;
      mask[i] = +(a[i] <= limit);
    }
    return mask;
  }
  const q = new Int32Array(a.length);
  mask.fill(1);
  mask[0] = 0;
  let count = 1;
  function visit(j) {
    if (mask[j] && a[j] > mm) {
      mask[j] = 0;
      q[count++] = j;
    }
  }
  for (let i = 0; i < count; i++) {
    const j = q[i];
    if (j % N) visit(j - 1);
    if (j % N < N - 1) visit(j + 1);
    visit(j - N);
    visit(j + N);
  }
  return mask;
}
const samples = Int32Array.from({ length: angles * 96 }, (_, i) => {
  const a = Math.floor(i / 96) * step,
    r = ((i % 96) + 0.5) * 1.65;
  return Math.round(C - r * Math.sin(a)) * N + Math.round(C + r * Math.cos(a));
});
function encode(mask) {
  const bits = new Uint32Array(angles * 3);
  let mass = 0;
  for (let i = 0; i < samples.length; i++)
    if (mask[samples[i]]) {
      bits[i >> 5] |= 1 << (i % 32);
      mass++;
    }
  return { bits, mass };
}
// Truncate the furthest projection with a plane normal to the longest reach.
function simulate(input, s) {
  let mask = input;
  if (s.damage) {
    mask = input.slice();
    let dx = 0,
      dy = 0,
      max = 0;
    for (let i = 0; i < mask.length; i++)
      if (mask[i]) {
        const x = (i % N) - C,
          y = Math.floor(i / N) - C,
          d = x * x + y * y;
        if (d > max) {
          dx = x;
          dy = y;
          max = d;
        }
      }
    for (let i = 0; i < mask.length; i++)
      if (
        mask[i] &&
        ((i % N) - C) * dx + (Math.floor(i / N) - C) * dy > 0.62 * max
      )
        mask[i] = 0;
  }
  return degrade(mask, s.mm, s.fill, s.uneven);
}
export function describe(mesh) {
  let top = project(mesh, scenarios[0]);
  return scenarios.map((s) =>
    encode(simulate(s.angle ? project(mesh, s) : top, s)),
  );
}
function pop(x) {
  x -= (x >>> 1) & 0x55555555;
  x = (x & 0x33333333) + ((x >>> 2) & 0x33333333);
  return (((x + (x >>> 4)) & 0x0f0f0f0f) * 0x01010101) >>> 24;
}
// Test every in-plane rotation. Slide a contiguous obstruction over each
// alignment to remove the sector containing the most differing samples.
export function align(left, right, hidden) {
  const a = left.bits,
    b = right.bits,
    diff = new Uint8Array(angles);
  let best = Infinity,
    rotation = 0,
    sector = 0;
  for (let shift = 0; shift < angles; shift++) {
    let total = 0,
      mask = 0;
    for (let j = 0; j < angles; j++) {
      const k = ((j + shift) % angles) * 3;
      let d =
        pop(a[j * 3] ^ b[k]) +
        pop(a[j * 3 + 1] ^ b[k + 1]) +
        pop(a[j * 3 + 2] ^ b[k + 2]);
      total += diff[j] = d;
      if (j < hidden) mask += d;
    }
    let largest = mask,
      start = 0;
    if (hidden)
      for (let j = 1; j < angles; j++) {
        mask += diff[(j + hidden - 1) % angles] - diff[j - 1];
        if (mask > largest) {
          largest = mask;
          start = j;
        }
      }
    if (total - largest < best) {
      best = total - largest;
      rotation = shift;
      sector = start;
    }
  }
  return {
    score: (100 * best) / Math.max(1, left.mass + right.mass),
    rotation,
    sector,
  };
}
export function worst(a, b) {
  let result = { score: Infinity };
  for (let i = 0; i < scenarios.length; i++) {
    const r = align(a[i], b[i], scenarios[i].hidden);
    if (r.score < result.score) result = { ...r, scenario: i };
  }
  return result;
}
export function closest(profiles) {
  const pairs = [];
  for (let a = 0; a < profiles.length; a++)
    for (let b = a + 1; b < profiles.length; b++) {
      pairs.push({ a, b, ...worst(profiles[a], profiles[b]) });
    }
  return pairs.sort((x, y) => x.score - y.score).slice(0, 3);
}
export function imageDataFor(mesh, s) {
  const mask = simulate(project(mesh, s), s);
  return { mask, size: N };
}
