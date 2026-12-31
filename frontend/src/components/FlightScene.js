import {
  AmbientLight, BoxGeometry, BufferGeometry, CircleGeometry, Color, CylinderGeometry, DirectionalLight,
  EdgesGeometry, Fog, InstancedMesh, Line, LineBasicMaterial, LineSegments, Matrix4, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, Shape,
  ShapeGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector3, WebGLRenderer,
} from "three";

const moundDistance = 18.44;
const halfPlate = 17 * 0.0254 / 2;
const plateDepth = halfPlate * 2;
const plate = [[0, 0], [-halfPlate, halfPlate], [-halfPlate, plateDepth],
  [halfPlate, plateDepth], [halfPlate, halfPlate]];
// A catcher looking upfield faces +Z in Three.js, so screen-right is world -X.
const vector = ([x, depth, height]) => new Vector3(-x, height, depth);

function surface(scene, points, color, height) {
  const contour = new Shape(points.map(([x, depth]) => ({ x: -x, y: -depth })));
  const geometry = new ShapeGeometry(contour);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, polygonOffset: true }));
  mesh.position.y = height;
  scene.add(mesh);
}

function line(scene, positions, color) {
  scene.add(new Line(new BufferGeometry().setFromPoints(positions.map(vector)), new LineBasicMaterial({ color })));
}

function disc(scene, depth, width, length, height, color) {
  const geometry = new CircleGeometry(1, 64);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color }));
  mesh.scale.set(width, 1, length);
  mesh.position.set(0, height, depth);
  scene.add(mesh);
}

function drawDiamond(scene) {
  const corner = 27.43 / Math.SQRT2;
  const home = [0, 0];
  const first = [corner, corner];
  const second = [0, corner * 2];
  const third = [-corner, corner];
  const fairGround = [[-68, -8], [68, -8], [68, 75], [-68, 75]];
  surface(scene, fairGround, 0x5e8b63, -0.048);
  for (let depth = -4; depth < 56; depth += 6) {
    surface(scene, [[-55, depth], [55, depth], [55, depth + 3], [-55, depth + 3]], 0x6b9a6f, -0.044);
  }
  surface(scene, [home, first, second, third], 0xb58e70, -0.031);
  surface(scene, [[0, 3.7], [corner - 3.3, corner], [0, corner * 2 - 4.8], [-corner + 3.3, corner]],
    0x648f66, -0.025);
  disc(scene, moundDistance, 2.7, 2.7, -0.016, 0xa98160);
  disc(scene, 0, 3.55, 2.82, -0.014, 0xb58e70);
  const mound = new Mesh(new CylinderGeometry(1.42, 2.5, 0.24, 56), new MeshStandardMaterial({ color: 0xae8768 }));
  mound.position.set(0, 0.105, moundDistance);
  scene.add(mound);
  surface(scene, [[-0.305, 18.29], [0.305, 18.29], [0.305, 18.44], [-0.305, 18.44]], 0xe7e5d8, 0.233);
  for (const side of [-1, 1]) {
    surface(scene, [[-0.03, 0], [0.03, 0], [side * 46 + 0.03, 46], [side * 46 - 0.03, 46]], 0xffffff, 0.013);
    const box = [[side * 0.39, -0.58], [side * 1.54, -0.58], [side * 1.54, 1.25],
      [side * 0.39, 1.25], [side * 0.39, -0.58]];
    line(scene, box.map(([x, depth]) => [x, depth, 0.014]), 0xffffff);
  }
  for (const [x, depth] of [first, second, third]) {
    const base = new Mesh(new BoxGeometry(0.46, 0.10, 0.46), new MeshStandardMaterial({ color: 0xffffff }));
    base.position.set(-x, 0.035, depth);
    base.rotation.y = Math.PI / 4;
    scene.add(base);
  }
  surface(scene, plate, 0xfdfdf9, 0.028);
  line(scene, [...plate, plate[0]].map(([x, depth]) => [x, depth, 0.03]), 0x8a9bb5);
  line(scene, [[0, 0.48, 0.014], [0, 17.85, 0.014]], 0xffffff);
  for (const depth of [5, 10, 15]) {
    line(scene, [[-0.26, depth, .02], [0.26, depth, .02]], 0xffffff);
  }
  // The wall and stands give side views a horizon without obscuring the pitch.
  const seats = [];
  for (const [x, depth, width] of [[-40, 46, 28], [0, 55, 52], [40, 46, 28]]) {
    const wall = new Mesh(new BoxGeometry(width, 1.5, .5), new MeshBasicMaterial({ color: 0x2c4463, fog: false }));
    wall.position.set(x, .75, depth - 1.2);
    const cap = new Mesh(new BoxGeometry(width, .22, .56), new MeshBasicMaterial({ color: 0x4d6e96, fog: false }));
    cap.position.set(x, 1.6, depth - 1.2);
    scene.add(wall, cap);
    for (let row = 0; row < 5; row++) {
      const stand = new Mesh(new BoxGeometry(width, 1.5 + row * .8, 1.5), new MeshBasicMaterial({ color: 0x3a567a, fog: false }));
      stand.position.set(x, .75 + row * .4, depth + row * 1.4);
      scene.add(stand);
      for (let seat = -width / 2 + .7; seat < width / 2 - .3; seat += 1.15) seats.push([x + seat, 1.85 + row * .8, depth + row * 1.4]);
    }
  }
  const shirts = [0xe6ebf1, 0xa8524a, 0xc4a66a, 0x8fa6bf, 0x3f6591, 0x5d8a6d];
  const hair = [0x2c211d, 0x2a4a73, 0x5b3d2c, 0xe6ebf1];
  const bodies = new InstancedMesh(new SphereGeometry(.42, 8, 6), new MeshBasicMaterial({ fog: false }), seats.length);
  const heads = new InstancedMesh(new SphereGeometry(.24, 8, 6), new MeshBasicMaterial({ fog: false }), seats.length);
  const place = new Matrix4();
  const tint = new Color();
  seats.forEach(([x, height, depth], i) => {
    bodies.setMatrixAt(i, place.makeTranslation(x, height, depth));
    bodies.setColorAt(i, tint.set(shirts[(i * 7 + (i >> 2)) % shirts.length]));
    heads.setMatrixAt(i, place.makeTranslation(x, height + .52, depth));
    heads.setColorAt(i, tint.set(hair[(i * 5 + (i >> 3)) % hair.length]));
  });
  scene.add(bodies, heads);
}

