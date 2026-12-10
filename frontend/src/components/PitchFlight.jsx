import { useCallback, useEffect, useRef, useState } from "react";
import { Select, pitchColor } from "./shared.jsx";

const views = {
  "자유 시점": [2.17, 1.1],
  "포수 시점": [Math.PI, 1.43],
  "투수 시점": [0, 1.43],
  "측면 시점": [Math.PI / 2, Math.PI / 2],
};
const initialCamera = { theta: views["자유 시점"][0], phi: views["자유 시점"][1], zoom: 1 };
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const point = ({ x_m, y_m, z_m }) => [x_m, y_m, z_m];
const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);
const halfPlate = 17 * 0.0254 / 2;
const plate = [[0, 0, 0], [-halfPlate, halfPlate, 0], [-halfPlate, 2 * halfPlate, 0],
  [halfPlate, 2 * halfPlate, 0], [halfPlate, halfPlate, 0], [0, 0, 0]];

export function toFlightTrack({ pitch, trajectory }) {
  return {
    id: pitch.pitch_id, name: pitch.pitcher_name, color: pitchColor(pitch.pitch_type),
    points: trajectory.points, duration: trajectory.duration_s, plane: trajectory.plane_y_m,
    velocity: trajectory.velocity_mps, acceleration: trajectory.acceleration_mps2,
    zone: [pitch.zone_bottom_cm, pitch.zone_top_cm].map((value) => value == null ? null : value / 100),
  };
}

export async function readFlightFile(file) {
  if (file.size > 512 * 1024) throw new Error("512 KB 이하의 궤적 JSON을 선택하세요.");
  const parsed = JSON.parse(await file.text());
  const entries = Array.isArray(parsed) ? parsed : [parsed];
  const invalid = () => new Error("재구성 가능한 PITCHFLOW 궤적 API 응답 1~5건을 선택하세요.");
  if (!entries.length || entries.length > 5) throw invalid();
  for (const entry of entries) {
    const { pitch, trajectory: arc } = entry ?? {};
    const total = arc?.duration_s;
    if (!Number.isSafeInteger(pitch?.pitch_id) || arc?.status !== "ready" ||
        !Number.isFinite(total) || total <= 0 || total > 5 || !Number.isFinite(arc.plane_y_m) ||
        ![arc.velocity_mps, arc.acceleration_mps2].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) ||
        !Array.isArray(arc.points) || arc.points.length < 2 || arc.points.length > 1500 ||
        arc.points.some((p, i) => !p || !point(p).every((v) => Number.isFinite(v) && Math.abs(v) < 100) ||
          !Number.isFinite(p.time_s) || (i > 0 && p.time_s <= arc.points[i - 1].time_s)) ||
        Math.abs(arc.points[0].time_s) > 0.00001 || Math.abs(arc.points.at(-1).time_s - total) > 0.00001) throw invalid();
  }
  if (new Set(entries.map(({ pitch }) => pitch.pitch_id)).size !== entries.length) throw invalid();
  return entries.map(toFlightTrack);
}

function currentPoint(track, time) {
  const samples = track.points;
  const next = samples.findIndex((p) => p.time_s >= time);
  if (next < 0) return point(samples.at(-1));
  if (!next) return point(samples[0]);
  const start = samples[next - 1];
  const dt = time - start.time_s;
  return point(start).map((position, i) => position + dt * (track.velocity[i] + track.acceleration[i] * start.time_s)
    + 0.5 * track.acceleration[i] * dt * dt);
}

function drawSide(canvas, tracks, time) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const samples = tracks.flatMap((track) => track.points);
  const zMin = Math.min(0, ...samples.map((p) => Math.floor(p.z_m)));
  const zMax = Math.max(3, ...samples.map((p) => Math.ceil(p.z_m)));
  const yMin = Math.min(0, ...samples.map((p) => Math.floor(p.y_m)));
  const yMax = Math.max(19, ...samples.map((p) => Math.ceil(p.y_m)));
  const horizontal = (y) => 34 + (yMax - y) * (width - 48) / (yMax - yMin);
  const vertical = (z) => height - 34 - (z - zMin) * (height - 60) / (zMax - zMin);
  const trace = (positions, color, lineWidth = 1, stride = []) => {
    ctx.beginPath();
    for (const [, y, z] of positions) ctx.lineTo(horizontal(y), vertical(z));
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(stride);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  ctx.font = "12px system-ui";
  ctx.fillStyle = "#a1b4cb";
  ctx.fillText("높이 (m)", 12, 18);
  ctx.fillText("깊이 (m)", width - 61, height - 7);
  const step = Math.max(1, Math.ceil((zMax - zMin) / 6));
  for (let heightM = zMin; heightM <= zMax; heightM += step) {
    trace([[0, yMin, heightM], [0, yMax, heightM]], "#23364b");
    ctx.fillText(String(heightM), 10, vertical(heightM) + 4);
  }
  for (let depth = 0; depth <= yMax && depth >= yMin; depth += 5) {
    trace([[0, depth, zMin], [0, depth, zMax]], "#23364b");
    ctx.fillText(String(depth), horizontal(depth) - 4, height - 17);
  }
  for (const [index, track] of tracks.entries()) {
    trace(track.points.map(point), track.color, 2, index ? [2 + 2 * index, 3] : []);
    const [, y, z] = currentPoint(track, time);
    ctx.beginPath();
    ctx.arc(horizontal(y), vertical(z), 5, 0, 2 * Math.PI);
    ctx.fillStyle = track.color;
    ctx.fill();
    ctx.strokeStyle = "#f0f6fb";
    ctx.stroke();
    ctx.fillStyle = "#a1b4cb";
  }
}

