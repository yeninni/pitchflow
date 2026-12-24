import { Plot, axes, mint } from "./Plot.jsx";
import { Panel, n, pitchColor } from "./shared.jsx";
import { callName, groupBy, pitchNames } from "../api/college.js";

const zone = {
  x0: -21.59, x1: 21.59, y0: 46, y1: 107,
  type: "rect", line: { color: "#1668c7", width: 2, dash: "dot" },
};
const grid = [
  ...[1, 2].map((i) => ({ type: "line", x0: zone.x0 + (zone.x1 - zone.x0) * i / 3,
    x1: zone.x0 + (zone.x1 - zone.x0) * i / 3, y0: zone.y0, y1: zone.y1 })),
  ...[1, 2].map((i) => ({ type: "line", x0: zone.x0, x1: zone.x1, y0: zone.y0 + (zone.y1 - zone.y0) * i / 3,
    y1: zone.y0 + (zone.y1 - zone.y0) * i / 3 })),
].map((line) => ({ ...line, line: { color: "#b3c5dc", width: 1, dash: "dot" } }));

export function MixChart({ rows, comparison, title = "구종별 사용 비율" }) {
  const groups = groupBy(rows, (p) => p.type);
  const other = comparison ? groupBy(comparison, (p) => p.type) : null;
  const labels = [...new Set([...groups.keys(), ...(other?.keys() ?? [])])];
  labels.sort((a, b) => (groups.get(b)?.length ?? 0) - (groups.get(a)?.length ?? 0));
  const data = (set, count, name, opacity) => ({
    name, type: "bar", x: labels.map((label) => pitchNames[label] ?? label), opacity,
    y: labels.map((label) => count ? 100 * (set.get(label)?.length ?? 0) / count : null),
    customdata: labels.map((label) => set.get(label)?.length ?? 0),
    marker: { color: labels.map(pitchColor) }, hovertemplate: "%{x} · %{y:.1f}% · %{customdata}구",
  });
  return <Panel title={title} note={`운영자 분류 · ${n(rows.length)}구${comparison ? ` / 비교 ${n(comparison.length)}구` : ""}`} className="span-6">
    {rows.length ? <Plot label={title} data={[data(groups, rows.length, "선택 투수", 1),
      ...(other ? [data(other, comparison.length, "비교 투수", .43)] : [])]}
      layout={{ ...axes("구종", "사용률 (%)"), showlegend: Boolean(other), barmode: "group" }} />
      : <p className="state">선택 범위에 투구가 없습니다.</p>}
  </Panel>;
}

export function LocationChart({ rows, mode = "density", onReplay, selected, title = "스트라이크존 히트맵" }) {
  const points = rows.filter((p) => p.plate.every(Number.isFinite));
  const byType = groupBy(points, (p) => p.type);
  const heat = {
    type: "histogram2d", x: points.map((p) => p.plate[0]), y: points.map((p) => p.plate[1]),
    xbins: { start: -92, end: 92, size: 8 }, ybins: { start: -8, end: 168, size: 8 },
    colorscale: [[0, "#f4f8fe"], [.25, "#c6daf4"], [.6, "#5f97dc"], [1, "#0f3f86"]],
    showscale: false, hovertemplate: "%{z}구<extra></extra>",
  };
  const dots = (mode === "sequence" ? [[null, points]] : [...byType]).map(([type, pitches]) => ({
    type: "scatter", mode: mode === "sequence" ? "markers+text" : "markers",
    name: pitchNames[type] ?? "투구 순서",
    text: mode === "sequence" ? pitches.map((p) => String(p.ordinal)) : undefined,
    textposition: "middle center", textfont: { color: "white", size: 10 },
    x: pitches.map((p) => p.plate[0]), y: pitches.map((p) => p.plate[1]),
    customdata: pitches.map((p) => p.id),
    hovertext: pitches.map((p) => `#${p.id} · ${pitchNames[p.type]} · ${callName(p.call)}`),
    hovertemplate: "%{hovertext}<br>%{x:.1f}, %{y:.1f} cm<extra></extra>",
    marker: { color: pitches.map((p) => pitchColor(p.type)), size: pitches.map((p) => p.id === selected ? 21 : mode === "sequence" ? 17 : 8),
      opacity: .87, line: { color: "white", width: 1 } },
  }));
  const view = axes("포수 기준 좌우 (cm)", "높이 (cm)");
  return <Panel title={title} note={`앞면 위치 ${n(points.length)}구 · 점선은 고정 참고 존 (선수별 존 미제공)`} className="span-6">
    {points.length > 0 ? <Plot label={title} data={mode === "density" ? [heat] : dots}
      layout={{ ...view, showlegend: mode === "outcome", shapes: [zone, ...grid], uirevision: mode,
        xaxis: { ...view.xaxis, range: [-94, 94] }, yaxis: { ...view.yaxis, range: [-8, 168], scaleanchor: "x" } }}
      onPick={(point) => point?.customdata && onReplay?.(point.customdata)} />
      : <p className="state">제공된 플레이트 좌표가 없습니다.</p>}
  </Panel>;
}

export function VelocityChart({ rows, title = "구종별 구속 분포" }) {
  const types = [...groupBy(rows.filter((p) => Number.isFinite(p.velocity)), (p) => p.type)];
  return <Panel title={title} note="측정된 구속 · km/h" className="span-6">
    {types.length > 0 ? <Plot label={title} data={types.map(([type, pitches]) => ({
      name: pitchNames[type], type: "box", y: pitches.map((p) => p.velocity),
      marker: { color: pitchColor(type) }, line: { color: pitchColor(type), width: 1.6 },
      fillcolor: `rgba(${parseInt(pitchColor(type).slice(1, 3), 16)},${parseInt(pitchColor(type).slice(3, 5), 16)},${parseInt(pitchColor(type).slice(5, 7), 16)},0.12)`,
      boxpoints: "outliers", hovertemplate: "%{y:.1f} km/h",
    }))} layout={{ ...axes("구종", "구속 (km/h)"), showlegend: false }} />
      : <p className="state">구속 계측값이 없습니다.</p>}
  </Panel>;
}

export function TrendChart({ groups, title, xLabel, values }) {
  return <Panel title={title} note="구속 실측 평균 · 결측 제외" className="span-6">
    <Plot label={title} data={[{ type: "scatter", mode: "lines+markers", x: [...groups.keys()],
      y: [...groups.values()].map(values), line: { color: mint, width: 2.6 },
      marker: { size: 7, color: mint, line: { color: "#ffffff", width: 1.5 } },
      hovertemplate: "%{x} · %{y:.2f} km/h<extra></extra>" }]}
      layout={{ ...axes(xLabel, "평균 구속 (km/h)"), xaxis: { type: "category", title: xLabel } }} />
  </Panel>;
}
