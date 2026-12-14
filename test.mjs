import test from "node:test";
import assert from "node:assert/strict";
import {
  defaults,
  model,
  stl,
  uid,
  version,
  legacy,
  signature,
  difference,
  distance,
  validate,
  family,
} from "./core.js";
import { screen } from "./batch.js";
import { imported } from "./view.js";

function audit(bytes) {
  const d = new DataView(bytes.buffer),
    n = d.getUint32(80, true),
    edges = new Map();
  assert.equal(84 + 50 * n, bytes.length);
  for (let i = 0; i < n; i++) {
    let coords = Array.from({ length: 12 }, (_, j) =>
      d.getFloat32(84 + i * 50 + j * 4, true),
    );
    assert.ok(coords.every(Number.isFinite));
    assert.ok(Math.abs(Math.hypot(...coords.slice(0, 3)) - 1) < 1e-5);
    let v = [3, 6, 9].map((j) => coords.slice(j, j + 3).join(","));
    for (let j = 0; j < 3; j++) {
      let a = v[j],
        b = v[(j + 1) % 3];
      assert.notEqual(a, b);
      let k = a < b ? a + "/" + b : b + "/" + a;
      let edge = edges.get(k) || [0, 0];
      edge[0]++;
      edge[1] += a < b ? 1 : -1;
      edges.set(k, edge);
    }
  }
  for (let [count, bal] of edges.values()) {
    assert.equal(count, 2);
    assert.equal(bal, 0);
  }
}
test("stable identifier, deterministic exports and family variation", () => {
  assert.equal(uid({ ...defaults, unit: 3 }), "PS-B001042-U0003");
  assert.deepEqual(stl(model({})), stl(model(defaults)));
  let a = signature(model({})),
    b = signature(model({ unit: 2 })),
    c = signature(model({ seed: 1043 }));
  assert.ok(distance(a, b) > 2 && distance(a, c) > 2);
  assert.equal(
    new Set(Array.from({ length: 8 }, (_, seed) => family({ seed })[0])).size,
    8,
  );
});
test("independent binary STL edge audit including legacy and hole", () => {
  for (let m of [
    model({}),
    model({ hole: 16 }),
    model({}, 0, false, legacy),
    model({ chamfer: 0 }, 0, true),
  ])
    audit(stl(m));
  let m = model({});
  m.f.pop();
  assert.throws(() => stl(m));
});
test("fit coupon and full bore follow the same dimensions", () => {
  let p = { pipeOD: 25, clearance: -0.1, depth: 28, wall: 3, chamfer: 1.1 };
  for (let coupon of [true, false]) {
    let m = model(p, 0, coupon);
    for (let [z, r] of [
      [0, 13.55],
      [0, 15.45],
      [1.1, 12.45],
      [28, 12.45],
    ]) {
      assert.ok(
        m.v.filter(
          ([x, y, h]) =>
            Math.abs(h - z) < 1e-4 && Math.abs(Math.hypot(x, y) - r) < 1e-4,
        ).length >= 120,
      );
    }
  }
});
test("rotation, occlusion, and growth screening", () => {
  let [a, g] = signature(model({}));
  assert.ok(g.every((x, i) => x >= a[i] + 5.99));
  assert.ok(difference(a, a.slice(31).concat(a.slice(0, 31))) < 0.001);
  assert.ok(
    difference(
      a,
      a.map((x, i) => (i < 12 ? x + 6 : x)),
    ) < 0.001,
  );
  assert.ok(validate(model({}, 6)).valid);
});
test("imported binary STL union and subtraction", () => {
  let m = model({}),
    base = validate(m).vol;
  for (let cut of [true, false]) {
    let tool = imported(
      stl(model({ depth: 12, pipeOD: 10 }, 0, true)).buffer,
      defaults,
      m.base,
      [0, 0, 36],
      cut,
    );
    let result = model({}, 0, false, version, tool);
    audit(stl(result));
    assert.ok(cut ? validate(result).vol < base : validate(result).vol > base);
  }
});
for (let n of [10, 50, 100])
  test(n + " distinct screened exports", () => {
    let list = [];
    let { attempts } = screen(
      { start: defaults, algorithm: version, reg: [], n, threshold: 6.5 },
      ({ item, data }) => {
        if (!item) return;
        assert.ok(data.length > 84);
        for (let e of list)
          assert.ok(
            e.id !== item.id && distance(e.profile, item.profile) >= 6.5,
          );
        list.push(item);
      },
    );
    assert.equal(list.length, n);
    if (n === 100) assert.ok(attempts > n);
  });