function webglScene(three, canvas, context, tracks) {
  const renderer = new three.WebGLRenderer({ canvas, context });
  renderer.setClearColor(0x0b1523);
  renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 2));
  const scene = new three.Scene();
  const camera = new three.PerspectiveCamera(40, 1, 0.1, 100);
  const vector = ([x, y, z]) => new three.Vector3(x, z, y);
  const path = (positions, color, index = 0) => {
    const material = index ? new three.LineDashedMaterial({ color, dashSize: 0.06 + index * 0.12, gapSize: 0.07 })
      : new three.LineBasicMaterial({ color });
    const line = new three.Line(new three.BufferGeometry().setFromPoints(positions.map(vector)), material);
    if (index) line.computeLineDistances();
    scene.add(line);
  };
  for (const x of [-2, -1, 0, 1, 2]) path([[x, 0, 0], [x, 18.44, 0]], x === 0 ? 0x496780 : 0x26394d);
  for (const y of [0, 3, 6, 9, 12, 15, 18.44]) path([[-2, y, 0], [2, y, 0]], 0x26394d);
  path(plate, 0xeaf1f8);
  path([[-0.305, 18.44, 0], [0.305, 18.44, 0]], 0xa1b4cb);
  const [low, high] = tracks[0].zone;
  const y = tracks[0].plane;
  if (Number.isFinite(low) && Number.isFinite(high)) {
    path([[-halfPlate, y, low], [halfPlate, y, low], [halfPlate, y, high],
      [-halfPlate, y, high], [-halfPlate, y, low]], 0x54d9bb);
  }
  const balls = tracks.map((track, index) => {
    path(track.points.map(point), track.color, index);
    const ball = new three.Mesh(new three.SphereGeometry(0.105, 12, 8), new three.MeshBasicMaterial({ color: track.color }));
    scene.add(ball);
    return ball;
  });
  const target = new three.Vector3(0, 0.9, 8.8);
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
      const radius = 28 * Math.max(1, 1.13 / camera.aspect) / settings.zoom;
      camera.position.setFromSphericalCoords(radius, settings.phi, settings.theta).add(target);
      camera.lookAt(target);
      balls.forEach((ball, i) => ball.position.copy(vector(currentPoint(tracks[i], time))));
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

function FlightCanvas({ mode, tracks, camera, time, setCamera, fallback }) {
  const canvasRef = useRef(null);
  const renderer = useRef(null);
  const render = useRef(null);
  const pointers = useRef(new Map());
  render.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (mode === "2D") drawSide(canvas, tracks, time);
    else renderer.current?.draw(camera, time);
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const resize = new ResizeObserver(() => render.current());
    resize.observe(canvas);
    let active = true;
    const lost = (event) => { event.preventDefault(); fallback(); };
    if (mode === "3D") {
      canvas.addEventListener("webglcontextlost", lost);
      import("three").then((three) => {
        if (!active) return;
        const context = canvas.getContext("webgl2", { antialias: true, powerPreference: "default" });
        if (!context) {
          fallback();
          return;
        }
        renderer.current = webglScene(three, canvas, context, tracks);
        render.current();
        canvas.dataset.ready = "true";
      }).catch(() => { if (active) fallback(); });
    }
    // The parent remounts the canvas when the plot mode or track selection changes.
    return () => {
      active = false;
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [mode, tracks, fallback]);

  useEffect(() => { render.current(); }, [time, camera, mode]);

  function pointerDown(event) {
    if (mode !== "3D" || event.button !== 0) return;
    const { pointerId, clientX: x, clientY: y, currentTarget } = event;
    currentTarget.setPointerCapture(pointerId);
    pointers.current.set(pointerId, { x, y });
  }

  function pointerMove(event) {
    const { pointerId, clientX: x, clientY: y } = event;
    const active = pointers.current;
    const previous = active.get(pointerId);
    if (!previous) return;
    const before = active.size === 2 ? distance([...active.values()]) : 0;
    active.set(pointerId, { x, y });
    const after = active.size === 2 ? distance([...active.values()]) : 0;
    if (before > 0 && after > 0) {
      setCamera((old) => ({ ...old, zoom: clamp(old.zoom * after / before, 0.65, 5) }));
    } else if (active.size === 1) {
      setCamera((old) => ({
        ...old, theta: old.theta + (previous.x - x) * 0.012,
        phi: clamp(old.phi + (previous.y - y) * 0.009, 0.16, 2.7),
      }));
    }
  }

  const release = (event) => pointers.current.delete(event.pointerId);
  return <canvas ref={canvasRef} role="img" aria-label={mode === "3D" ? "3D 재구성 궤적" : "2D 측면 투구 궤적"}
    data-camera={mode === "3D" ? `${camera.theta.toFixed(3)},${camera.phi.toFixed(3)},${camera.zoom.toFixed(3)}` : undefined}
    className={`flight-canvas ${mode === "3D" ? "orbit" : ""}`}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={release} onPointerCancel={release}
    onLostPointerCapture={release} />;
}

