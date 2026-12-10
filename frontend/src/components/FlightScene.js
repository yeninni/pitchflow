import {
  AmbientLight, BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, DirectionalLight,
  EdgesGeometry, Fog, Line, LineBasicMaterial, LineDashedMaterial, LineSegments, Mesh,
  MeshBasicMaterial, MeshStandardMaterial, PerspectiveCamera, Scene, Shape,
  ShapeGeometry, SphereGeometry, TubeGeometry, CatmullRomCurve3, Vector3, WebGLRenderer,
} from "three";

const moundDistance = 18.44;
const halfPlate = 17 * 0.0254 / 2;
const plateDepth = halfPlate * 2;
const plate = [[0, 0], [-halfPlate, halfPlate], [-halfPlate, plateDepth],
  [halfPlate, plateDepth], [halfPlate, halfPlate]];
const vector = ([x, depth, height]) => new Vector3(x, height, depth);

function surface(scene, points, color, height) {
  const contour = new Shape(points.map(([x, depth]) => ({ x, y: -depth })));
  const geometry = new ShapeGeometry(contour);
  geometry.rotateX(-Math.PI / 2);
  const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, polygonOffset: true }));
  mesh.position.y = height;
  scene.add(mesh);
}

function line(scene, positions, color, index = 0) {
  const material = index ? new LineDashedMaterial({ color, dashSize: 0.06 + index * 0.12, gapSize: 0.07 })
    : new LineBasicMaterial({ color });
  const mesh = new Line(new BufferGeometry().setFromPoints(positions.map(vector)), material);
  if (index) mesh.computeLineDistances();
  scene.add(mesh);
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
  surface(scene, fairGround, 0x134039, -0.048);
  for (let depth = -4; depth < 56; depth += 6) {
    surface(scene, [[-55, depth], [55, depth], [55, depth + 3], [-55, depth + 3]], 0x194a40, -0.044);
  }
  surface(scene, [home, first, second, third], 0x88604c, -0.031);
  surface(scene, [[0, 3.7], [corner - 3.3, corner], [0, corner * 2 - 4.8], [-corner + 3.3, corner]],
    0x1c5545, -0.025);
  disc(scene, moundDistance, 2.7, 2.7, -0.016, 0xa37455);
  disc(scene, 0, 3.55, 2.82, -0.014, 0x9c7056);
  const mound = new Mesh(new CylinderGeometry(1.42, 2.5, 0.24, 56), new MeshStandardMaterial({ color: 0xac7f5e }));
  mound.position.set(0, 0.105, moundDistance);
  scene.add(mound);
  surface(scene, [[-0.305, 18.29], [0.305, 18.29], [0.305, 18.44], [-0.305, 18.44]], 0xf3f4e5, 0.233);
  for (const side of [-1, 1]) {
    surface(scene, [[-0.03, 0], [0.03, 0], [side * 46 + 0.03, 46], [side * 46 - 0.03, 46]], 0xd0ded4, 0.013);
    const box = [[side * 0.39, -0.58], [side * 1.54, -0.58], [side * 1.54, 1.25],
      [side * 0.39, 1.25], [side * 0.39, -0.58]];
    line(scene, box.map(([x, depth]) => [x, depth, 0.014]), 0xd0ded4);
  }
  for (const [x, depth] of [first, second, third]) {
    const base = new Mesh(new BoxGeometry(0.46, 0.10, 0.46), new MeshStandardMaterial({ color: 0xe9f1ec }));
    base.position.set(x, 0.035, depth);
    base.rotation.y = Math.PI / 4;
    scene.add(base);
  }
  surface(scene, plate, 0xf4f7f4, 0.028);
}

function strikeZone(scene, track, field) {
  const [low, high] = track.zone;
  if (!Number.isFinite(low) || !Number.isFinite(high) || high <= low) return;
  const front = track.plane;
  if (!field) {
    line(scene, [[-halfPlate, front, low], [halfPlate, front, low], [halfPlate, front, high],
      [-halfPlate, front, high], [-halfPlate, front, low]], 0x54d9bb);
    return;
  }
  const shape = new BoxGeometry(halfPlate * 2, high - low, plateDepth);
  const center = new Vector3(0, (high + low) / 2, front - plateDepth / 2);
  const volume = new Mesh(shape, new MeshBasicMaterial({ color: 0x71ffe2, transparent: true,
    opacity: 0.16, depthWrite: false }));
  const edges = new LineSegments(new EdgesGeometry(shape), new LineBasicMaterial({ color: 0xcaffee }));
  volume.position.copy(center);
  edges.position.copy(center);
  scene.add(volume, edges);
  for (const fraction of [1 / 3, 2 / 3]) {
    const x = -halfPlate + 2 * halfPlate * fraction;
    const height = low + (high - low) * fraction;
    line(scene, [[x, front, low], [x, front, high]], 0x8bd3b9);
    line(scene, [[-halfPlate, front, height], [halfPlate, front, height]], 0x8bd3b9);
  }
}

