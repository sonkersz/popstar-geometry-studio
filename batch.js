import { describe, worst, closest } from "./stress.js";
import {
  model,
  uid,
  validate,
  batchID,
  stl,
  signature,
  distance,
} from "./core.js";
export function entry(m, algorithm) {
  return {
    id: uid(m.p),
    parameters: m.p,
    batchId: batchID(m.p),
    batchSeed: m.p.seed,
    individualNumber: m.p.unit,
    algorithm,
    created: new Date().toISOString(),
    profile: signature(m),
  };
}
export function nearest(profile, entries, skip, stop = 0) {
  let min = Infinity;
  for (let e of entries)
    if (e.id !== skip) {
      if (!e.profile)
        e.profile = signature(model(e.parameters, 0, false, e.algorithm));
      min = Math.min(min, distance(profile, e.profile));
      if (min < stop) break;
    }
  return min;
}

// Farthest-first traversal with a hard minimum on the original outline
// metric. Retain the sequential set whenever its bottleneck is better.
export function select(pool, n, threshold) {
  const baseline = [],
    size = pool.length;
  const cache = new Float64Array(size * size).fill(-1);
  function score(i, j) {
    let k = Math.max(i, j) * size + Math.min(i, j);
    if (cache[k] === -1)
      cache[k] =
        distance(pool[i].item.profile, pool[j].item.profile) < threshold
          ? -2
          : worst(pool[i].stress, pool[j].stress).score;
    return cache[k];
  }
  function bottleneck(ids) {
    let min = Infinity;
    for (let i = 0; i < ids.length; i++)
      for (let j = 0; j < i; j++) min = Math.min(min, score(ids[i], ids[j]));
    return min;
  }
  for (let i = 0; i < size && baseline.length < n; i++)
    if (baseline.every((j) => score(i, j) >= 0)) baseline.push(i);
  let selected = baseline,
    initial = bottleneck(baseline),
    best = initial;
  for (let start of new Set([0, Math.floor(size / 2), size - 1])) {
    if (!size) break;
    let next = start,
      ids = [],
      min = new Float64Array(size).fill(Infinity);
    while (ids.length < n && next >= 0) {
      const last = next;
      ids.push(last);
      min[last] = -2;
      next = -1;
      if (ids.length === n) break;
      for (let i = 0; i < size; i++)
        if (min[i] >= 0) {
          min[i] = Math.min(min[i], score(i, last));
          if (min[i] >= 0 && (next < 0 || min[i] > min[next])) next = i;
        }
    }
    let value = bottleneck(ids);
    if (
      ids.length > selected.length ||
      (ids.length === selected.length && value > best)
    ) {
      selected = ids;
      best = value;
    }
  }
  // A better minimum must replace one endpoint of the weakest pair.
  // Try single swaps until neither endpoint can improve it, with a fixed
  // work limit for large batches. Scores already computed above are reused.
  if (selected.length === n && n >= 2) {
    for (let pass = 0; pass < 12; pass++) {
      let weakest;
      for (let i = 0; i < n; i++)
        for (let j = 0; j < i; j++) {
          if (score(selected[i], selected[j]) === best) weakest = [i, j];
        }
      if (!weakest) break;
      let change = null,
        improvement = best;
      for (let drop of weakest) {
        const rest = selected.filter((_, i) => i !== drop);
        const bound = bottleneck(rest);
        if (bound <= improvement) continue;
        for (let candidate = 0; candidate < size; candidate++) {
          if (selected.includes(candidate)) continue;
          let min = bound;
          for (const other of rest) {
            min = Math.min(min, score(candidate, other));
            if (min <= improvement) break;
          }
          if (min > improvement) {
            improvement = min;
            change = [drop, candidate];
          }
        }
      }
      if (!change) break;
      selected[change[0]] = change[1];
      best = improvement;
    }
  }
  return {
    chosen: selected.sort((a, b) => a - b).map((i) => pool[i]),
    baseline: baseline.length === n ? initial : null,
  };
}
export function screen(
  { start, algorithm, reg, n, threshold, saved, poolSize = 0 },
  progress,
) {
  let attempts = 0,
    baseline = null,
    profiles = [],
    chosen = [];
  if (saved) {
    for (let item of saved) {
      let mesh = model(item.parameters, 0, false, item.algorithm);
      profiles.push(describe(mesh));
      progress({
        item: entry(mesh, item.algorithm),
        data: stl(mesh),
        attempts: ++attempts,
      });
    }
  } else {
    const used = new Set(reg.map((e) => e.id)),
      pool = [],
      limit = poolSize || n * 10;
    for (let unit = start.unit; unit <= 999999 && attempts < limit; unit++) {
      const p = { ...start, unit };
      if (used.has(uid(p))) continue;
      attempts++;
      try {
        let mesh = model(p, 0, false, algorithm),
          item = entry(mesh, algorithm);
        if (nearest(item.profile, reg, null, threshold) >= threshold) {
          if (poolSize) {
            if (validate(mesh).valid)
              pool.push({ item, stress: describe(mesh) });
          } else {
            let data = stl(mesh);
            profiles.push(describe(mesh));
            reg.push(item);
            progress({ item, data, attempts });
            if (profiles.length === n) break;
            continue;
          }
        }
      } catch (e) {
        if (!/topology|Unexpected shell/.test(e.message)) throw e;
      }
      progress({ attempts, phase: poolSize ? "Sampling" : null });
    }
    if (poolSize) {
      progress({ attempts, phase: "Selecting" });
      ({ chosen, baseline } = select(pool, n, threshold));
      for (const { item, stress } of chosen) {
        profiles.push(stress);
        progress({
          item,
          data: stl(model(item.parameters, 0, false, algorithm)),
          attempts,
        });
      }
    }
  }
  const pairs = closest(profiles);
  return { done: true, attempts, report: { pairs, baseline, profiles } };
}
