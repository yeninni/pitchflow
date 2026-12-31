import { useCallback, useEffect, useRef, useState } from "react";
import { Select, pitchColor } from "./shared.jsx";

const views = {
  "자유 시점": [2.17, 1.1],
  "포수 시점": [Math.PI, 1.43],
  "투수 시점": [0, 1.43],
  "1루 측면 시점": [-Math.PI / 2, 1.45],
  "3루 측면 시점": [Math.PI / 2, 1.45],
  "상단 시점": [0, 0.035],
};
// Eye positions in three.js axes (catcher-right is -X). Standing just behind the plate on either side of the box.
const eyes = { "우타자 시점": { eye: [0.95, 1.62, -0.15], target: [0, 1.35, 16] }, "좌타자 시점": { eye: [-0.95, 1.62, -0.15], target: [0, 1.35, 16] } };
const initialCamera = { theta: views["자유 시점"][0], phi: views["자유 시점"][1], zoom: 1 };
const playbackRates = [0.25, 0.5, 1, 2];
const labRates = [0.1, 0.25, 0.5, 1];
const clamp = (value, lo, hi) => Math.max(lo, Math.min(hi, value));
const point = ({ x_m, y_m, z_m }) => [x_m, y_m, z_m];
const distance = ([a, b]) => Math.hypot(a.x - b.x, a.y - b.y);

export function toFlightTrack({ pitch, trajectory }) {
  return {
    id: pitch.pitch_id, name: pitch.pitcher_name, type: pitch.pitch_type, color: pitchColor(pitch.pitch_type),
    points: trajectory.points, duration: trajectory.duration_s, plane: trajectory.plane_y_m,
    velocity: trajectory.velocity_mps, acceleration: trajectory.acceleration_mps2,
    zone: (trajectory.reference_zone_cm ?? [pitch.zone_bottom_cm, pitch.zone_top_cm]).map((value) => Number.isFinite(value) ? value / 100 : null),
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
    if (!Number.isSafeInteger(pitch?.pitch_id) || pitch.pitch_id < 1 || arc?.status !== "ready" ||
        !Number.isFinite(total) || total <= 0 || total > 5 || !Number.isFinite(arc.plane_y_m) ||
        ![arc.velocity_mps, arc.acceleration_mps2].every((v) => Array.isArray(v) && v.length === 3 && v.every(Number.isFinite)) ||
        !Array.isArray(arc.points) || arc.points.length < 2 || arc.points.length > 1500 ||
        arc.points.some((p, i) => !p || !point(p).every((v) => Number.isFinite(v) && Math.abs(v) < 100) ||
          !Number.isFinite(p.time_s) || (i > 0 && p.time_s <= arc.points[i - 1].time_s)) ||
        Math.abs(arc.points[0].time_s) > 0.00001 || Math.abs(arc.points.at(-1).time_s - total) > 0.00001) throw invalid();
  }
  if (new Set(entries.map(({ pitch }) => pitch.pitch_id)).size !== entries.length) throw invalid();
  return entries.map(({ pitch, trajectory }) => ({
    pitch: { ...pitch, pitch_type: typeof pitch.pitch_type === "string" ? pitch.pitch_type : null },
    trajectory: { ...trajectory, origin_m: point(trajectory.points[0]) },
  }));
}

function currentPoint(track, time) {
  const samples = track.points;
  const next = samples.findIndex((p) => p.time_s >= time);
  if (next < 0) return point(samples.at(-1));
  if (!next) return point(samples[0]);
  const start = samples[next - 1];
  const dt = time - start.time_s;
  if (!track.velocity) {
    const share = dt / (samples[next].time_s - start.time_s);
    const end = point(samples[next]);
    return point(start).map((value, i) => value + share * (end[i] - value));
  }
  return point(start).map((position, i) => position + dt * (track.velocity[i] + track.acceleration[i] * start.time_s)
    + 0.5 * track.acceleration[i] * dt * dt);
}