function strikeZone(scene, track) {
  if (!track) return;
  const [low, high] = track.zone;
  const front = track.plane;
  const shape = new BoxGeometry(halfPlate * 2, high - low, plateDepth);
  const center = new Vector3(0, (high + low) / 2, front - plateDepth / 2);
  const volume = new Mesh(shape, new MeshBasicMaterial({ color: 0xffffff, transparent: true,
    opacity: 0.3, depthWrite: false }));
  const edges = new LineSegments(new EdgesGeometry(shape), new LineBasicMaterial({ color: 0x1e3f68 }));
  volume.position.copy(center);
  edges.position.copy(center);
  scene.add(volume, edges);
  for (const fraction of [1 / 3, 2 / 3]) {
    const x = -halfPlate + 2 * halfPlate * fraction;
    const height = low + (high - low) * fraction;
    line(scene, [[x, front, low], [x, front, high]], 0x1e3f68);
    line(scene, [[-halfPlate, front, height], [halfPlate, front, height]], 0x1e3f68);
  }
}

function makeBaseball(scene) {
  const radius = 0.118;
  const ball = new Mesh(new SphereGeometry(radius, 18, 14),
    new MeshStandardMaterial({ color: 0xffffff, roughness: 0.92 }));
  const nodes = [];
  for (let i = 0; i < 48; i++) {
    const angle = i * Math.PI / 24;
    const elevation = 0.57 * Math.sin(2 * angle);
    nodes.push(new Vector3(Math.cos(angle) * Math.cos(elevation), Math.sin(elevation),
      Math.sin(angle) * Math.cos(elevation)).multiplyScalar(radius * 1.004));
  }
  ball.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(nodes, true), 48, 0.011, 5, true),
    new MeshBasicMaterial({ color: 0xb3443c })));
  scene.add(ball);
  return ball;
}

