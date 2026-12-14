import * as T from "./lib/view.js";
import { rng } from "./core.js";

const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
const tau = 2 * Math.PI;
// Interleaved spatial frequencies produce contiguous, repeatable growth patches.
// Input positions and offsets are millimetres, local to the printed marker.
export function patch(x, y, z, phase) {
  return (
    0.5 +
    0.17 * Math.sin(0.135 * x + 0.071 * z + phase) +
    0.14 * Math.sin(y * 0.168 - x * 0.04 + phase * 3) +
    0.11 * Math.sin(z * 0.19 + y * 0.046 + phase * 7) +
    0.065 * Math.sin(x * 0.46 + y * 0.28 - z * 0.15) +
    0.052 * Math.sin(y * 0.65 - z * 0.46 + phase)
  );
}
export function growthAt(patch, amount, coverage) {
  if (!coverage || !amount) return 0;
  return (
    amount *
    clamp((patch + coverage / 100 - 1) * 4) *
    (0.38 + 0.62 * clamp(patch))
  );
}
export function surface(data) {
  const raw = new T.STLLoader().parse(
    data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
  );
  raw.deleteAttribute("normal");
  const geo = T.mergeVertices(raw, 1e-5);
  raw.dispose();
  geo.computeVertexNormals();
  geo.computeBoundingBox();
  let pos = geo.attributes.position;
  geo.setAttribute(
    "color",
    new T.Float32BufferAttribute(new Float32Array(pos.count * 3), 3),
  );
  return {
    geo,
    base: pos.array.slice(),
    normals: geo.attributes.normal.array.slice(),
    height: geo.boundingBox.max.z,
  };
}
const clean = new T.Color(0xe1ece6),
  olive = new T.Color(0x778641),
  dark = new T.Color(0x526237),
  rust = new T.Color(0xb88662);
export function colonize(shell, seed, mm, coverage) {
  let { geo, base, normals } = shell;
  const rand = rng(seed),
    phase = rand() * tau,
    positions = geo.attributes.position,
    colors = geo.attributes.color;
  let tint = new T.Color(),
    moss = new T.Color(),
    colonies = [];
  for (let i = 0; i < base.length; i += 3) {
    const x = base[i],
      y = base[i + 1],
      z = base[i + 2],
      p = patch(x, y, z, phase),
      grain = rand();
    // The long, sparse sleeve triangles should not smear one patch over the full socket.
    const d =
      growthAt(p, mm, coverage) *
      clamp((z - shell.height * 0.34) / 8) *
      (0.85 + 0.15 * grain);
    for (let j = i; j < i + 3; j++)
      positions.array[j] = d ? base[j] + d * normals[j] : base[j];
    const spread = clamp(d / 2.3);
    moss
      .copy(dark)
      .lerp(olive, grain)
      .lerp(rust, clamp(Math.sin(0.15 * y + 0.21 * z + phase) * 1.9 - 0.99));
    tint
      .copy(clean)
      .lerp(moss, spread)
      .multiplyScalar(1 + spread * (grain - 0.56) * 0.68);
    tint.toArray(colors.array, i);
    const pick = rand();
    if (pick < 0.13 && d > 0.55 && z > shell.height * 0.39) {
      colonies.push([
        positions.array[i],
        positions.array[i + 1],
        positions.array[i + 2],
        d * (0.12 + 0.23 * grain),
        grain,
      ]);
    }
  }
  colors.needsUpdate = positions.needsUpdate = true;
  geo.computeVertexNormals();
  geo.computeBoundingSphere();
  return colonies;
}