function drawProjection(canvas, tracks, time, projection, marker, positionAt) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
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
  const front = projection === "front";
  const yMin = front ? Math.min(-1, ...samples.map((p) => Math.floor(p.x_m))) : Math.min(0, ...samples.map((p) => Math.floor(p.y_m)));
  const yMax = front ? Math.max(1, ...samples.map((p) => Math.ceil(p.x_m))) : Math.max(19, ...samples.map((p) => Math.ceil(p.y_m)));
  const horizontal = (value) => 34 + (front ? value - yMin : yMax - value) * (width - 48) / (yMax - yMin);
  const vertical = (z) => height - 34 - (z - zMin) * (height - 60) / (zMax - zMin);
  const trace = (positions, color, lineWidth = 1, stride = []) => {
    ctx.beginPath();
    for (const [x, y, z] of positions) ctx.lineTo(horizontal(front ? x : y), vertical(z));
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth;
    ctx.setLineDash(stride);
    ctx.stroke();
    ctx.setLineDash([]);
  };
  ctx.font = '12px "S-Core Dream", SUIT, system-ui';
  ctx.fillStyle = "#516075";
  ctx.fillText("높이 (m)", 12, 18);
  ctx.fillText(front ? "좌우 (m)" : "깊이 (m)", width - 61, height - 7);
  const step = Math.max(1, Math.ceil((zMax - zMin) / 6));
  for (let heightM = zMin; heightM <= zMax; heightM += step) {
    trace([[0, yMin, heightM], [0, yMax, heightM]], "#cbd6e4");
    ctx.fillText(String(heightM), 10, vertical(heightM) + 4);
  }
  const horizontalStep = front ? Math.max(0.5, Math.ceil((yMax - yMin) / 5)) : 5;
  for (let value = front ? yMin : 0; value <= yMax; value += horizontalStep) {
    trace([[value, value, zMin], [value, value, zMax]], "#cbd6e4");
    ctx.fillText(String(value), horizontal(value) - 4, height - 17);
  }
  const zoneTrack = tracks.find(({ zone: [low, high] }) => Number.isFinite(low) && Number.isFinite(high) && high > low);
  const [low, high] = zoneTrack?.zone ?? [];
  if (front && Number.isFinite(low) && Number.isFinite(high)) {
    const half = 0.2159;
    trace([[-half, 0, low], [half, 0, low], [half, 0, high],
      [-half, 0, high], [-half, 0, low]], "#2a5485", 1, [3, 3]);
  }
  if (marker && !front) {
    trace([[0, marker, zMin], [0, marker, zMax]], "#b43a32", 1.5, [5, 4]);
    ctx.fillStyle = "#8f2b24";
    ctx.fillText("기준 거리", horizontal(marker) + 4, 34);
  }
  for (const track of tracks.filter((item) => item.faint)) {
    ctx.globalAlpha = 0.22;
    trace(track.points.map(point), track.color);
    ctx.globalAlpha = 1;
  }
  for (const [index, track] of tracks.filter((item) => !item.faint).entries()) {
    trace(track.points.map(point), track.color, 2, index ? [2 + 2 * index, 3] : []);
    const [x, y, z] = positionAt(track, time);
    ctx.beginPath();
    ctx.arc(horizontal(front ? x : y), vertical(z), 5, 0, 2 * Math.PI);
    ctx.fillStyle = track.color;
    ctx.fill();
    ctx.strokeStyle = "#ffffff";
    ctx.stroke();
    ctx.fillStyle = "#516075";
  }
}

