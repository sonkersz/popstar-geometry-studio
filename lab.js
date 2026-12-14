import { model } from "./core.js";
import { scenarios, align, imageDataFor } from "./stress.js";

const rad = Math.PI / 30;
function meshOf({ item }) {
  return model(item.parameters, 0, false, item.algorithm);
}
function drawMask(canvas, source, other, turn, otherTurn, extent, block) {
  const ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height,
    frame = ctx.createImageData(w, h);
  const d = (extent * 2) / Math.min(w, h);
  const c = Math.cos(turn),
    s = Math.sin(turn),
    C = Math.cos(otherTurn),
    S = Math.sin(otherTurn);
  function sample(img, x, y) {
    const n = img.size,
      i = Math.round(n / 2 + x),
      j = Math.round(n / 2 - y);
    return i >= 0 && j >= 0 && i < n && j < n && img.mask[j * n + i];
  }
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const x = (i - w / 2) * d,
        y = (h / 2 - j) * d;
      const here = sample(source, x * c - y * s, y * c + x * s);
      const both =
        here && (!other || sample(other, x * C - y * S, y * C + x * S));
      if (here)
        frame.data.set(
          both ? [32, 47, 62, 255] : [0, 122, 255, 255],
          4 * (j * w + i),
        );
    }
  ctx.putImageData(frame, 0, 0);
  if (block) {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(w / 2, h / 2);
    ctx.arc(
      w / 2,
      h / 2,
      w,
      -(block.start - 0.5 + block.length) * rad,
      -(block.start - 0.5) * rad,
    );
    ctx.closePath();
    ctx.clip();
    ctx.fillStyle = "#e0e5eb";
    ctx.fillRect(0, 0, w, h);
    ctx.beginPath();
    for (let i = -h; i < w; i += 16) {
      ctx.moveTo(i, h);
      ctx.lineTo(i + h, 0);
    }
    ctx.lineWidth = 2;
    ctx.strokeStyle = "#bdc7d3";
    ctx.stroke();
    ctx.restore();
  }
}
function extentOf(images) {
  let r = 0;
  for (let { mask, size } of images)
    for (let i = 0; i < mask.length; i++)
      if (mask[i])
        r = Math.max(
          r,
          Math.hypot((i % size) - size / 2, Math.floor(i / size) - size / 2),
        );
  return r * 1.12;
}
export function summarize(answers) {
  let correct = answers.filter((a) => a.correct).length;
  return {
    correct,
    accuracy: answers.length ? (100 * correct) / answers.length : 0,
    seconds:
      answers.reduce((s, a) => s + a.seconds, 0) / Math.max(1, answers.length),
  };
}
export function lab($, ocean, download) {
  let items,
    report,
    summary,
    index = 0,
    reveal = false,
    cache = new Map();
  function load(rows, data, config, attempts) {
    items = rows;
    report = data;
    cache.clear();
    summary = {
      batch: rows[0].item.batchId,
      source: config.saved
        ? "Registry"
        : config.poolSize
          ? "Optimised"
          : "First fit",
      count: rows.length,
      attempts,
      threshold: config.saved ? null : config.threshold,
      baseline: report.baseline,
      ids: rows.map((r) => r.item.id),
      scenarios,
      closest: report.pairs.map((p) => ({
        first: rows[p.a].item.id,
        second: rows[p.b].item.id,
        score: p.score,
        scenario: scenarios[p.scenario].name,
        rotationDegrees: p.rotation * 6,
        blockedFromDegrees: scenarios[p.scenario].hidden
          ? (p.sector * 6 + 357) % 360
          : null,
        blockedDegrees: scenarios[p.scenario].hidden * 6,
      })),
    };
  }
  function json() {
    return JSON.stringify(summary, null, 2);
  }
  function mesh(i) {
    if (!cache.has(i)) cache.set(i, meshOf(items[i]));
    return cache.get(i);
  }
  const pct = (x) => x.toFixed(2);
  function review() {
    const { a, b } = report.pairs[index],
      k = +$("case").value,
      s = scenarios[k];
    const match = align(report.profiles[a][k], report.profiles[b][k], s.hidden);
    let images = [imageDataFor(mesh(a), s), imageDataFor(mesh(b), s)];
    let extent = extentOf(images);
    const angles = [0, match.rotation * rad];
    document.querySelectorAll("#pairViews figure").forEach((el, i) => {
      el.querySelector("figcaption").textContent = items[i ? b : a].item.id;
      drawMask(
        el.querySelector("canvas"),
        images[i],
        images[1 - i],
        angles[i],
        angles[1 - i],
        extent,
        !reveal && s.hidden ? { start: match.sector, length: s.hidden } : null,
      );
    });
    $("unmask").disabled = !s.hidden;
    $("unmask").textContent = reveal
      ? "Restore obstruction"
      : "Show hidden area";
    $("detail").textContent =
      pct(match.score) +
      " pts · " +
      (s.uneven ? "up to " : "") +
      s.mm +
      " mm growth · " +
      s.angle +
      "° tilt · " +
      6 * s.hidden +
      "° blocked" +
      (s.fill ? " · openings filled" : "");
    $("reviewNote").textContent =
      (reveal && s.hidden ? "Score includes the hidden sector. " : "") +
      "Blue shows where the silhouettes differ. Lower scores mean a closer match.";
  }
  function rank(i) {
    index = i;
    reveal = false;
    Array.from($("ranks").children).forEach((el, j) =>
      el.classList.toggle("active", j === i),
    );
    $("case").value = report.pairs[i].scenario;
    review();
  }
  scenarios.forEach((s, k) => $("case").add(new Option(s.name, k)));
  $("case").onchange = () => {
    reveal = false;
    review();
  };
  $("unmask").onclick = () => {
    reveal = !reveal;
    review();
  };
  $("pairs").onclick = () => {
    $("gain").textContent =
      (report.baseline != null
        ? "First fit " +
          pct(report.baseline) +
          " → selected " +
          pct(report.pairs[0].score) +
          " pts"
        : "Minimum separation " + pct(report.pairs[0].score) + " pts") +
      " · " +
      items.length +
      " markers · " +
      scenarios.length +
      " cases";
    $("ranks").replaceChildren();
    report.pairs.forEach((p, i) => {
      const b = document.createElement("button");
      b.textContent = "#" + (i + 1) + "  " + pct(p.score) + " pts";
      b.onclick = () => rank(i);
      $("ranks").append(b);
    });
    rank(0);
    $("review").showModal();
  };
  $("saveReport").onclick = () =>
    download(json(), summary.batch + "-visibility.json", "application/json");
  for (let el of document.querySelectorAll("[data-close]"))
    el.onclick = () => el.closest("dialog").close();

  let targets = [],
    answers = [],
    active = false,
    startTime = 0,
    enabled = false,
    timer,
    round = 0;
  function setup() {
    $("results").hidden = true;
    $("setup").hidden = false;
    $("rounds").replaceChildren();
    for (let n of new Set([
      Math.min(5, items.length),
      Math.min(10, items.length),
      items.length,
    ]))
      $("rounds").add(new Option(n, n));
    let s = ocean.conditions();
    $("conditions").textContent =
      items.length +
      " markers · " +
      s.growth +
      " mm growth · " +
      s.visibility +
      " m visibility · " +
      s.tilt +
      "° tilt";
    if (!$("training").open) $("training").showModal();
  }
  $("quiz").onclick = $("again").onclick = setup;
  function exit() {
    if (!active) return;
    active = false;
    enabled = false;
    clearTimeout(timer);
    $("sea").classList.remove("testing");
    $("trial").hidden = true;
    $("settings").hidden = false;
    ocean.question(null);
  }
  function finish() {
    exit();
    let stats = summarize(answers);
    $("score").textContent =
      stats.correct +
      " / " +
      answers.length +
      " correct · " +
      Math.round(stats.accuracy) +
      "% · " +
      stats.seconds.toFixed(1) +
      " s average";
    $("answers").replaceChildren();
    for (let a of answers) {
      let row = document.createElement("div");
      row.textContent =
        a.target +
        "  " +
        (a.correct ? "✓" : a.choice ? "→ " + a.choice : "Skipped") +
        "  ·  " +
        a.seconds.toFixed(1) +
        " s";
      if (!a.correct) row.className = "miss";
      $("answers").append(row);
    }
    $("setup").hidden = true;
    $("results").hidden = false;
    $("training").showModal();
  }
  function respond(i) {
    if (!enabled || !active) return;
    enabled = false;
    $("skip").disabled = true;
    const seconds = (performance.now() - startTime) / 1000,
      target = targets[answers.length];
    const result = {
      target: items[target].item.id,
      choice: items[i]?.item.id || null,
      correct: target === i,
      seconds,
      conditions: ocean.conditions(),
    };
    answers.push(result);
    $("cue").textContent =
      (result.correct ? "Correct" : i < 0 ? "Skipped" : "Incorrect") +
      " · " +
      seconds.toFixed(1) +
      " s";
    timer = setTimeout(
      () => (answers.length === targets.length ? finish() : question()),
      650,
    );
  }
  function question() {
    const token = ++round;
    let target = targets[answers.length];
    $("trialTitle").textContent =
      "Round " + (answers.length + 1) + " / " + targets.length;
    $("cue").textContent = "Select the matching marker.";
    const ref = imageDataFor(meshOf(items[target]), scenarios[0]);
    drawMask($("target"), ref, null, 0, 0, extentOf([ref]));
    ocean.question(respond);
    requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        if (!active || token !== round) return;
        startTime = performance.now();
        enabled = true;
        $("skip").disabled = false;
      }),
    );
  }
  $("skip").onclick = () => respond(-1);
  $("stop").onclick = () => (answers.length ? finish() : exit());
  $("run").onclick = () => {
    $("training").close();
    targets = items.map((_, i) => i);
    for (let i = targets.length - 1; i > 0; i--) {
      let j = Math.floor(Math.random() * (i + 1));
      [targets[i], targets[j]] = [targets[j], targets[i]];
    }
    targets.length = +$("rounds").value;
    active = true;
    answers = [];
    $("sea").classList.add("testing");
    $("trial").hidden = false;
    $("settings").hidden = true;
    $("skip").disabled = true;
    question();
  };
  $("saveTest").onclick = () =>
    download(
      JSON.stringify(
        { ids: summary.ids, ...summarize(answers), answers },
        null,
        2,
      ),
      summary.batch + "-recognition.json",
      "application/json",
    );
  return { load, json, exit };
}