export function FlightPlayer({ tracks }) {
  const [mode, setMode] = useState("3D");
  const [available, setAvailable] = useState(true);
  const [view, setView] = useState("자유 시점");
  const [camera, setCamera] = useState(initialCamera);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(0.5);
  const [playing, setPlaying] = useState(false);
  const current = useRef(time);
  current.current = time;
  const duration = Math.max(...tracks.map((track) => track.duration));
  const fallback = useCallback(() => { setAvailable(false); setMode("2D"); }, []);
  const updateCamera = (update) => { setView(""); setCamera(update); };

  useEffect(() => {
    if (!playing) return undefined;
    let frame, start;
    const base = current.current;
    const tick = (clock) => {
      start ??= clock;
      const elapsed = Math.min(duration, base + (clock - start) * rate / 1000);
      setTime(elapsed);
      if (elapsed < duration) frame = requestAnimationFrame(tick);
      else setPlaying(false);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration, rate]);

  const preset = (value) => {
    const [theta, phi] = views[value];
    setView(value);
    setCamera({ theta, phi, zoom: 1 });
  };
  const zoom = (factor) => updateCamera((old) => ({ ...old, zoom: clamp(old.zoom * factor, 0.65, 5) }));
  return <div className="flight-player">
    <div className="flight-tools">
      <div className="segmented" role="group" aria-label="보기 방식">
        {["3D", "2D"].map((item) => <button key={item} disabled={item === "3D" && !available}
          aria-pressed={mode === item} onClick={() => setMode(item)}>{item}</button>)}
      </div>
      {mode === "3D" && <div className="inline" role="group" aria-label="카메라 확대와 축소">
        <button aria-label="확대" onClick={() => zoom(1.24)}>＋</button>
        <button aria-label="축소" onClick={() => zoom(1 / 1.24)}>−</button>
      </div>}
    </div>
    <div className="scene flight-scene">
      <FlightCanvas key={mode} {...{ mode, tracks, camera, time, fallback }} setCamera={updateCamera} />
    </div>
    {!available && <p className="footnote" role="status">이 브라우저에서는 WebGL 3D를 사용할 수 없어 2D 측면 궤적을 표시합니다.</p>}
    {mode === "3D" && <p className="footnote">드래그로 회전 · 두 손가락 또는 ＋ / − 버튼으로 확대·축소</p>}
    <div className="playback">
      <button className="primary" onClick={() => { if (time >= duration) setTime(0); setPlaying(!playing); }}>
        {playing ? "일시정지" : "재생"}
      </button>
      <label><span className="sr-only">비행 시간</span><input type="range" min="0" max={duration} step="any"
        value={time} onChange={(event) => { setPlaying(false); setTime(Number(event.target.value)); }} /></label>
      <output aria-live="off">{Math.round(time * 1000)} / {Math.round(duration * 1000)} ms</output>
      <Select label="재생 속도" value={rate} onChange={(value) => setRate(Number(value))}>
        {[0.25, 0.5, 1].map((value) => <option key={value} value={value}>{value}x</option>)}
      </Select>
    </div>
    {mode === "3D" && <div className="camera-bar">
      {Object.keys(views).map((name) => <button key={name} aria-pressed={view === name} onClick={() => preset(name)}>{name}</button>)}
      <button onClick={() => { preset("자유 시점"); setTime(0); setPlaying(false); }}>초기화</button>
    </div>}
  </div>;
}