function FlightCanvas({ mode, tracks, camera, time, setCamera, fallback, simulation, projection, onReady, marker, positionAt }) {
  const canvasRef = useRef(null);
  const renderer = useRef(null);
  const render = useRef(null);
  const pointers = useRef(new Map());
  render.current = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (mode === "2D") {
      drawProjection(canvas, tracks, time, projection, marker, positionAt);
      return;
    }
    try {
      renderer.current?.draw(camera, time, { positionAt, marker });
    } catch {
      fallback();
    }
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    const resize = new ResizeObserver(() => render.current());
    resize.observe(canvas);
    let active = true;
    const lost = (event) => { event.preventDefault(); fallback(); };
    if (mode === "3D") {
      canvas.addEventListener("webglcontextlost", lost);
      delete canvas.dataset.ready;
      Promise.resolve().then(async () => {
        if (!active) return;
        const context = canvas.getContext("webgl2", { antialias: true, powerPreference: "default" });
        if (!context) {
          fallback();
          return;
        }
        const { createFlightScene } = await import("./FlightScene.js");
        if (!active) return;
        renderer.current = createFlightScene(canvas, context, tracks);
        render.current();
        canvas.dataset.ready = "true";
        onReady();
      }).catch(() => { if (active) fallback(); });
    } else {
      onReady();
    }
    // The parent remounts the canvas when the plot mode or track selection changes.
    return () => {
      active = false;
      resize.disconnect();
      canvas.removeEventListener("webglcontextlost", lost);
      renderer.current?.dispose();
      renderer.current = null;
    };
  }, [mode, tracks, fallback, onReady]);

  useEffect(() => { render.current(); }, [time, camera, mode, projection, marker, positionAt]);

  function pointerDown(event) {
    if (mode !== "3D" || event.button !== 0) return;
    const { pointerId, clientX: x, clientY: y, currentTarget } = event;
    if (pointers.current.size >= 2) return;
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
        ...old, eye: undefined, theta: old.theta + (previous.x - x) * 0.012,
        phi: clamp(old.phi + (previous.y - y) * 0.009, 0.16, 2.7),
      }));
    }
  }

  const release = (event) => pointers.current.delete(event.pointerId);
  const canvasLabel = mode === "3D" ? (simulation ? "3D 시뮬레이션 야구장과 투구 궤적" : "3D 재구성 궤적")
    : (projection === "front" ? "2D 포수 시점 투구 궤적" : "2D 측면 투구 궤적");
  return <canvas ref={canvasRef} role="img" aria-label={canvasLabel}
    data-camera={mode === "3D" ? `${camera.theta.toFixed(3)},${camera.phi.toFixed(3)},${camera.zoom.toFixed(3)}` : undefined}
    className={`flight-canvas ${mode === "3D" ? "orbit" : ""}`}
    onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={release} onPointerCancel={release}
    onLostPointerCapture={release} />;
}

