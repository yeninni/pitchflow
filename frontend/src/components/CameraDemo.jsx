import { useEffect, useRef, useState } from "react";
import { Panel, Result, Select, useRequest } from "./shared.jsx";

async function loadCamera(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}research-camera-flight.json`, { signal });
  if (!response.ok) throw new Error(`연구용 궤적 HTTP ${response.status}`);
  const data = await response.json();
  if (data.version !== 1 || data.coordinates !== "normalized_yolo_ball_center" || !data.clips.length) {
    throw new Error("연구용 궤적 파일 형식을 지원하지 않습니다.");
  }
  return data;
}

function draw(canvas, points, index, pixels) {
  const width = canvas.clientWidth;
  const height = canvas.clientHeight;
  if (!width || !height) return;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  if (canvas.width !== Math.round(width * dpr) || canvas.height !== Math.round(height * dpr)) {
    canvas.width = Math.round(width * dpr);
    canvas.height = Math.round(height * dpr);
  }
  const ctx = canvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  const xs = points.map((p) => p[1] * pixels);
  const ys = points.map((p) => p[2] * pixels);
  const xMin = Math.max(0, Math.floor((Math.min(...xs) - 12) / 20) * 20);
  const xMax = Math.min(pixels, Math.ceil((Math.max(...xs) + 12) / 20) * 20);
  const yMin = Math.max(0, Math.floor((Math.min(...ys) - 12) / 20) * 20);
  const yMax = Math.min(pixels, Math.ceil((Math.max(...ys) + 12) / 20) * 20);
  const scale = Math.min((width - 66) / (xMax - xMin), (height - 63) / (yMax - yMin));
  const left = (width - (xMax - xMin) * scale) / 2 + 12;
  const top = (height - (yMax - yMin) * scale) / 2 - 1;
  const x = (value) => left + (value - xMin) * scale;
  const y = (value) => top + (value - yMin) * scale;
  const line = (a, b, color, thickness = 1) => {
    ctx.beginPath();
    ctx.moveTo(...a);
    ctx.lineTo(...b);
    ctx.strokeStyle = color;
    ctx.lineWidth = thickness;
    ctx.stroke();
  };
  ctx.font = '12px "S-Core Dream", SUIT, system-ui';
  ctx.fillStyle = "#51617c";
  ctx.fillText("영상 y (px)", 12, 18);
  ctx.fillText("영상 x (px)", width - 78, height - 8);
  for (let value = xMin; value <= xMax; value += 20) {
    line([x(value), y(yMin)], [x(value), y(yMax)], "#cfe0f3");
    ctx.fillText(String(value), x(value) - 9, y(yMax) + 16);
  }
  for (let value = yMin; value <= yMax; value += 20) {
    line([x(xMin), y(value)], [x(xMax), y(value)], "#cfe0f3");
    ctx.fillText(String(value), Math.max(5, x(xMin) - 28), y(value) + 4);
  }
  points.forEach((_, i) => {
    const now = [x(xs[i]), y(ys[i])];
    if (i) line([x(xs[i - 1]), y(ys[i - 1])], now, i <= index ? "#1f62d0" : "#a9cdf7", i <= index ? 2 : 1);
    ctx.beginPath();
    ctx.arc(...now, i === index ? 5 : 2, 0, 2 * Math.PI);
    ctx.fillStyle = i === index ? "#e8322c" : i < index ? "#1f62d0" : "#8fbaf0";
    ctx.fill();
  });
}

function FramePlayer({ clip, pixels }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const canvas = useRef(null);
  const render = useRef(null);
  const last = clip.points.length - 1;
  render.current = () => draw(canvas.current, clip.points, index, pixels);
  useEffect(() => {
    const observer = new ResizeObserver(() => render.current());
    observer.observe(canvas.current);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { render.current(); }, [index]);
  useEffect(() => {
    if (!playing) return undefined;
    const timer = setTimeout(() => {
      setIndex((value) => Math.min(value + 1, last));
      if (index + 1 >= last) setPlaying(false);
    }, 100);
    return () => clearTimeout(timer);
  }, [index, playing, last]);

  const [frame, x, y] = clip.points[index];
  return <>
    <div className="flight-scene"><canvas ref={canvas} role="img" aria-label="2D 영상 투구 궤적" className="flight-canvas" /></div>
    <div className="playback">
      <button className="primary" onClick={() => { if (index === last) setIndex(0); setPlaying(!playing); }}>
        {playing ? "영상 일시정지" : "영상 재생"}
      </button>
      <label><span className="sr-only">영상 프레임</span><input type="range" min="0" max={last}
        value={index} onChange={(event) => { setPlaying(false); setIndex(Number(event.target.value)); }} /></label>
      <output>프레임 {frame} · {index + 1}/{last + 1}</output>
    </div>
    <p className="footnote">영상 좌표 x {(x * pixels).toFixed(1)} px · y {(y * pixels).toFixed(1)} px</p>
  </>;
}

function SamplePlayer({ data }) {
  const [clipId, setClipId] = useState(data.clips[0].id);
  const clip = data.clips.find((row) => row.id === clipId);
  return <Panel title="실제 투구 2D 영상 궤적" note="별도 카메라 실험 · KBO·MLB 경기 데이터와 연결되지 않은 익명 표본">
    <div className="filters"><Select label="촬영 표본" value={clipId} onChange={setClipId}>
      {data.clips.map((row, i) => <option key={row.id} value={row.id}>표본 {i + 1} · {row.points.length}프레임</option>)}
    </Select></div>
    <FramePlayer key={clipId} clip={clip} pixels={data.image_size_px} />
    <p className="footnote">공 중심의 원본 라벨을 512 × 512 영상 좌표로 표시합니다. 재생은 프레임 순서 기준이며 실제 시간, 거리, 구속은 제공되지 않습니다.</p>
    <p className="sources"><a href={data.source.url}>{data.source.title}</a> · {data.source.creators} · <a href={data.source.license}>CC BY 4.0</a>
      {" · "}변경 범위는 표본 추출 및 좌표 시각화입니다.</p>
  </Panel>;
}

export default function CameraDemo() {
  return <Result request={useRequest("research-camera", loadCamera)}>{(data) => <SamplePlayer data={data} />}</Result>;
}