export function createFlightScene(canvas, context, tracks) {
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(0xcfd9e4);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 145);
  scene.fog = new Fog(0xcfd9e4, 42, 105);
  scene.add(new AmbientLight(0xe3eaf3, 1.5));
  const sun = new DirectionalLight(0xf3efe6, 2.5);
  sun.position.set(-7, 14, 3);
  scene.add(sun);
  drawDiamond(scene);
  strikeZone(scene, tracks.find(({ zone: [low, high], plane }) =>
    Number.isFinite(low) && Number.isFinite(high) && Number.isFinite(plane) && high > low));

  for (const track of tracks.filter((item) => item.faint)) {
    const geometry = new BufferGeometry().setFromPoints(track.points.map(({ x_m, y_m, z_m }) => vector([x_m, y_m, z_m])));
    scene.add(new Line(geometry, new LineBasicMaterial({ color: track.color, transparent: true, opacity: 0.38, fog: false })));
  }
  const solid = tracks.filter((item) => !item.faint);
  const gate = new Mesh(new BoxGeometry(2.4, 2.4, 0.02), new MeshBasicMaterial({ color: 0x8aa4c2, transparent: true, opacity: 0.24, depthWrite: false, fog: false }));
  const gateEdge = new LineSegments(new EdgesGeometry(gate.geometry), new LineBasicMaterial({ color: 0xb43a32, fog: false }));
  gate.visible = gateEdge.visible = false;
  scene.add(gate, gateEdge);
  const balls = solid.map((track) => {
    const points = track.points.map(({ x_m, y_m, z_m }) => vector([x_m, y_m, z_m]));
    const path = new CatmullRomCurve3(points);
    scene.add(new Mesh(new TubeGeometry(path, 40, 0.043, 6),
      new MeshBasicMaterial({ color: track.color, fog: false })));
    const endpoint = new Mesh(new SphereGeometry(0.071, 10, 7), new MeshBasicMaterial({ color: track.color }));
    endpoint.position.copy(points.at(-1));
    scene.add(endpoint);
    return makeBaseball(scene);
  });

  const target = new Vector3(0, 0.9, 8);
  const cameraOffset = new Vector3();
  let oldWidth, oldHeight;
  return {
    draw(settings, time, { positionAt, marker }) {
      const width = canvas.clientWidth;
      const height = canvas.clientHeight;
      if (!width || !height) return;
      if (width !== oldWidth || height !== oldHeight) {
        renderer.setSize(width, height, false);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        oldWidth = width;
        oldHeight = height;
      }
      gate.visible = gateEdge.visible = marker != null;
      if (marker != null) for (const part of [gate, gateEdge]) part.position.set(0, 1.25, marker);
      if (settings.eye) {
        camera.position.fromArray(settings.eye);
        camera.fov = 48;
        camera.zoom = settings.zoom * Math.min(1, camera.aspect);
        camera.updateProjectionMatrix();
        camera.lookAt(...settings.target);
      } else {
      if (camera.fov !== 40 || camera.zoom !== 1) { camera.fov = 40; camera.zoom = 1; camera.updateProjectionMatrix(); }
      const radius = 26 * Math.max(1, 1.08 / camera.aspect) / settings.zoom;
      cameraOffset.setFromSphericalCoords(radius, settings.phi, settings.theta);
      camera.position.copy(target).add(cameraOffset);
      camera.lookAt(target);
      }
      balls.forEach((ball, i) => {
        const [x, depth, height] = positionAt(solid[i], time);
        ball.position.set(-x, height, depth);
        ball.rotation.set(time * 12, time * 18, time * 8 + i);
      });
      renderer.render(scene, camera);
    },
    dispose() {
      scene.traverse((child) => {
        child.geometry?.dispose();
        child.material?.dispose();
      });
      renderer.dispose();
    },
  };
}