function makeBaseball(scene, track, field) {
  const radius = field ? 0.155 : 0.105;
  const ball = new Mesh(new SphereGeometry(radius, 18, 14), field
    ? new MeshStandardMaterial({ color: 0xf7f5e8, roughness: 0.92 })
    : new MeshBasicMaterial({ color: track.color }));
  if (field) {
    const nodes = [];
    for (let i = 0; i < 48; i++) {
      const angle = i * Math.PI / 24;
      const elevation = 0.57 * Math.sin(2 * angle);
      nodes.push(new Vector3(Math.cos(angle) * Math.cos(elevation), Math.sin(elevation),
        Math.sin(angle) * Math.cos(elevation)).multiplyScalar(radius * 1.004));
    }
    ball.add(new Mesh(new TubeGeometry(new CatmullRomCurve3(nodes, true), 48, 0.013, 5, true),
      new MeshBasicMaterial({ color: 0xc04e50 })));
  }
  scene.add(ball);
  return ball;
}

export function createFlightScene(canvas, context, tracks, positionAt, field) {
  const renderer = new WebGLRenderer({ canvas, context });
  renderer.setClearColor(field ? 0x101e2a : 0x0b1523);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new Scene();
  const camera = new PerspectiveCamera(40, 1, 0.1, 145);
  if (field) {
    scene.fog = new Fog(0x101e2a, 42, 105);
    scene.add(new AmbientLight(0xd9eeff, 2));
    const sun = new DirectionalLight(0xffefd1, 2.5);
    sun.position.set(-7, 14, 3);
    scene.add(sun);
    drawDiamond(scene);
  } else {
    for (const x of [-2, -1, 0, 1, 2]) {
      line(scene, [[x, 0, 0], [x, moundDistance, 0]], x === 0 ? 0x496780 : 0x26394d);
    }
    for (const depth of [0, 3, 6, 9, 12, 15, moundDistance]) line(scene, [[-2, depth, 0], [2, depth, 0]], 0x26394d);
    line(scene, [...plate, plate[0]].map(([x, depth]) => [x, depth, 0]), 0xeaf1f8);
    line(scene, [[-0.305, moundDistance, 0], [0.305, moundDistance, 0]], 0xa1b4cb);
  }
  strikeZone(scene, tracks[0], field);
  const balls = tracks.map((track, index) => {
    const points = track.points.map(({ x_m, y_m, z_m }) => [x_m, y_m, z_m]);
    if (field) {
      const path = new CatmullRomCurve3(points.map(vector));
      scene.add(new Mesh(new TubeGeometry(path, 40, 0.033, 6),
        new MeshBasicMaterial({ color: track.color, fog: false })));
      const endpoint = new Mesh(new SphereGeometry(0.066, 10, 7), new MeshBasicMaterial({ color: track.color }));
      endpoint.position.copy(vector(points.at(-1)));
      scene.add(endpoint);
    } else {
      line(scene, points, track.color, index);
    }
    return makeBaseball(scene, track, field);
  });

  const target = new Vector3(0, 0.9, field ? 8 : 8.8);
  const cameraOffset = new Vector3();
  let oldWidth, oldHeight;
  return {
    draw(settings, time) {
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
      const radius = (field ? 26 : 28) * Math.max(1, 1.08 / camera.aspect) / settings.zoom;
      cameraOffset.setFromSphericalCoords(radius, settings.phi, settings.theta);
      camera.position.copy(target).add(cameraOffset);
      camera.lookAt(target);
      balls.forEach((ball, i) => {
        const [x, depth, height] = positionAt(tracks[i], time);
        ball.position.set(x, height, depth);
        if (field) ball.rotation.set(time * 12, time * 18, time * 8 + i);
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
