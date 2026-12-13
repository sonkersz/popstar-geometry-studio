import {
  defaults,
  specs,
  clean,
  model,
  stl,
  zip,
  uid,
  batchID,
  validate,
  version,
  legacy,
  canopy,
  family,
  signature,
} from "./core.js";
import { viewer, imported, relief, paint, seabed, silhouette } from "./view.js";
import { nearest, entry } from "./batch.js";
const key = "popstar-browser-registry-v2";
const $ = (id) => document.getElementById(id),
  canvas = $("view");
let p = { ...defaults },
  m,
  preview,
  reg = [];
try {
  reg = JSON.parse(localStorage.getItem("popstar-browser-registry-v2") || "[]");
  if (!Array.isArray(reg)) reg = [];
} catch {}
const names = {
  seed: "Batch seed",
  unit: "Individual number",
  diameter: "Body scale (mm)",
  height: "Height (mm)",
  hole: "Through-hole (mm)",
  lobes: "Branch bias",
  asymmetry: "Asymmetry (%)",
  lobeSize: "Lobe size (%)",
  smoothness: "Smoothness (%)",
  pipeOD: "Pipe OD",
  clearance: "Clearance",
  wall: "Wall",
  depth: "Depth",
  chamfer: "Chamfer",
};
for (let [k, s] of Object.entries(specs)) {
  let label = document.createElement("label");
  label.textContent = names[k];
  let inp = document.createElement("input");
  inp.type = "number";
  inp.min = s[0];
  inp.max = s[1];
  inp.step = s[2];
  inp.value = p[k];
  inp.id = "p_" + k;
  inp.addEventListener("change", () => {
    setParams({ ...p, [k]: Number(inp.value) });
  });
  label.append(inp);
  $(
    ["seed", "unit"].includes(k)
      ? "identity"
      : ["pipeOD", "clearance", "wall", "depth", "chamfer"].includes(k)
        ? "mount"
        : "controls",
  ).append(label);
}
function batchEntries(seed) {
  return reg.filter((e) => e.parameters.seed === seed);
}
function batchTemplate(q) {
  let a = batchEntries(q.seed);
  return a.length ? { ...a[0].parameters, seed: q.seed, unit: q.unit } : q;
}
function setParams(q) {
  p = clean(batchTemplate(clean(q)));
  for (let k in p) $("p_" + k).value = p[k];
  tool = null;
  invalidate();
  refresh();
}
function nextFree(seed, start = 1) {
  let used = new Set(batchEntries(seed).map((e) => e.parameters.unit));
  while (start <= 999999 && used.has(start)) start++;
  return start;
}
function draw(target, mesh, yaw, pitch) {
  const c = target.getContext("2d"),
    w = target.width,
    h = target.height;
  const points = mesh.v.map(([x, y, z]) => [
    x * Math.cos(yaw) + y * Math.sin(yaw),
    z * Math.cos(pitch) +
      (y * Math.cos(yaw) - x * Math.sin(yaw)) * Math.sin(pitch),
  ]);
  const bounds = [0, 1].map((i) =>
    points.reduce(
      ([lo, hi], v) => [Math.min(lo, v[i]), Math.max(hi, v[i])],
      [Infinity, -Infinity],
    ),
  );
  const scale =
    0.88 *
    Math.min(
      w / (bounds[0][1] - bounds[0][0]),
      h / (bounds[1][1] - bounds[1][0]),
    );
  c.resetTransform();
  c.clearRect(0, 0, w, h);
  c.fillStyle = target.id === "top" ? "#f5f5f7" : "white";
  c.fillRect(0, 0, w, h);
  c.translate(w / 2, h / 2);
  c.scale(scale, -scale);
  c.translate(...bounds.map(([a, b]) => -(a + b) / 2));
  c.fillStyle = c.strokeStyle = "#17181a";
  c.lineWidth = 0.7 / scale;
  for (let [a, b, d] of mesh.f) {
    c.beginPath();
    c.moveTo(...points[a]);
    c.lineTo(...points[b]);
    c.lineTo(...points[d]);
    c.closePath();
    c.fill();
    c.stroke();
  }
}
function download(data, name, type = "application/octet-stream") {
  let url = URL.createObjectURL(
    data instanceof Blob ? data : new Blob([data], { type }),
  );
  let a = document.createElement("a");
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
$("random").onclick = () => {
  let seed;
  do {
    seed = crypto.getRandomValues(new Uint32Array(1))[0] & 0x7fffffff;
  } while (batchEntries(seed).length || family({ seed }) === family(p));
  setParams({ ...p, seed, unit: 1 });
};
$("nextUnit").onclick = () => {
  let n = nextFree(p.seed, p.unit + 1);
  if (n > 999999) {
    status("No higher individual numbers available.");
    return;
  }
  setParams({ ...p, unit: n });
};
async function refs(mesh) {
  let files = [];
  for (let [name, y, a] of [
    ["front", 0, 0],
    ["side", Math.PI / 2, 0],
    ["top", 0, Math.PI / 2],
    ["iso", Math.atan(-0.75), Math.atan(1 / 1.25)],
  ]) {
    let c = document.createElement("canvas");
    c.width = c.height = 450;
    draw(c, mesh, y, a);
    let b = await new Promise((r) => c.toBlob(r, "image/png"));
    files.push([
      uid(mesh.p) + "-" + name + ".png",
      new Uint8Array(await b.arrayBuffer()),
    ]);
  }
  return files;
}
let algorithm = version,
  tool = null,
  timer,
  worker,
  items = [],
  shown = false,
  runKey = "",
  complete = false,
  scale = 1;
const view = viewer(canvas);
function status(s) {
  clearTimeout(timer);
  $("status").textContent = s;
  timer = setTimeout(() => ($("status").textContent = ""), 5000);
}
function threshold() {
  return Math.min(30, Math.max(0.1, +$("threshold").value || 0.1));
}
function controls(valid) {
  for (let k of ["save", "export", "refs", "preview", "batch"])
    $(k).disabled = !valid || (!!tool && k !== "export");
}
function refresh() {
  let members = batchEntries(p.seed);
  algorithm = members[0]?.algorithm || version;
  $("apply").disabled = algorithm === legacy;
  $("id").textContent = uid(p);
  $("batchInfo").textContent = tool
    ? "Boolean · export only"
    : (algorithm === legacy ? "Radial v2" : family(p, algorithm)[0]) +
      " · " +
      members.length +
      " registered";
  $("lock").textContent = members.length ? "Locked" : "";
  for (let k in p)
    $("p_" + k).disabled = !["seed", "unit"].includes(k) && !!members.length;
  $("report").replaceChildren();
  controls(false);
  $("valid").textContent = "Invalid";
  try {
    m = model(p, 0, false, algorithm, tool);
    let t = validate(m),
      bounds = [0, 1, 2].map((i) => {
        let a = m.v.map((v) => v[i]);
        return (
          a.reduce((x, y) => Math.max(x, y), -Infinity) -
          a.reduce((x, y) => Math.min(x, y), Infinity)
        ).toFixed(1);
      });
    let d = nearest(signature(m), reg, uid(p));
    for (let [name, value] of [
      ["Size (mm)", bounds.join(" × ")],
      ["Volume", (t.vol / 1000).toFixed(1) + " cm³"],
      ["Bore", (p.pipeOD + p.clearance).toFixed(2) + " mm"],
      ["Triangles", m.f.length.toLocaleString()],
      ["Nearest difference", isFinite(d) ? d.toFixed(1) + "%" : "—"],
    ]) {
      let el = document.createElement("div");
      el.className = "metric";
      el.append(name);
      let b = document.createElement("strong");
      b.textContent = value;
      el.append(b);
      $("report").append(el);
    }
    $("valid").textContent = t.valid ? "Watertight" : "Invalid";
    controls(t.valid);
    showMesh();
    if (!t.valid) status("Mesh failed checks. Change geometry or unit.");
  } catch (e) {
    m = null;
    canvas.style.visibility = "hidden";
    $("top").width = 420;
    status(e.message);
  }
}
function showMesh() {
  if (!m) return;
  let g = tool ? 0 : +$("foul").value;
  $("foul").disabled = !!tool;
  $("foulval").textContent = g + " mm";
  try {
    preview = g ? model(p, g, false, algorithm) : m;
  } catch (e) {
    preview = m;
    $("foul").value = 0;
    $("foulval").textContent = "0 mm";
    status("Growth preview unavailable. Showing clean mesh.");
  }
  canvas.style.visibility = "visible";
  view.set(preview);
  draw($("top"), preview, 0, Math.PI / 2);
}
$("foul").oninput = showMesh;
for (let b of document.querySelectorAll("[data-view]"))
  b.onclick = () => view.orient(b.dataset.view);
$("reset").onclick = view.fit;
$("plus").onclick = () => view.zoom(1.2);
$("minus").onclick = () => view.zoom(1 / 1.2);
$("wire").onclick = () => $("wire").classList.toggle("active", view.wire());
$("export").onclick = () =>
  download(stl(m), uid(p) + (tool ? "-boolean" : "") + ".stl");
$("coupon").onclick = () =>
  download(
    stl(model(p, 0, true)),
    "fit-coupon-" + p.pipeOD + "-" + p.clearance + ".stl",
  );
$("refs").onclick = async () => {
  let mesh = m;
  download(
    zip([
      [uid(mesh.p) + ".json", JSON.stringify(entry(mesh, algorithm), null, 2)],
      [uid(mesh.p) + ".stl", stl(mesh)],
      ...(await refs(mesh)),
    ]),
    uid(mesh.p) + "-references.zip",
  );
};
$("apply").onclick = async () => {
  try {
    let file = $("tool").files[0];
    if (!file || file.size > 12000000)
      throw Error("Select an STL up to 12 MB.");
    tool = imported(
      await file.arrayBuffer(),
      p,
      model(p).base,
      ["tx", "ty", "tz"].map((k) => +$(k).value),
      $("operation").value === "Subtract",
    );
    refresh();
  } catch (e) {
    status(e.message);
  }
};
$("clear").onclick = () => {
  tool = null;
  refresh();
};
function persist(list) {
  try {
    localStorage.setItem(key, JSON.stringify(list));
  } catch {
    status("Local storage full. Export registry JSON.");
  }
  reg = list;
}
$("save").onclick = () => {
  if (reg.some((e) => e.id === uid(p))) return status("Already registered.");
  let e = entry(m, algorithm);
  if (nearest(e.profile, reg) < threshold())
    return status("Too similar. Try another unit.");
  persist([...reg, e]);
  setParams(p);
};
let matches = [];
// Outer radii alone cannot show open loops. Draw visible registry previews
// from the mesh and cache the small rasters during this session.
const thumbnails = new Map();
const visible = new Set();
let rendering = false;
function renderNext() {
  let c = visible.values().next().value;
  if (!c) {
    rendering = false;
    return;
  }
  rendering = true;
  visible.delete(c);
  let e = c.record;
  if (c.isConnected) {
    draw(c, model(e.parameters, 0, false, e.algorithm), 0, Math.PI / 2);
    let thumb = document.createElement("canvas");
    thumb.width = thumb.height = c.width;
    thumb.getContext("2d").drawImage(c, 0, 0);
    if (thumbnails.size >= 150)
      thumbnails.delete(thumbnails.keys().next().value);
    thumbnails.set(e.id, thumb);
  }
  requestAnimationFrame(renderNext);
}
const observer = new IntersectionObserver((entries) => {
  for (const entry of entries) {
    if (entry.isIntersecting) {
      visible.add(entry.target);
      observer.unobserve(entry.target);
    }
  }
  if (!rendering && visible.size) renderNext();
});

function library() {
  observer.disconnect();
  visible.clear();
  matches = [];
  let q = $("search").value.toLowerCase();
  $("registry").replaceChildren();
  for (let e of reg.slice().reverse()) {
    let name =
      e.algorithm === legacy ? "Radial" : family(e.parameters, e.algorithm)[0];
    if (!(e.id + " " + name).toLowerCase().includes(q)) continue;
    matches.push(e);
    let b = document.createElement("button"),
      c = document.createElement("canvas");
    c.width = c.height = 200;
    if (!e.profile)
      e.profile = signature(model(e.parameters, 0, false, e.algorithm));
    if (thumbnails.has(e.id))
      c.getContext("2d").drawImage(thumbnails.get(e.id), 0, 0);
    else {
      silhouette(c, e.profile[0]);
      if (e.algorithm === version) {
        c.record = e;
        observer.observe(c);
      }
    }
    b.append(c, e.id);
    b.title = name;
    b.onclick = () => {
      page("design");
      setParams(e.parameters);
    };
    $("registry").append(b);
  }
  if (!$("registry").children.length)
    $("registry").textContent = reg.length
      ? "No matches"
      : "No registered identifiers";
}
$("search").oninput = library;
$("registryExport").onclick = () =>
  download(
    JSON.stringify(reg, null, 2),
    "popstar-registry.json",
    "application/json",
  );
$("registryImport").onclick = () => $("regfile").click();
$("regfile").onchange = async () => {
  try {
    let list = JSON.parse(await $("regfile").files[0].text());
    if (!Array.isArray(list) || list.length > 5000)
      throw Error("Invalid registry");
    let map = new Map(reg.map((e) => [e.id, e])),
      templates = new Map();
    for (let e of [...reg, ...list]) {
      if (!e.parameters || ![legacy, canopy, version].includes(e.algorithm))
        throw Error("Unsupported record");
      let q = clean(e.parameters),
        template = JSON.stringify({ ...q, unit: 0, algorithm: e.algorithm });
      if (
        uid(q) !== e.id ||
        (templates.has(q.seed) && templates.get(q.seed) !== template) ||
        (e.algorithm === legacy && q.hole)
      )
        throw Error("Conflicting or invalid batch");
      templates.set(q.seed, template);
      if (!map.has(e.id)) {
        let mesh = model(q, 0, false, e.algorithm);
        if (!validate(mesh).valid) throw Error("Invalid mesh");
        map.set(e.id, entry(mesh, e.algorithm));
        if (map.size % 10 === 0) await new Promise((r) => setTimeout(r, 0));
      }
    }
    persist([...map.values()]);
    setParams(p);
    library();
    status("Registry merged.");
  } catch (e) {
    status(e.message);
  } finally {
    $("regfile").value = "";
  }
};
$("track").onclick = () => {
  if (!matches.length || matches.length > 100)
    return status("Select 1–100 IDs using search.");
  page("sea", matches);
};
function page(name, saved = null) {
  if (name !== "sea") auto = false;
  if (name === "sea" && !saved && tool)
    return status("Clear the Boolean tool first.");

  for (let b of document.querySelectorAll("[data-page]")) {
    let active = b.dataset.page === name;
    $(b.dataset.page).hidden = !active;
    b.classList.toggle("active", active);
  }
  $("export").style.visibility = name === "design" ? "visible" : "hidden";
  if (name === "library") library();
  if (name === "sea") start(saved);
}
for (let b of document.querySelectorAll("[data-page]"))
  b.onclick = () => page(b.dataset.page);
function invalidate() {
  worker?.terminate();
  worker = null;
  items = [];
  complete = false;
  runKey = "";
}
let fieldCount = 50;
function layout() {
  let n = fieldCount,
    cols = Math.min(n, Math.ceil(Math.sqrt(n * 1.85)));
  if (innerWidth < 720) cols = innerWidth < 480 ? 3 : 5;
  $("field").style.gridTemplateColumns = "repeat(" + cols + ",1fr)";
  $("field").style.gridAutoRows =
    "minmax(" +
    Math.max(84, Math.floor((innerWidth / cols) * 0.76)) +
    "px,1fr)";
}
window.addEventListener("resize", layout);
function shuffle() {
  for (let { c } of items) {
    c.style.transform =
      "translate(" +
      (Math.random() * 12 - 6) +
      "%," +
      (Math.random() * 12 - 6) +
      "%) rotate(" +
      Math.random() * 360 +
      "deg)";
    c.parentElement.style.order = Math.floor(Math.random() * 10000);
  }
}
function labelIDs() {
  $("reveal").textContent = shown ? "Hide IDs" : "Reveal IDs";
  for (let { label } of items) label.hidden = !shown;
}
function paintAll() {
  let g = +$("growth").value;
  $("mm").textContent = g + " mm";
  for (let { c, z, item, itemScale } of items)
    paint(c, z, g, itemScale, item.parameters.unit);
}
$("growth").oninput = paintAll;
$("shuffle").onclick = shuffle;
$("reveal").onclick = () => {
  shown = !shown;
  labelIDs();
};
$("preview").onclick = () => page("sea");
$("batch").onclick = () => {
  page("sea");
  auto = true;
  if (complete) produce();
};
$("cancel").onclick = () => {
  invalidate();
  page("design");
};
$("produce").onclick = produce;
let auto = false;
function start(saved) {
  let n = saved?.length || +$("batchsize").value,
    config = { saved, start: p, algorithm, n, threshold: threshold() },
    hash = JSON.stringify(config);
  if (hash === runKey) return;
  invalidate();
  fieldCount = n;
  auto = false;
  $("produce").hidden = !!saved;
  runKey = hash;
  shown = false;
  labelIDs();
  layout();
  $("field").replaceChildren();
  $("cancel").hidden = false;
  $("produce").disabled = true;
  let caption = saved ? "Registry" : batchID(p);
  $("count").textContent = caption + " · 0 / " + n;
  if (!$("field").style.backgroundImage) seabed($("field"));
  scale =
    74 /
    (Math.max(
      ...(saved || [{ parameters: p }]).map((e) =>
        Math.max(
          e.parameters.diameter,
          e.parameters.pipeOD / 2 + e.parameters.wall,
        ),
      ),
    ) +
      12);
  worker = new Worker("./worker.js", { type: "module" });
  worker.onerror = () => {
    status("Batch worker failed.");
    invalidate();
  };
  worker.onmessage = ({
    data: { item, data, attempts, done, error, ready },
  }) => {
    if (ready) {
      worker.postMessage({ ...config, reg });
      return;
    }
    if (error) {
      status(error);
      invalidate();
      return;
    }
    if (item) {
      let b = document.createElement("button"),
        label = document.createElement("span"),
        c = document.createElement("canvas");
      c.width = c.height = 172;
      label.textContent = item.id;
      label.hidden = !shown;
      b.setAttribute("aria-label", "Toggle identifier " + (items.length + 1));
      b.onclick = () => (label.hidden = !label.hidden);
      b.append(c, label);
      $("field").append(b);
      let itemScale = Math.min(scale, 74 / (Math.max(...item.profile[0]) + 9));
      let z = relief(data, itemScale);
      items.push({ c, z, item, data, label, itemScale });
      c.style.transform = "rotate(" + Math.random() * 360 + "deg)";
      paint(c, z, +$("growth").value, itemScale, item.parameters.unit);
    }
    $("count").textContent =
      caption +
      " · " +
      items.length +
      " / " +
      n +
      (saved ? "" : " · " + (attempts - items.length) + " rejected");
    if (done) {
      worker.terminate();
      worker = null;
      complete = items.length === n;
      $("cancel").hidden = true;
      $("produce").disabled = !complete;
      if (!complete) {
        runKey = "";
        status("Incomplete batch. Lower the threshold or change settings.");
        return;
      }
      scale =
        74 /
        (Math.max(...items.map((x) => Math.max(...x.item.profile[0]))) + 9);
      for (let x of items) {
        x.z = relief(x.data, scale);
        x.itemScale = scale;
      }
      paintAll();
      shuffle();
      if (saved) complete = false;
      if (auto) produce();
    }
  };
}
function produce() {
  if (!complete) return;
  let list = items.map((x) => x.item),
    files = items.map((x) => [x.item.id + ".stl", x.data]);
  files.push(["registry.json", JSON.stringify(list, null, 2)]);
  download(zip(files), batchID(p) + "-batch.zip");
  persist([...reg, ...list]);
  complete = false;
  auto = false;
  runKey = "";
  $("produce").disabled = true;
  $("count").textContent = batchID(p) + " · " + list.length + " registered";
  refresh();
}
status("");
page("design");
setParams(p);
document.body.inert = false;
