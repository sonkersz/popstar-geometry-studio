import { model, uid, batchID, stl, signature, distance } from "./core.js";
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
export function screen(
  { start, algorithm, reg, n, threshold, saved },
  progress,
) {
  if (saved) {
    let attempts = 0;
    for (let item of saved) {
      let mesh = model(item.parameters, 0, false, item.algorithm);
      progress({
        item: entry(mesh, item.algorithm),
        data: stl(mesh),
        attempts: ++attempts,
      });
    }
    return { done: true, attempts };
  }
  let used = new Set(reg.map((e) => e.id)),
    accepted = [],
    attempts = 0;
  for (
    let unit = start.unit;
    unit <= 999999 && accepted.length < n && attempts < n * 10;
    unit++
  ) {
    let p = { ...start, unit };
    if (used.has(uid(p))) continue;
    attempts++;
    try {
      let mesh = model(p, 0, false, algorithm),
        item = entry(mesh, algorithm);
      if (nearest(item.profile, reg, null, threshold) >= threshold) {
        let data = stl(mesh);
        accepted.push(item);
        reg.push(item);
        progress({ item, data, attempts });
        continue;
      }
    } catch (e) {
      if (!/topology|Unexpected shell/.test(e.message)) throw e;
    }
    progress({ attempts });
  }
  return { done: true, attempts };
}