export function FlightPlayer({ tracks, simulation = false, autoPlay = false, playRequest = 0, onEnded, lab = false, sync = "real", marker = null }) {
  const [mode, setMode] = useState("3D");
  const [available, setAvailable] = useState(true);
  const [view, setView] = useState("자유 시점");
  const [camera, setCamera] = useState(lab ? { ...initialCamera, zoom: 1.75 } : initialCamera);
  const [time, setTime] = useState(0);
  const [rate, setRate] = useState(simulation ? 0.25 : 0.5);
  const [projection, setProjection] = useState("side");
  const [playing, setPlaying] = useState(false);
  const [repeat, setRepeat] = useState(false);
  const onEndedRef = useRef(onEnded);
  onEndedRef.current = onEnded;
  const current = useRef(time);
  current.current = time;
  const player = useRef(null);
  const duration = Math.max(...tracks.filter((track) => !track.faint).map((track) => track.duration));
  // "real" keeps true flight times; "progress" moves every ball through the same share of its own flight.
  const positionAt = useCallback((track, seconds) => currentPoint(track, sync === "progress" ? seconds / duration * track.duration : seconds), [sync, duration]);
  useEffect(() => { setTime((value) => Math.min(value, duration)); }, [duration]);
  const fallback = useCallback(() => { setAvailable(false); setMode("2D"); }, []);
  const started = useRef(false);
  const lastRequest = useRef(playRequest);
  const onReady = useCallback(() => {
    if (!autoPlay || started.current) return;
    started.current = true;
    if (!window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(true);
  }, [autoPlay]);
  const updateCamera = (update) => { setView(""); setCamera(update); };

  useEffect(() => {
    if (lastRequest.current === playRequest) return;
    lastRequest.current = playRequest;
    current.current = 0;
    setTime(0);
    if (started.current && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) setPlaying(true);
  }, [playRequest]);

  useEffect(() => {
    if (!playing) return undefined;
    let frame, start;
    let base = current.current >= duration ? 0 : current.current;
    const tick = (clock) => {
      start ??= clock;
      const elapsed = Math.min(duration, base + (clock - start) * rate / 1000);
      setTime(elapsed);
      if (elapsed < duration) {
        frame = requestAnimationFrame(tick);
      } else if (repeat) {
        start = clock;
        base = 0;
        frame = requestAnimationFrame(tick);
      } else {
        setPlaying(false);
        onEndedRef.current?.();
      }
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playing, duration, rate, playRequest, repeat]);

  const preset = (value) => {
    setView(value);
    if (eyes[value]) { setCamera((old) => ({ ...old, ...eyes[value], zoom: 1 })); return; }
    const [theta, phi] = views[value];
    setCamera({ theta, phi, zoom: lab && value === "자유 시점" ? 1.75 : 1 });
  };
  const zoom = (factor) => updateCamera((old) => ({ ...old, zoom: clamp(old.zoom * factor, 0.65, 5) }));
  const playback = (
    <div className="playback">
      <button className="primary" onClick={() => { if (time >= duration) setTime(0); setPlaying(!playing); }}>
        {playing ? "일시정지" : "재생"}
      </button>
      <button onClick={() => { setTime(0); setPlaying(false); }}>처음으로</button>
      {!simulation && !onEnded && <button aria-pressed={repeat} onClick={() => setRepeat((value) => !value)}>반복 재생</button>}
      <label><span className="sr-only">비행 시간</span><input type="range" min="0" max={duration} step="any"
        value={Math.min(time, duration)} onChange={(event) => { setPlaying(false); setTime(Number(event.target.value)); }} /></label>
      <output aria-live="off">{Math.round(Math.min(time, duration) * 1000)} / {Math.round(duration * 1000)} ms</output>
      <Select label="재생 속도" value={rate} onChange={(value) => setRate(Number(value))}>
        {(lab ? labRates : playbackRates).map((value) => <option key={value} value={value}>{value}x</option>)}
      </Select>
    </div>
  );
  const fullscreen = () => {
    if (document.fullscreenElement) document.exitFullscreen();
    else player.current?.requestFullscreen?.().catch(() => player.current?.classList.toggle("fills-window"));
    if (!player.current?.requestFullscreen) player.current?.classList.toggle("fills-window");
  };
  return <div ref={player} className={`flight-player ${simulation ? "simulation-flight" : ""}`}>
    <div className="flight-tools">
      <div className="segmented" role="group" aria-label="보기 방식">
        {["3D", "2D"].map((item) => <button key={item} disabled={item === "3D" && !available}
          aria-pressed={mode === item} onClick={() => setMode(item)}>{item}</button>)}
      </div>
      {mode === "3D" && <div className="inline" role="group" aria-label="카메라 확대와 축소">
        <button aria-label="확대" onClick={() => zoom(1.24)}>＋</button>
        <button aria-label="축소" onClick={() => zoom(1 / 1.24)}>−</button>
        {lab && <button onClick={fullscreen}>전체 화면</button>}
      </div>}
      {mode === "2D" && <div className="segmented" role="group" aria-label="2D 시점">
        <button aria-pressed={projection === "side"} onClick={() => setProjection("side")}>측면</button>
        <button aria-pressed={projection === "front"} onClick={() => setProjection("front")}>포수</button>
      </div>}
    </div>
    {!simulation && playback}
    <div className="scene flight-scene">
      <FlightCanvas key={mode} {...{ mode, tracks, camera, time, fallback, simulation, projection, onReady, marker, positionAt }} setCamera={updateCamera} />
      {mode === "3D" && <span className="flight-loading" role="status">3D 장면 불러오는 중…</span>}
    </div>
    {!simulation && <ul className="flight-legend" aria-label="선택 궤적 범례">
      {tracks.filter((track) => !track.faint).map((track) => <li key={track.id}><i style={{ background: track.color }} aria-hidden="true" />
        {track.label ?? `${track.type ?? "구종 N/A"} · #${track.id}`}</li>)}
    </ul>}
    {!available && <p className="footnote" role="status">이 브라우저에서는 WebGL 3D를 사용할 수 없어 2D 궤적을 표시합니다.</p>}
    {mode === "3D" && <p className="footnote">드래그로 회전 · 두 손가락 또는 ＋ / − 버튼으로 확대·축소</p>}
    {simulation && playback}
    {mode === "3D" && <div className="camera-bar">
      {[...Object.keys(views), ...(lab ? Object.keys(eyes) : [])].map((name) => <button key={name} aria-pressed={view === name} onClick={() => preset(name)}>{name}</button>)}
      <button onClick={() => preset("자유 시점")}>카메라 초기화</button>
    </div>}
  </div>;
}
