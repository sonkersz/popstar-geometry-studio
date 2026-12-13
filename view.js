import * as T from "./lib/view.js";
import { rng } from "./core.js";
const directions = {
  iso: [0.75, -1, 0.78],
  top: [0, -0.00001, 1],
  bottom: [0, -0.00001, -1],
  front: [0, -1, 0],
  side: [1, 0, 0],
};
export function viewer(canvas) {
  let renderer = new T.WebGLRenderer({
    canvas,
    alpha: true,
    antialias: true,
    preserveDrawingBuffer: true,
  });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  let scene = new T.Scene(),
    camera = new T.OrthographicCamera(-1, 1, 1, -1, 0.1, 2000);
  camera.up.set(0, 0, 1);
  let controls = new T.OrbitControls(camera, canvas),
    center = new T.Vector3(),
    size = 110,
    mode = "iso";
  controls.minZoom = 0.3;
  controls.maxZoom = 12;
  let mat = new T.MeshStandardMaterial({
    color: 0x5093e4,
    roughness: 0.58,
    metalness: 0.09,
  });
  let mesh = new T.Mesh(new T.BufferGeometry(), mat);
  scene.add(mesh, new T.HemisphereLight(0xffffff, 0xb8cee8, 1.52));
  for (let [x, y, z, p] of [
    [-3, -5, 7, 2.65],
    [2, 4, 3, 2.4],
    [4, -2, 1, 0.45],
  ]) {
    let l = new T.DirectionalLight(0xffffff, p);
    l.position.set(x, y, z);
    scene.add(l);
  }
  function draw() {
    renderer.render(scene, camera);
  }
  controls.addEventListener("change", draw);
  controls.addEventListener("start", () =>
    document
      .querySelectorAll("[data-view]")
      .forEach((b) => b.classList.remove("active")),
  );
  function resize() {
    let w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    let s = size / Math.min(w, h);
    Object.assign(camera, {
      left: (-w * s) / 2,
      right: (w * s) / 2,
      top: (h * s) / 2,
      bottom: (-h * s) / 2,
    });
    camera.updateProjectionMatrix();
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  function orient(name) {
    mode = name;
    camera.position
      .set(...directions[name])
      .normalize()
      .multiplyScalar(350)
      .add(center);
    controls.target.copy(center);
    camera.zoom = 1;
    controls.update();
    resize();
    document
      .querySelectorAll("[data-view]")
      .forEach((b) => b.classList.toggle("active", b.dataset.view === name));
  }
  function set(m) {
    let geo = new T.BufferGeometry();
    geo.setAttribute("position", new T.Float32BufferAttribute(m.v.flat(), 3));
    geo.setIndex(m.f.flat());
    mesh.geometry.dispose();
    mesh.geometry = T.toCreasedNormals(geo, Math.PI / 4);
    geo.dispose();
    mesh.geometry.computeBoundingBox();
    let box = mesh.geometry.boundingBox;
    box.getCenter(center);
    size = Math.max(...box.getSize(new T.Vector3()).toArray()) * 1.4;
    orient(mode);
  }
  function zoom(f) {
    camera.zoom = Math.max(0.3, Math.min(12, camera.zoom * f));
    camera.updateProjectionMatrix();
    draw();
  }
  return {
    set,
    orient,
    zoom,
    wire() {
      mat.wireframe = !mat.wireframe;
      draw();
      return mat.wireframe;
    },
    fit() {
      orient(mode);
    },
  };
}
export function imported(buffer, p, base, offset, cut) {
  let geo = new T.STLLoader().parse(buffer);
  geo.center();
  geo.translate(offset[0], offset[1], base + offset[2]);
  let coords = geo.attributes.position.array;
  if (!coords.length || !coords.every(Number.isFinite))
    throw Error("Invalid STL coordinates.");
  return { coords, cut };
}
export function silhouette(canvas, radii) {
  let ctx = canvas.getContext("2d"),
    w = canvas.width,
    h = canvas.height,
    s = (0.443 * h) / Math.max(...radii);
  ctx.clearRect(0, 0, w, h);
  ctx.fillStyle = "#1c2531";
  ctx.beginPath();
  radii.forEach((r, i) => {
    let a = (i * Math.PI * 2) / radii.length;
    ctx.lineTo(w / 2 + s * r * Math.cos(a), h / 2 - s * r * Math.sin(a));
  });
  ctx.closePath();
  ctx.fill();
}
// Orthographic depth buffer from the same binary triangles that go into the ZIP.
const N = 172;
export function relief(data, scale) {
  let buf = new DataView(data.buffer, data.byteOffset, data.byteLength),
    z = new Float32Array(N * N);
  for (let off = 96; off < data.length; off += 50) {
    let get = (i) => buf.getFloat32(off + 4 * i, true);
    let a = N / 2 + get(0) * scale,
      b = N / 2 - get(1) * scale,
      c = get(2),
      d = N / 2 + get(3) * scale,
      e = N / 2 - get(4) * scale,
      f = get(5),
      g = N / 2 + get(6) * scale,
      h = N / 2 - get(7) * scale,
      k = get(8);
    let den = (e - h) * (a - g) + (g - d) * (b - h);
    if (den >= 0) continue;
    for (let y = Math.ceil(Math.min(b, e, h)); y <= Math.max(b, e, h); y++)
      for (let x = Math.ceil(Math.min(a, d, g)); x <= Math.max(a, d, g); x++) {
        let u = ((e - h) * (x - g) + (g - d) * (y - h)) / den,
          v = ((h - b) * (x - g) + (a - g) * (y - h)) / den;
        if (u >= 0 && v >= 0 && u + v <= 1)
          z[y * N + x] = Math.max(
            z[y * N + x],
            c * u + f * v + k * (1 - u - v),
          );
      }
  }
  return z;
}
export function paint(canvas, z, mm, scale, seed) {
  let rand = rng(seed),
    ctx = canvas.getContext("2d"),
    im = ctx.createImageData(N, N);
  let radius = Math.round(mm * scale),
    temp = new Float32Array(z.length);
  // Separable circular dilation of the sampled surface, with mottled growth.
  if (radius) {
    for (let i = 0; i < z.length; i++)
      if (z[i]) {
        for (let dy = -radius; dy <= radius; dy++) {
          let w = Math.floor(Math.sqrt(radius * radius - dy * dy));
          for (let dx = -w; dx <= w; dx++) {
            let j = i + dy * N + dx;
            temp[j] = Math.max(
              temp[j],
              z[i] + Math.sqrt(radius * radius - dy * dy - dx * dx) / scale,
            );
          }
        }
      }
    z = temp;
  }
  for (let i = 0; i < z.length; i++)
    if (z[i]) {
      let x = i % N,
        y = (i / N) | 0,
        dx = ((z[i + 2] - z[i - 2]) * scale) / 4,
        dy = ((z[i + 2 * N] - z[i - 2 * N]) * scale) / 4;
      let light =
        0.51 +
        (0.48 * (dx * 0.52 + dy * 0.45 + 0.75)) /
          Math.sqrt(1 + dx * dx + dy * dy);
      let moss =
        (mm / 8) *
        (0.6 + 0.18 * Math.sin(x * 0.22 + Math.sin(y * 0.2)) + 0.55 * rand());
      let brightness = light * (0.95 + rand() * 0.1);
      im.data.set(
        [
          (216 - moss * 131) * brightness,
          (230 - moss * 89) * brightness,
          (228 - moss * 147) * brightness,
          255,
        ],
        4 * i,
      );
    }
  ctx.putImageData(im, 0, 0);
}
export function seabed(el) {
  let c = document.createElement("canvas");
  c.width = c.height = 640;
  let ctx = c.getContext("2d"),
    r = rng(914),
    im = ctx.createImageData(640, 640);
  for (let i = 0; i < 640 ** 2; i++) {
    let x = ((i % 640) * Math.PI) / 320,
      y = (((i / 640) | 0) * Math.PI) / 320;
    let a = Math.sin(5 * x + Math.sin(y * 4) + 1.2 * Math.sin(3 * y + x)),
      b = Math.cos(6 * y + Math.sin(7 * x) + Math.sin(x + 3 * y));
    let n =
      (r() - 0.5) * 21 +
      6 * (a + b) +
      8 * Math.cos(2 * x + 3 * y) +
      22 * Math.pow(1 - Math.abs(a * b), 10);
    im.data.set([72 + n, 113 + n, 125 + n, 255], i * 4);
  }
  ctx.putImageData(im, 0, 0);
  for (let j = 0; j < 440; j++) {
    let x = r() * 640,
      y = r() * 640,
      w = 1 + 8 * r() ** 4;
    let grad = ctx.createRadialGradient(x - w * 0.33, y - w * 0.25, 0, x, y, w);
    grad.addColorStop(0, "#a2b5ac88");
    grad.addColorStop(1, "#193f4c88");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.ellipse(x, y, w, w * 0.64, r() * 6, 0, 7);
    ctx.fill();
  }
  el.style.backgroundImage = "url(" + c.toDataURL() + ")";
}
