import * as T from "./lib/view.js";

const directions = {
  iso: [-0.75, -1, 1],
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