// A repeatable sand and rubble texture with detail from sub-mm grains up to
// broad patches of dark substrate. All scene assets are generated locally.
function sand() {
  let c = document.createElement("canvas");
  c.width = c.height = 1024;
  let ctx = c.getContext("2d"),
    rand = rng(871),
    im = ctx.createImageData(1024, 1024);
  for (let i = 0; i < 1024 * 1024; i++) {
    let x = ((i % 1024) * tau) / 1024,
      y = ((i >> 10) * tau) / 1024;
    let b =
      Math.sin(3 * x + 1.4 * Math.sin(2 * y)) +
      Math.cos(4 * y + Math.cos(3 * x)) +
      0.5 * Math.cos(7 * x + 11 * y);
    let n =
      10 * b +
      6 * Math.sin(28 * y + 3 * Math.sin(x * 3 + y * 3)) +
      42 * (rand() - 0.5);
    im.data.set([143 + n, 150 + n, 126 + n, 255], i * 4);
  }
  ctx.putImageData(im, 0, 0);
  for (let i = 0; i < 29000; i++) {
    let x = rand() * 1024,
      y = rand() * 1024,
      r = 0.55 + rand() ** 6 * 5;
    ctx.fillStyle = rand() < 0.55 ? "#443f326b" : "#e6d6b164";
    ctx.beginPath();
    ctx.ellipse(x, y, r, r * (0.25 + 0.65 * rand()), tau * rand(), 0, tau);
    ctx.fill();
  }
  let tex = new T.CanvasTexture(c);
  tex.wrapS = tex.wrapT = T.RepeatWrapping;
  tex.repeat.set(26, 26);
  tex.colorSpace = T.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}
