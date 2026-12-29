// Τρισδιάστατη σκηνή (three.js από CDN) που παίζει τα καρέ του scenes.js.
// Αν το three.js δεν φορτώσει (π.χ. χωρίς δίκτυο), ο οδηγός δουλεύει κανονικά χωρίς σκηνή.
const Stage = (() => {
  // Τα 'three' και 'three/addons/' ορίζονται στο import map του index.html.
  const COLORS = { n: ['#ffffff', '#1c1c1a'], acc: ['#2f5fd0', '#ffffff'], ok: ['#1b7f45', '#ffffff'], bad: ['#c0392b', '#ffffff'], hi: ['#ffd83d', '#1c1c1a'], dim: ['#8b8b84', '#ffffff'] };
  const EDGE = { '': '#8b8b84', ok: '#2fae63', bad: '#e05545', hi: '#e8b800' };
  const HOLD = 1700;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const box = document.getElementById('stage'), view = document.getElementById('stageView');
  const capEl = document.getElementById('stageCap'), posEl = document.getElementById('stagePos'), playBtn = document.getElementById('stagePlayBtn');

  let T, renderer, scene, camera, world, controls, timer, ray;
  let frames = [], at = 0, playing = false, since = 0, clock = 0, hover = null;
  const pointer = { x: 0, y: 0, over: false };
  const nodes = new Map(), edges = new Map();
  const look = { x: 0, y: 0, d: 12 }, goal = { x: 0, y: 0, d: 12 };

  function texture(text, c) {
    const [bg, fg] = COLORS[c] || COLORS.n, font = '600 48px system-ui, "Segoe UI", sans-serif';
    const cv = document.createElement('canvas'), g = cv.getContext('2d');
    g.font = font;
    cv.width = Math.max(96, Math.ceil(g.measureText(text).width) + 48);
    cv.height = 96;
    g.fillStyle = bg; g.fillRect(0, 0, cv.width, cv.height);
    g.strokeStyle = '#00000040'; g.lineWidth = 6; g.strokeRect(3, 3, cv.width - 6, cv.height - 6);
    g.font = font; g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(text, cv.width / 2, cv.height / 2 + 3);
    const map = new T.CanvasTexture(cv);
    map.colorSpace = T.SRGBColorSpace;
    map.anisotropy = 4;
    return { map, w: cv.width / 150, h: cv.height / 150, side: bg };
  }
  function dress(o, n) {
    const t = texture(n.text, n.c);
    if (o.mesh.material) o.mesh.material.forEach(m => { m.map?.dispose(); m.dispose(); });
    o.mesh.geometry?.dispose();
    const side = new T.MeshLambertMaterial({ color: t.side, transparent: true });
    const front = new T.MeshBasicMaterial({ map: t.map, transparent: true });
    o.mesh.geometry = new T.BoxGeometry(t.w, t.h, 0.3);
    o.mesh.material = [side, side, side, side, front, side];
    o.key = n.c + '|' + n.text;
    o.w = t.w;
  }
  function remove(o) {
    world.remove(o.mesh);
    o.mesh.geometry.dispose();
    o.mesh.material.forEach(m => { m.map?.dispose(); m.dispose(); });
  }

  function apply() {
    const f = frames[at];
    if (!f) return;
    capEl.textContent = f.cap;
    posEl.textContent = frames.length > 1 ? `${at + 1} / ${frames.length}` : '';
    playBtn.textContent = playing ? '⏸ Παύση' : '▶ Παίξε';
    playBtn.disabled = frames.length < 2;
    if (!T) return;
    const seen = new Set();
    for (const n of f.nodes) {
      seen.add(n.id);
      let o = nodes.get(n.id);
      if (!o) {
        o = { mesh: new T.Mesh(), fade: 0 };
        o.mesh.material = null;
        dress(o, n);
        o.mesh.position.set(n.x, n.y, n.z - 4);
        o.mesh.scale.setScalar(0.01);
        world.add(o.mesh);
        nodes.set(n.id, o);
      } else if (o.key !== n.c + '|' + n.text) {
        dress(o, n);
        o.mesh.scale.setScalar(1.25);
      }
      o.to = n;
      o.gone = false;
    }
    for (const [id, o] of nodes) if (!seen.has(id)) o.gone = true;

    const keep = new Set();
    for (const [a, b, c = ''] of f.edges) {
      const key = a + '>' + b;
      keep.add(key);
      let e = edges.get(key);
      if (!e) {
        const paintMat = new T.MeshBasicMaterial();
        e = { a, b, mat: paintMat, mesh: new T.Mesh(rod, paintMat), head: new T.Mesh(cone, paintMat), dot: new T.Mesh(ball, paintMat) };
        world.add(e.mesh, e.head, e.dot);
        edges.set(key, e);
      }
      e.mat.color.set(EDGE[c] || EDGE['']);
      e.flow = !!c; // μόνο οι χρωματιστές ακμές έχουν φορά
    }
    for (const [key, e] of edges) if (!keep.has(key)) {
      world.remove(e.mesh, e.head, e.dot); e.mat.dispose(); edges.delete(key);
    }
    fit(f);
  }
  // Η κάμερα απομακρύνεται όσο χρειάζεται για να χωράει όλο το καρέ.
  function fit(f) {
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const n of f.nodes) {
      const w = (nodes.get(n.id)?.w || 1) / 2;
      x0 = Math.min(x0, n.x - w); x1 = Math.max(x1, n.x + w);
      y0 = Math.min(y0, n.y - 0.4); y1 = Math.max(y1, n.y + 0.4);
    }
    const tan = Math.tan(camera.fov * Math.PI / 360);
    goal.x = (x0 + x1) / 2;
    goal.y = (y0 + y1) / 2;
    goal.d = Math.max((y1 - y0 + 1) / 2 / tan, (x1 - x0 + 1) / 2 / (tan * camera.aspect), 6) + 1;
  }

  function resize() {
    const w = view.clientWidth, h = view.clientHeight;
    if (!w || !h) return false;
    const size = renderer.getSize(new T.Vector2());
    if (size.x !== w || size.y !== h) {
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      if (frames[at]) fit(frames[at]);
    }
    return true;
  }

  function place(e) {
    const na = nodes.get(e.a), nb = nodes.get(e.b);
    if (!na || !nb) return;
    const a = na.mesh.position, b = nb.mesh.position;
    dir.subVectors(b, a);
    const len = dir.length() || 0.001;
    e.mesh.position.addVectors(a, b).multiplyScalar(0.5);
    e.mesh.position.z -= 0.25;
    e.mesh.scale.set(1, len, 1);
    e.mesh.quaternion.setFromUnitVectors(up, dir.normalize());
    e.head.visible = e.dot.visible = e.flow;
    if (!e.flow) return;
    // Η μύτη του βέλους σταματά στην άκρη του κουτιού-στόχου.
    const edge = Math.min((nb.w / 2) / (Math.abs(dir.x) || 1e-6), 0.32 / (Math.abs(dir.y) || 1e-6));
    e.head.position.copy(b).addScaledVector(dir, -(edge + 0.14));
    e.head.quaternion.copy(e.mesh.quaternion);
    e.dot.visible = !still;
    e.dot.position.copy(a).addScaledVector(dir, len * ((clock * 0.6) % 1));
  }

  // Το κουτί κάτω από τον δείκτη μεγαλώνει, για να διαβάζεται καλύτερα.
  function pick() {
    hover = null;
    if (!pointer.over) return;
    ray.setFromCamera(pointer, camera);
    const hit = ray.intersectObjects([...nodes.values()].map(o => o.mesh), false)[0];
    if (hit) hover = hit.object;
  }

  function tick(stamp) {
    timer.update(stamp);
    const dt = Math.min(timer.getDelta(), 0.1);
    if (!view.clientWidth || !resize()) return; // η καρτέλα είναι κρυμμένη
    clock += dt;
    if (playing) {
      since += dt * 1000;
      if (since >= HOLD) {
        since = 0;
        if (at < frames.length - 1) at++; else playing = false;
        apply();
      }
    }
    const k = still ? 1 : 1 - Math.exp(-dt / 0.11);
    pick();
    for (const [id, o] of nodes) {
      const m = o.mesh, to = o.to;
      o.fade += ((o.gone ? 0 : 1) - o.fade) * k;
      m.material.forEach(x => { x.opacity = o.fade; });
      const size = o.gone ? 0.3 : m === hover ? 1.18 : 1;
      m.scale.lerp(dir.set(size, size, size), k);
      // Όσο ένα κουτί ταξιδεύει, σηκώνεται προς τον θεατή· τα τονισμένα αιωρούνται ελαφρά.
      const lift = still ? 0 : Math.min(Math.hypot(to.x - m.position.x, to.y - m.position.y), 2) * 0.5;
      const bob = !still && to.c === 'hi' ? Math.sin(clock * 4) * 0.12 : 0;
      m.position.lerp(dir.set(to.x, to.y, to.z + lift + bob), k);
      if (o.gone && o.fade < 0.02) { remove(o); nodes.delete(id); }
    }
    for (const e of edges.values()) place(e);

    // Η κάμερα ακολουθεί το καρέ κρατώντας τη γωνία που διάλεξε ο χρήστης.
    dir.subVectors(camera.position, controls.target).normalize();
    for (const key of ['x', 'y', 'd']) look[key] += (goal[key] - look[key]) * k;
    controls.target.set(look.x, look.y, 0);
    camera.position.copy(controls.target).addScaledVector(dir, look.d);
    controls.update(dt);
    renderer.render(scene, camera);
  }

  function interact(OrbitControls) {
    controls = new OrbitControls(camera, renderer.domElement);
    controls.enableZoom = false; // η ροδέλα συνεχίζει να κυλάει τη σελίδα
    controls.enablePan = false;
    controls.enableDamping = true;
    controls.minAzimuthAngle = -0.9; controls.maxAzimuthAngle = 0.9;
    controls.minPolarAngle = Math.PI / 2 - 0.6; controls.maxPolarAngle = Math.PI / 2 + 0.6;
    renderer.domElement.style.touchAction = 'pan-y';
    view.addEventListener('pointermove', e => {
      const r = view.getBoundingClientRect();
      pointer.x = (e.clientX - r.left) / r.width * 2 - 1;
      pointer.y = 1 - (e.clientY - r.top) / r.height * 2;
      pointer.over = true;
    });
    view.addEventListener('pointerleave', () => { pointer.over = false; });
    view.addEventListener('dblclick', () => camera.position.copy(controls.target).add(new T.Vector3(0, 0, look.d)));
  }

  let rod, cone, ball, dir, up;
  const ready = Promise.all([import('three'), import('three/addons/controls/OrbitControls.js')]).then(([mod, orbit]) => {
    renderer = new mod.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    T = mod;
    scene = new T.Scene();
    camera = new T.PerspectiveCamera(40, 2, 0.1, 200);
    camera.position.set(0, 0, look.d);
    world = new T.Group();
    scene.add(world, new T.AmbientLight(0xffffff, 1.6));
    const sun = new T.DirectionalLight(0xffffff, 1.4);
    sun.position.set(3, 5, 6);
    scene.add(sun);
    rod = new T.CylinderGeometry(0.035, 0.035, 1, 8);
    cone = new T.ConeGeometry(0.13, 0.28, 12);
    ball = new T.SphereGeometry(0.09, 12, 8);
    dir = new T.Vector3();
    up = new T.Vector3(0, 1, 0);
    ray = new T.Raycaster();
    timer = new T.Timer();
    timer.connect(document);
    view.appendChild(renderer.domElement);
    interact(orbit.OrbitControls);
    apply();
    renderer.setAnimationLoop(tick);
  }).catch(() => {
    T = undefined;
    playing = false;
    view.textContent = 'Τα animations δεν φόρτωσαν (χρειάζονται σύνδεση στο διαδίκτυο και WebGL). Τα βήματα παρακάτω δουλεύουν κανονικά.';
    view.classList.add('off');
  });

  const go = i => { at = Math.max(0, Math.min(frames.length - 1, i)); since = 0; apply(); };
  return {
    ready,
    load(list) {
      frames = list || [];
      box.hidden = !frames.length;
      playing = !still && frames.length > 1;
      go(0);
    },
    prev() { playing = false; go(at - 1); },
    next() { playing = false; go(at + 1); },
    play() {
      playing = !playing;
      go(playing && at === frames.length - 1 ? 0 : at);
    }
  };
})();
