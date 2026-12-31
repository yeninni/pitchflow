import { useState } from "react";
import { Select, n, percent } from "./shared.jsx";

export const zoneModes = {
  pitches: { label: "투구 빈도", of: "전체 투구", part: (c) => c.pitches, whole: (_, total) => total },
  whiff: { label: "헛스윙률", of: "스윙", part: (c) => c.whiffs, whole: (c) => c.swings },
  hits: { label: "인플레이 피안타율", of: "인플레이", part: (c) => c.hits, whole: (c) => c.in_play },
};
export function zoneCells(grid, mode, minimum) {
  const total = grid.reduce((sum, c) => sum + c.pitches, 0);
  const { part, whole } = zoneModes[mode];
  const cells = grid.map((c) => ({ ...c, part: part(c), whole: whole(c, total) }))
    .map((c) => ({ ...c, value: c.whole ? c.part / c.whole : null, low: mode === "pitches" ? total < minimum : c.whole < minimum }));
  return { total, cells, max: Math.max(0.0001, ...cells.filter((c) => !c.low && c.value != null).map((c) => c.value)) };
}
// One slate-blue ramp, light to dark.
export function zoneShade(share) {
  const from = [233, 239, 246], to = [30, 63, 104];
  return from.map((v, i) => Math.round(v + (to[i] - v) * Math.min(1, Math.max(0, share))));
}

export function ZoneMap({ locations, types }) {
  const [mode, setMode] = useState("pitches");
  const [scope, setScope] = useState("all");
  const labels = { all: "전체 구종", two_strikes: "2스트라이크 이후", "side:L": "좌타자 상대", "side:R": "우타자 상대", ...Object.fromEntries(types.map((t) => [`type:${t.type}`, t.name])) };
  const { total, cells, max } = zoneCells(locations.grids[scope] ?? [], mode, locations.min_cell);
  const unit = 56;
  return <div className="zone-map">
    <div className="inline"><Select label="범위" value={scope} onChange={setScope}>
      {["all", ...types.map((t) => `type:${t.type}`), "side:L", "side:R", "two_strikes"].filter((k) => locations.grids[k]).map((k) => <option key={k} value={k}>{labels[k]}</option>)}</Select>
      <Select label="값" value={mode} onChange={setMode}>{Object.entries(zoneModes).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}</Select></div>
    <svg viewBox={`0 0 ${unit * 5} ${unit * 5}`} role="img" aria-label={`${labels[scope]} ${zoneModes[mode].label} 히트맵`}>
      {Array.from({ length: 25 }, (_, i) => {
        const col = i % 5, row = Math.floor(i / 5);
        const cell = cells.find((c) => c.col === col && c.row === row);
        const share = cell && !cell.low && cell.value != null ? cell.value / max : null;
        const x = col * unit, y = (4 - row) * unit;
        return <g key={i}><rect x={x + 1} y={y + 1} width={unit - 2} height={unit - 2} rx="4" fill={share == null ? "#eef2f7" : `rgb(${zoneShade(share)})`} />
          <text x={x + unit / 2} y={y + unit / 2 + 1} textAnchor="middle" fontSize="13" fontWeight="700" fill={share > .45 ? "#ffffff" : "#162235"}>
            {!cell || !cell.whole ? "" : cell.low ? "–" : percent(cell.part, cell.whole, 0)}</text>
          {cell && cell.whole > 0 && <text x={x + unit / 2} y={y + unit / 2 + 16} textAnchor="middle" fontSize="10" fill={share > .45 ? "#ffffff" : "#162235"}>
            {mode === "pitches" ? `${cell.part}구` : `${cell.part}/${cell.whole}`}</text>}
          <title>{cell ? `${zoneModes[mode].label} ${cell.part}/${cell.whole}` : "투구 없음"}</title></g>;
      })}
      <rect x={unit} y={unit} width={unit * 3} height={unit * 3} fill="none" stroke="#b43a32" strokeWidth="2.5" />
    </svg>
    <p className="footnote">포수가 본 방향. 빨간 상자는 참고 스트라이크존이며 바깥 칸은 존 밖 전체입니다. {mode === "pitches" ? `표본 ${n(total)}구` : `분모는 ${zoneModes[mode].of}이고, ${locations.min_cell}개보다 적은 칸은 –로 표시합니다.`}
      {total < 60 && <strong> 표본이 적어 경향으로 해석하기 어렵습니다.</strong>}</p>
  </div>;
}