function ripple(shader) {
  shader.vertexShader =
    "varying vec3 reefPoint;\n" +
    shader.vertexShader.replace(
      "#include <worldpos_vertex>",
      `#include <worldpos_vertex>
 vec4 localReef = vec4(transformed,1.);
 #ifdef USE_INSTANCING
 localReef = instanceMatrix * localReef;
 #endif
 reefPoint = (modelMatrix*localReef).xyz;`,
    );
  shader.fragmentShader =
    "varying vec3 reefPoint;\n" +
    shader.fragmentShader.replace(
      "#include <color_fragment>",
      `#include <color_fragment>
 vec2 uvReef=(reefPoint.xy+reefPoint.z*vec2(.28,.41))*.024;
 vec2 flow = uvReef + .49*sin(uvReef.yx*1.64 + sin(uvReef*.87))+.15*cos(uvReef.yx*3.2);
 float l = abs(sin(flow.x+flow.y*.36)*cos(flow.y-flow.x*.44));
 float caustic = exp(-l*16.)+.28*exp(-l*6.);
 float grain=fract(sin(dot(floor(reefPoint*3.),vec3(37.2,83.8,14.3)))*1927.17);
 #ifdef USE_COLOR
 float moss=1.-smoothstep(.14,.66,diffuseColor.g);
 float bumps=sin(dot(reefPoint,vec3(.9,1.4,1.7))+sin(reefPoint.x*1.3))*cos(reefPoint.z*2.+reefPoint.y);
 diffuseColor.rgb *= 1.+moss*(.28*bumps+.46*(grain-.5));
 #endif
 diffuseColor.rgb *= (.86+.37*caustic+.11*grain);
 `,
    );
}
function material(opts = {}) {
  let m = new T.MeshLambertMaterial(opts);
  m.onBeforeCompile = ripple;
  return m;
}
function scatter(scene) {
  let bed = new T.Mesh(
    new T.PlaneGeometry(16000, 16000),
    material({ map: sand() }),
  );
  bed.receiveShadow = true;
  scene.add(bed);
  const matrix = new T.Object3D(),
    rand = rng(351);
  let stones = new T.InstancedMesh(
    new T.DodecahedronGeometry(1, 0),
    material(),
    4600,
  );
  for (let i = 0; i < stones.count; i++) {
    let size = 1 + Math.pow(rand(), 5) * 16;
    matrix.position.set(
      (rand() - 0.5) * 2800,
      (rand() - 0.5) * 2800,
      -0.09 * size,
    );
    matrix.scale.set(
      size,
      size * (0.4 + 0.48 * rand()),
      size * (0.19 + 0.55 * rand()),
    );
    matrix.rotation.set(0.35 * rand(), 0.3 * rand(), rand() * tau);
    matrix.updateMatrix();
    stones.setMatrixAt(i, matrix.matrix);
    stones.setColorAt(
      i,
      new T.Color().setHSL(
        0.06 + rand() * 0.18,
        0.08 + rand() * 0.25,
        0.2 + 0.48 * rand(),
      ),
    );
  }
  stones.castShadow = stones.receiveShadow = true;
  scene.add(stones);
  let points = [];
  for (let i = 0; i < 4400; i++)
    points.push((rand() - 0.5) * 2700, (rand() - 0.5) * 2700, rand() * 1380);
  let dust = new T.BufferGeometry();
  dust.setAttribute("position", new T.Float32BufferAttribute(points, 3));
  let particles = new T.Points(
    dust,
    new T.PointsMaterial({
      size: 1.5,
      color: 0xd1fcff,
      transparent: true,
      opacity: 0.23,
      depthWrite: false,
    }),
  );
  scene.add(particles);
  return particles;
}
export function dive($, download) {
  const canvas = $("water"),
    floor = $("floor"),
    field = $("field");
  const renderer = new T.WebGLRenderer({
    canvas,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.autoUpdate = false;
  renderer.shadowMap.type = T.PCFShadowMap;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(43, 1, 3, 13000);
  camera.up.set(0, 0, 1);
  camera.position.set(0, -1, 800);
  const orbit = new T.OrbitControls(camera, canvas);
  orbit.maxPolarAngle = 1.13;
  orbit.minDistance = 145;
  orbit.maxDistance = 5500;
  orbit.enablePan = false;
  const sun = new T.DirectionalLight(0xddffff, 2.4),
    ambient = new T.HemisphereLight(0xbef3ff, 0x6d998a, 1.75);
  sun.position.set(-650, -420, 1100);
  sun.castShadow = true;
  Object.assign(sun.shadow.camera, {
    left: -1200,
    right: 1200,
    top: 1200,
    bottom: -1200,
    near: 10,
    far: 3800,
  });
  sun.shadow.mapSize.set(2048, 2048);
  sun.shadow.normalBias = 0.65;
  sun.shadow.bias = -0.00015;
  sun.shadow.radius = 2;
  scene.background = new T.Color(0x226676);
  scene.fog = new T.FogExp2(0x226676, 0.00048);
  scene.add(ambient, sun);
  const particles = scatter(scene);
  const plastic = material({ vertexColors: true }),
    nodule = material(),
    pebble = new T.IcosahedronGeometry(1, 1);
  let cleanView = false;
  const params = {},
    controls = [],
    dummy = new T.Object3D();
  let rows = [],
    total = 0,
    selected = -1,
    shown = false,
    pattern = 0,
    layoutSeed = 0,
    frame = 0,
    needsGrowth = false,
    fitDistance = 900,
    framed = true;
  function range(section, id, name, min, max, step, value, unit, change) {
    const label = document.createElement("label"),
      el = document.createElement("input"),
      output = document.createElement("output");
    Object.assign(el, { type: "range", id, min, max, step, value });
    output.id = id === "growth" ? "mm" : id + "Value";
    function set(v) {
      el.value = v;
      params[id] = +el.value;
      output.textContent =
        (unit === " m"
          ? Number(el.value).toFixed(2).replace(/0$/, "")
          : el.value) + unit;
    }
    el.oninput = () => {
      set(el.value);
      change();
    };
    set(value);
    controls.push(() => set(value));
    label.append(name, el, output);
    $(section + "Controls").append(label);
    return set;
  }
  const setAngle = range(
    "camera",
    "tilt",
    "Off vertical",
    0,
    64,
    1,
    22,
    "°",
    () => aim(params.distance * 1000, params.tilt),
  );
  const setDistance = range(
    "camera",
    "distance",
    "Distance",
    0.15,
    5.5,
    0.01,
    0.9,
    " m",
    () => {
      framed = false;
      aim(params.distance * 1000, params.tilt);
    },
  );
  range("water", "visibility", "Visibility", 0.5, 12, 0.5, 5, " m", water);
  range("water", "light", "Sunlight", 10, 100, 5, 80, "%", water);
  range("water", "turbidity", "Particles", 0, 100, 5, 25, "%", water);
  const setGrowth = range(
    "bio",
    "growth",
    "Growth",
    0,
    14,
    0.5,
    4,
    " mm",
    growth,
  );
  const setCoverage = range(
    "bio",
    "coverage",
    "Coverage",
    0,
    100,
    5,
    65,
    "%",
    growth,
  );
  range("site", "spacing", "Spacing", 0.16, 0.65, 0.01, 0.2, " m", layout);
  function water() {
    const light = params.light / 100,
      particlesAmount = params.turbidity / 100;
    sun.intensity = 3.4 * light;
    ambient.intensity = 0.38 + 1.54 * light;
    scene.fog.density =
      (1.9 + particlesAmount * 1.9) / (params.visibility * 1000);
    scene.fog.color.setHex(0x226676).multiplyScalar(0.18 + light);
    scene.background.copy(scene.fog.color);
    particles.material.opacity = particlesAmount * 0.69;
    particles.geometry.setDrawRange(0, Math.round(particlesAmount * 4400));
    queue();
  }
  function recolor(row) {
    const { seed, unit } = row.item.parameters;
    const list = colonize(
      row.shell,
      seed ^ Math.imul(2654435761, unit) ^ Math.imul(pattern, 131071),
      cleanView ? 0 : params.growth,
      params.coverage,
    );
    let c = row.clumps;
    if (!c || c.instanceMatrix.count < list.length) {
      if (c) {
        row.group.remove(c);
        c.dispose();
      }
      c = row.clumps = new T.InstancedMesh(
        pebble,
        nodule,
        Math.max(600, list.length),
      );
      c.castShadow = c.receiveShadow = true;
      row.group.add(c);
    }
    c.count = list.length;
    list.forEach(([x, y, z, r, t], i) => {
      dummy.position.set(x, y, z);
      dummy.scale.set(r, r * (0.8 + t * 0.6), r * 1.26);
      dummy.rotation.set(t * 5, t * 3, t * tau);
      dummy.updateMatrix();
      c.setMatrixAt(i, dummy.matrix);
      c.setColorAt(
        i,
        new T.Color(t < 0.19 ? 0xc29774 : t < 0.6 ? 0x72763d : 0x929859),
      );
    });
    c.instanceMatrix.needsUpdate = true;
    if (c.instanceColor) c.instanceColor.needsUpdate = true;
    c.boundingSphere = null;
  }
  function growth(compare = false) {
    cleanView = compare;
    $("compare").textContent = cleanView ? "Show growth" : "Show clean";
    $("compare").disabled = !params.growth || !params.coverage;
    for (const b of $("ages").children)
      b.classList.toggle("active", +b.dataset.mm === params.growth);
    needsGrowth = true;
    queue();
  }
  function queue() {
    if (!frame) frame = requestAnimationFrame(draw);
  }
  function draw() {
    frame = 0;
    if (!floor.clientWidth) return;
    if (needsGrowth) {
      renderer.shadowMap.needsUpdate = true;
      for (const row of rows) recolor(row);
      needsGrowth = false;
    }
    renderer.render(scene, camera);
    const w = floor.clientWidth,
      h = floor.clientHeight;
    rows.forEach((row, i) => {
      const point = row.group.position.clone();
      point.z = row.shell.height * 0.58;
      point.project(camera);
      const offset = clamp(
        ((row.shell.height * 0.52 + params.growth) * h) /
          (2 *
            Math.tan((camera.fov * Math.PI) / 360) *
            camera.position.distanceTo(row.group.position)),
        14,
        h * 0.39,
      );
      const y = ((1 - point.y) * h) / 2 + offset + 9;
      row.button.hidden =
        point.z > 1 ||
        point.z < -1 ||
        Math.abs(point.x) > 1 ||
        Math.abs(point.y) > 1;
      row.button.style.left = clamp(((point.x + 1) * w) / 2, 62, w - 62) + "px";
      row.button.style.top = clamp(y, 15, h - 18) + "px";
      row.label.hidden = !shown || (selected >= 0 && selected !== i);
    });
  }
  function focus() {
    rows.forEach((row, i) => {
      row.label.hidden = !shown || (selected >= 0 && selected !== i);
    });
    $("focus").textContent =
      selected < 0
        ? "Site"
        : shown
          ? rows[selected].item.id
          : selected + 1 + " / " + rows.length;
    $("site").classList.toggle("active", selected < 0);
    $("single").classList.toggle("active", selected >= 0);
    $("reveal").textContent = shown ? "Hide IDs" : "Reveal IDs";
    queue();
  }
  function aim(dist, angle, azimuth = orbit.getAzimuthalAngle()) {
    const a = Math.max(0.0001, (angle * Math.PI) / 180),
      target = orbit.target;
    if (selected >= 0) {
      target.copy(rows[selected].group.position);
      target.z = rows[selected].shell.height * 0.66;
    } else target.set(0, 0, 61);
    camera.position
      .set(
        Math.sin(a) * Math.sin(azimuth),
        -Math.sin(a) * Math.cos(azimuth),
        Math.cos(a),
      )
      .multiplyScalar(dist)
      .add(target);
    orbit.update();
    queue();
  }
  function choose(index) {
    if (!rows.length && index >= 0) return;
    selected = index;
    framed = true;
    const size =
      index < 0
        ? fitDistance
        : Math.max(
            202,
            (rows[index].shell.height * 2.45) / Math.min(1, camera.aspect),
          );
    aim(size, params.tilt, index < 0 ? 0 : orbit.getAzimuthalAngle());
    focus();
  }
  function layout() {
    if (!total || !floor.clientWidth) return;
    let cols = Math.min(
        total,
        Math.max(1, Math.round(Math.sqrt(total * camera.aspect))),
      ),
      lines = Math.ceil(total / cols);
    const pitch = params.spacing * 1000,
      rand = rng(1337 + layoutSeed),
      order = Array.from({ length: total }, (_, i) => i);
    for (let i = total - 1; i > 0; i--) {
      let j = Math.floor(rand() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    for (let i = 0; i < rows.length; i++) {
      const group = rows[i].group,
        slot = order[i],
        line = Math.floor(slot / cols);
      let count = Math.min(cols, total - line * cols);
      group.position.set(
        ((slot % cols) - (count - 1) / 2 + 0.16 * (rand() - 0.5)) * pitch,
        ((lines - 1) / 2 - line + 0.16 * (rand() - 0.5)) * pitch,
        0,
      );
      group.rotation.z = rand() * tau;
    }
    let span = Math.max(
      ((cols - 1) * pitch + 168) / camera.aspect,
      (lines - 1) * pitch + 168,
    );
    fitDistance = clamp(
      (span * (camera.aspect < 1 ? 0.61 : 0.56)) /
        Math.tan((camera.fov * Math.PI) / 360) +
        pitch * (lines - 1) * 0.21,
      225,
      5500,
    );
    let extent = Math.max(600, pitch * Math.max(cols, lines) * 0.65);
    Object.assign(sun.shadow.camera, {
      left: -extent,
      right: extent,
      top: extent,
      bottom: -extent,
    });
    sun.shadow.camera.updateProjectionMatrix();
    renderer.shadowMap.needsUpdate = true;
    aim(
      framed && selected < 0 ? fitDistance : params.distance * 1000,
      params.tilt,
    );
  }
  function resize() {
    const w = floor.clientWidth,
      h = floor.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(2, devicePixelRatio));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    layout();
    queue();
  }
  new ResizeObserver(resize).observe(floor);
  orbit.addEventListener("start", () => (framed = false));
  orbit.addEventListener("change", () => {
    setDistance(camera.position.distanceTo(orbit.target) / 1000);
    setAngle(Math.round((orbit.getPolarAngle() * 180) / Math.PI));
    queue();
  });
  let down,
    answer = null;
  canvas.addEventListener(
    "pointerdown",
    (e) => (down = [e.clientX, e.clientY]),
  );
  canvas.addEventListener("pointerup", (e) => {
    if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5)
      return;
    const box = canvas.getBoundingClientRect(),
      ray = new T.Raycaster();
    ray.setFromCamera(
      new T.Vector2(
        (2 * (e.clientX - box.left)) / box.width - 1,
        1 - (2 * (e.clientY - box.top)) / box.height,
      ),
      camera,
    );
    let hit = ray.intersectObjects(
      rows.flatMap((r) => [r.mesh, r.clumps]),
      false,
    )[0];
    if (hit) {
      const i = rows.findIndex((r) => r.group === hit.object.parent);
      if (answer) answer(i);
      else choose(i);
    }
  });
  $("single").onclick = () => choose(Math.max(0, selected));
  $("site").onclick = () => choose(-1);
  $("oblique").onclick = () => aim(params.distance * 1000, 46, 0);
  $("overhead").onclick = () => aim(params.distance * 1000, 0, 0);
  $("prev").onclick = () => {
    if (rows.length)
      choose(
        selected < 0
          ? rows.length - 1
          : (selected + rows.length - 1) % rows.length,
      );
  };
  $("next").onclick = () => {
    if (rows.length) choose((selected + 1) % rows.length);
  };
  $("shuffle").onclick = () => {
    layoutSeed++;
    layout();
  };
  $("compare").onclick = () => growth(!cleanView);
  $("pattern").onclick = () => {
    pattern++;
    growth();
  };
  $("reveal").onclick = () => {
    shown = !shown;
    focus();
  };
  for (const b of $("ages").children)
    b.onclick = () => {
      setGrowth(b.dataset.mm);
      setCoverage(+b.dataset.mm === 10 ? 90 : 65);
      growth();
    };
  $("restore").onclick = () => {
    controls.forEach((reset) => reset());
    pattern = layoutSeed = 0;
    shown = false;
    selected = -1;
    framed = true;
    water();
    growth();
    layout();
    choose(-1);
  };
  $("photo").onclick = () => {
    if (!rows.length) return;
    draw();
    const result = document.createElement("canvas");
    result.width = canvas.width;
    result.height = canvas.height;
    const ctx = result.getContext("2d");
    ctx.drawImage(canvas, 0, 0);
    ctx.scale(
      canvas.width / canvas.clientWidth,
      canvas.height / canvas.clientHeight,
    );
    ctx.font = "12px system-ui";
    ctx.textAlign = "center";
    if (shown)
      for (const row of rows)
        if (!row.button.hidden && !row.label.hidden) {
          const x = parseFloat(row.button.style.left),
            y = parseFloat(row.button.style.top),
            w = ctx.measureText(row.item.id).width + 12;
          ctx.fillStyle = "#112535df";
          ctx.fillRect(x - w / 2, y - 10, w, 20);
          ctx.fillStyle = "#fff";
          ctx.fillText(row.item.id, x, y + 4);
        }
    const name =
      (selected < 0 ? rows[0].item.batchId + "-site" : rows[selected].item.id) +
      "-sim-" +
      (cleanView || !params.coverage ? 0 : params.growth) +
      "mm.png";
    result.toBlob((blob) => download(blob, name), "image/png");
  };
  function clear() {
    for (let r of rows) {
      scene.remove(r.group);
      r.shell.geo.dispose();
      r.clumps.dispose();
    }
    total = 0;
    rows = [];
    selected = -1;
    field.replaceChildren();
    queue();
  }
  function begin(count) {
    clear();
    total = count;
    shown = false;
    layoutSeed = 0;
    framed = true;
    growth();
    resize();
    choose(-1);
  }
  function add(item, data) {
    let shell = surface(data),
      mesh = new T.Mesh(shell.geo, plastic),
      group = new T.Group();
    mesh.castShadow = mesh.receiveShadow = true;
    group.add(mesh);
    scene.add(group);
    let button = document.createElement("button"),
      label = document.createElement("span");
    label.textContent = item.id;
    label.hidden = !shown;
    button.append(label);
    field.append(button);
    const row = { item, mesh, shell, group, button, label };
    button.onclick = () => choose(rows.indexOf(row));
    rows.push(row);
    recolor(row);
    layout();
    focus();
  }
  water();
  function question(callback) {
    answer = callback;
    orbit.enabled = !callback;
    if (callback) {
      shown = false;
      layoutSeed = Math.floor(Math.random() * 1e8);
      selected = -1;
      framed = true;
      layout();
      choose(-1);
      if (frame) cancelAnimationFrame(frame);
      draw();
    }
  }
  return {
    begin,
    add,
    clear,
    question,
    conditions: () => ({
      ...params,
      pattern,
      layoutSeed,
      growth: cleanView ? 0 : params.growth,
    }),
  };
}