import { createHash } from "node:crypto";
import { canopy } from "./core.js";
test("v3 registered designs retain original STL bytes", () => {
  assert.equal(
    createHash("sha256")
      .update(stl(model({}, 0, false, canopy)))
      .digest("hex"),
    "8f26911797be87976ce1a571e41efb0129c9790078f92f800d0b3acf45f12836",
  );
});
test("forked and folded batch families keep their intended openings", () => {
  for (let seed of [1040, 1041, 1044, 1046]) {
    for (let unit of [1, 2, 9]) {
      const mesh = model({ seed, unit });
      audit(stl(mesh));
      // Euler characteristic for one closed, orientable triangular surface.
      assert.equal(
        mesh.v.length - mesh.f.length / 2,
        [1041, 1046].includes(seed) ? 0 : 2,
      );
    }
  }
});

import { surface, colonize, patch, growthAt } from "./ocean.js";
test("patchy preview is deterministic, reversible and preserves clean STL bytes", () => {
  const bytes = stl(model({ seed: 1041 })),
    snapshot = bytes.slice(),
    shell = surface(bytes);
  const pos = shell.geo.attributes.position.array;
  const colonies = colonize(shell, 310, 10, 90);
  assert.ok(colonies.length > 0);
  const fouled = pos.slice();
  assert.notDeepEqual(fouled, shell.base);
  colonize(shell, 310, 0, 90);
  assert.deepEqual(pos, shell.base);
  colonize(shell, 310, 10, 0);
  assert.deepEqual(pos, shell.base);
  assert.deepEqual(colonize(shell, 310, 10, 90), colonies);
  assert.deepEqual(pos, fouled);
  colonize(shell, 311, 10, 90);
  assert.notDeepEqual(pos, fouled);
  assert.deepEqual(bytes, snapshot);
  shell.geo.dispose();
});
test("growth envelope is bounded and increases with coverage", () => {
  for (let i = 0; i < 100; i++) {
    let value = patch(i, i * 1.4, i * 0.38, 1),
      a = growthAt(value, 12, 40),
      b = growthAt(value, 12, 90);
    assert.ok(a >= 0 && a <= b && b <= 12);
  }
});

import {
  scenarios,
  project,
  degrade,
  align,
  describe,
  closest,
} from "./stress.js";
import { summarize } from "./lab.js";
test("growth expands the silhouette and blocked openings lose enclosed water", () => {
  let clean = project(model({ seed: 1041 }), scenarios[0]);
  let expanded = degrade(clean, 6, false),
    blocked = degrade(clean, 0, true);
  assert.ok(expanded.some((v, i) => v && !clean[i]));
  assert.ok(blocked.some((v, i) => v && !clean[i]));
  assert.ok(clean.every((v, i) => !v || (expanded[i] && blocked[i])));
});
test("rotation and obstruction deliberately remove the strongest cue", () => {
  let a = describe(model({}))[0],
    b = { mass: a.mass, bits: new Uint32Array(180) };
  for (let i = 0; i < 180; i++) b.bits[(i + 51) % 180] = a.bits[i];
  assert.equal(align(a, b, 0).score, 0);
  assert.equal(align(a, b, 0).rotation, 17);
  b.bits[51] ^= 65535;
  assert.ok(align(a, b, 0).score > 0);
  assert.equal(align(a, b, 10).score, 0);
});
test("optimisation improves the weakest pair without changing identity or ignoring the threshold", () => {
  let params = {
    start: defaults,
    algorithm: version,
    n: 10,
    threshold: 6.5,
    poolSize: 42,
  };
  let runs = [];
  for (let i = 0; i < 2; i++) {
    let list = [];
    let { report, attempts } = screen({ ...params, reg: [] }, ({ item }) => {
      if (item) list.push(item);
    });
    assert.equal(attempts, 42);
    assert.equal(list.length, 10);
    assert.equal(report.pairs.length, 3);
    assert.deepEqual(closest(report.profiles), report.pairs);
    assert.ok(report.pairs[0].score >= report.baseline);
    for (let a of list)
      for (let b of list)
        if (a !== b) assert.ok(distance(a.profile, b.profile) >= 6.5);
    runs.push(list.map((item) => item.id));
  }
  assert.deepEqual(...runs);
});
test("recognition results count missed trials and average all response times", () => {
  assert.deepEqual(
    summarize([
      { correct: true, seconds: 3 },
      { correct: false, seconds: 7 },
    ]),
    { accuracy: 50, correct: 1, seconds: 5 },
  );
});
import { imageDataFor } from "./stress.js";
test("one-sided deposits and tip loss have different silhouettes from uniform growth", () => {
  const mesh = model({});
  for (const s of scenarios.filter((x) => x.damage || x.uneven)) {
    const { mask } = imageDataFor(mesh, s);
    const same = degrade(project(mesh, s), s.mm, false);
    assert.ok(mask.some((x, i) => same[i] && !x));
    assert.ok(mask.every((x, i) => !x || same[i]));
  }
});
