import { useCallback, useMemo, useState } from "react";
import { loadTunneling } from "../api/analysis.js";
import { DEFAULT_DEPTH_FT, FEET_TO_M, compare, representative, separationCurve, startOf, stateAt, toTrack } from "../analysis/tunneling.js";
import { FlightPlayer } from "../components/PitchFlight.jsx";
import { PitcherPicker, PublicScopeNote } from "../components/PitcherPicker.jsx";
import { Plot, axes } from "../components/Plot.jsx";
import { Heading, Pager, Panel, Result, Select, Table, n, pitchColor, pitchSymbol, teamLabel, useRequest } from "../components/shared.jsx";
import { fixed, metricNames, outcomeNames, signed } from "./lab/names.js";

const modes = [["type", "대표 궤적"], ["pitch", "개별 투구"], ["spread", "궤적 분포"], ["single", "한 투구 재생"]];
const FAINT_LIMIT = 100;
const pitchShades = ["#b3443c", "#2a5485", "#4f8a63", "#7a63ad"];
const emptyFilters = { date: "", opponent: "", count: "", inning: "", outcome: "", side: "" };
const average = (values) => values.length ? values.reduce((sum, value) => sum + value, 0) / values.length : null;
const distinct = (rows, key) => [...new Set(rows.map(key).filter((value) => value != null && value !== ""))].sort((a, b) => String(a).localeCompare(String(b), "ko", { numeric: true }));
const countOf = (p) => p.balls == null || p.strikes == null ? null : `${p.balls}-${p.strikes}`;

function Filters({ rows, filters, change, league }) {
  const fields = [
    ["date", "경기 날짜", distinct(rows, (p) => p.date), (v) => v],
    ["opponent", "상대 팀", distinct(rows, (p) => p.opponent), (v) => teamLabel(league, v)],
    ["side", "타자 방향", distinct(rows, (p) => p.batter_side), (v) => ({ L: "좌타자", R: "우타자" })[v]],
    ["count", "볼카운트", distinct(rows, countOf), (v) => v],
    ["inning", "이닝", distinct(rows, (p) => p.inning), (v) => `${v}회`],
    ["outcome", "투구 결과", distinct(rows, (p) => p.outcome), (v) => outcomeNames[v] ?? v],
  ].filter(([, , options]) => options.length);
  return <div className="lab-filters">
    {fields.map(([key, label, options, show]) => <Select key={key} label={label} value={filters[key]} onChange={(value) => change({ ...filters, [key]: value })}>
      <option value="">전체</option>{options.map((value) => <option key={value} value={value}>{show(value)}</option>)}
    </Select>)}
    <button onClick={() => change(emptyFilters)}>필터 초기화</button>
  </div>;
}

function MetricPanel({ items, pair, setPair, result, depthFt, setDepthFt, mode }) {
  const [first, second] = pair;
  return <Panel title="터널링 지표" className="lab-metrics" note={mode === "pitch" ? "선택한 두 투구의 실제 값" : "구종별 중앙값 궤적으로 계산"}>
    {items.length < 2 ? <p className="state">투구를 2개 이상 고르면 비교값이 나옵니다.</p> : <>
      <div className="pair-fields">
        <Select label="기준 투구" value={first.id} onChange={(id) => setPair([id, id === String(second.id) ? first.id : second.id])}>
          {items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select>
        <Select label="비교 투구" value={second.id} onChange={(id) => setPair([id === String(first.id) ? second.id : first.id, id])}>
          {items.map((item) => <option key={item.id} value={item.id}>{item.label}</option>)}</Select>
      </div>
      <dl className="lab-values">{metricNames.map(([key, label, unit, help]) => <div key={key} data-metric={key}>
        <dt>{label}<small>{help}</small></dt>
        <dd>{key.includes("difference") ? signed(result[key]) : fixed(result[key])}{result[key] != null && <span>{unit}</span>}</dd>
      </div>)}</dl>
      <p className="footnote">표본: {first.label} {n(first.count)}구, {second.label} {n(second.count)}구</p>
    </>}
    <label className="depth-field"><span>터널링 기준 거리</span>
      <input type="range" min="8" max="45" step="0.1" value={depthFt} aria-label="터널링 기준 거리" onChange={(event) => setDepthFt(Number(event.target.value))} />
      <output>{depthFt.toFixed(1)} ft · {(depthFt * FEET_TO_M).toFixed(2)} m</output></label>
    <button onClick={() => setDepthFt(DEFAULT_DEPTH_FT)} disabled={depthFt === DEFAULT_DEPTH_FT}>23.8 ft로 되돌리기</button>
    <p className="footnote">홈플레이트 뒤 끝에서 잰 거리입니다. 23.8 ft는 비교를 위한 기본값이며 모든 타자의 판단 지점을 뜻하지 않습니다.</p>
  </Panel>;
}

function PitchChooser({ rows, chosen, toggle, single, league }) {
  const [page, setPage] = useState(0);
  const size = 8;
  const last = Math.max(0, Math.ceil(rows.length / size) - 1);
  const current = Math.min(page, last);
  return <Panel title={single ? "재생할 투구" : "비교할 투구"} note={single ? "하나를 고르세요." : `2~4개를 고르세요. 현재 ${chosen.length}개`}>
    <Table headers={["선택", "날짜", "상대", "이닝", "카운트", "구종", "구속 km/h", "결과"]}>
      {rows.slice(current * size, (current + 1) * size).map((p) => {
        const active = chosen.includes(p.id);
        return <tr key={p.id}>
          <td><input type={single ? "radio" : "checkbox"} name="lab-pitch" checked={active} aria-label={`${p.date} ${p.name} ${fixed(p.velocity)}km/h 선택`}
            disabled={!single && !active && chosen.length >= 4} onChange={() => toggle(p.id)} /></td>
          <td>{p.date}</td><td>{teamLabel(league, p.opponent)}</td><td>{p.inning}회</td><td>{countOf(p) ?? "—"}</td>
          <td><span className="pitch-chip"><i style={{ background: pitchColor(p.type) }} />{p.name}</span></td>
          <td>{fixed(p.velocity)}</td><td>{outcomeNames[p.outcome] ?? p.outcome}</td></tr>;
      })}
    </Table>
    <Pager page={current} size={size} count={rows.length} hasNext={current < last} onChange={setPage} />
  </Panel>;
}

function Details({ groups, items, plane, depth }) {
  const pairs = useMemo(() => items.flatMap((a, i) => items.slice(i + 1).map((b) => [a, b])), [items]);
  const curve = useMemo(() => ({
    data: pairs.map(([a, b], i) => {
      const points = separationCurve(a, b, plane);
      return { type: "scatter", mode: "lines", name: `${a.label} / ${b.label}`, x: points.map((p) => p.depth / FEET_TO_M), y: points.map((p) => p.gap),
        line: { width: 2.5, color: ["#2a5485", "#b43a32", "#3f7a55", "#7a63ad", "#a3742a", "#162235"][i], dash: ["solid", "dash", "dot", "dashdot", "longdash", "longdashdot"][i] },
        hovertemplate: "플레이트까지 %{x:.1f} ft<br>간격 %{y:.1f} cm<extra>%{fullData.name}</extra>" };
    }),
    layout: { ...axes("홈플레이트까지 거리 (ft)", "두 공의 간격 (cm)"), xaxis: { ...axes("홈플레이트까지 거리 (ft)", "").xaxis, autorange: "reversed" },
      showlegend: true, legend: { orientation: "h", y: -0.32 },
      shapes: [{ type: "line", x0: depth / FEET_TO_M, x1: depth / FEET_TO_M, yref: "paper", y0: 0, y1: 1, line: { color: "#8f2b24", dash: "dot", width: 1.5 } }],
      annotations: [{ x: depth / FEET_TO_M, yref: "paper", y: 1, text: "기준 거리", showarrow: false, xanchor: "left", xshift: 5, font: { color: "#8f2b24", size: 11 } }] },
  }), [pairs, plane, depth]);
  const scatter = (pick, label) => groups.map((g, i) => {
    const points = g.rows.map(pick).filter(Boolean);
    return { type: "scatter", mode: "markers", name: g.name, x: points.map((p) => p[0]), y: points.map((p) => p[1]),
      marker: { color: pitchColor(g.type), symbol: pitchSymbol(i), size: 8, opacity: .75, line: { color: "#ffffff", width: 1 } },
      hovertemplate: `${label} 좌우 %{x:.1f} cm<br>높이 %{y:.1f} cm<extra>${g.name}</extra>` };
  });
  const release = useMemo(() => ({ data: scatter((p) => p.release, "릴리스"), layout: { ...axes("좌우 (cm)", "높이 (cm)"), showlegend: true } }), [groups]); // eslint-disable-line react-hooks/exhaustive-deps
  const plate = useMemo(() => ({ data: scatter((p) => p.plate, "플레이트"), layout: { ...axes("좌우 (cm)", "높이 (cm)"), showlegend: true,
    shapes: [{ type: "rect", x0: -21.59, x1: 21.59, y0: 46, y1: 107, line: { color: "#1e3f68", width: 2 } }] } }), [groups]); // eslint-disable-line react-hooks/exhaustive-deps
  return <div className="dashboard-grid">
    <Panel title="거리에 따른 두 공의 간격" className="span-12" note="같은 거리에서 잰 간격입니다. 왼쪽이 릴리스, 오른쪽이 홈플레이트입니다.">
      {pairs.length ? <Plot label="거리별 궤적 간격" {...curve} /> : <p className="state">비교할 투구가 2개 이상 필요합니다.</p>}
    </Panel>
    <Panel title="릴리스 포인트 분포" className="span-6" note="포수가 본 방향"><Plot label="구종별 릴리스 포인트" {...release} /></Panel>
    <Panel title="플레이트 도착 위치" className="span-6" note="포수가 본 방향 · 상자는 고정 참고 존"><Plot label="구종별 플레이트 도착 위치" {...plate} /></Panel>
    <Panel title="구종별 비교" className="span-12" note="현재 필터를 통과하고 3D 복원이 가능한 투구">
      <Table headers={["구종", "투구", "평균 구속", "최고 구속", "비행 시간 중앙값", "릴리스 좌우", "릴리스 높이", "기준 거리 높이", "플레이트 높이"]}>
        {groups.map((g) => {
          const path = { path: g.path }, start = startOf(path), gate = stateAt(path, depth), end = stateAt(path, plane);
          return <tr key={g.type}><td><span className="pitch-chip"><i style={{ background: pitchColor(g.type) }} />{g.name}</span></td>
            <td>{n(g.rows.length)}</td><td>{fixed(g.velocity)} km/h</td><td>{fixed(g.max)} km/h</td><td>{fixed(g.path.points.at(-1).t * 1000, 0)} ms</td>
            <td>{fixed(start.x * 100)} cm</td><td>{fixed(start.z * 100)} cm</td><td>{gate ? `${fixed(gate.z * 100)} cm` : "N/A"}</td><td>{fixed(end.z * 100)} cm</td></tr>;
        })}
      </Table>
    </Panel>
  </div>;
}

function Lab({ data, league, pitcher }) {
  const [filters, setFilters] = useState(emptyFilters);
  const [hidden, setHidden] = useState([]);
  const [mode, setMode] = useState("type");
  const [chosen, setChosen] = useState([]);
  const [pairIds, setPairIds] = useState([]);
  const [depthFt, setDepthFt] = useState(DEFAULT_DEPTH_FT);
  const [sync, setSync] = useState("real");
  const depth = depthFt * FEET_TO_M;
  const plane = data.plane_m;
  const all = useMemo(() => data.groups.flatMap((g) => g.pitches.map((p) => ({ ...p, name: g.name }))), [data]);
  const matching = useMemo(() => all.filter((p) => (!filters.date || p.date === filters.date) && (!filters.opponent || p.opponent === filters.opponent)
    && (!filters.side || p.batter_side === filters.side) && (!filters.count || countOf(p) === filters.count)
    && (!filters.inning || String(p.inning) === filters.inning) && (!filters.outcome || p.outcome === filters.outcome)), [all, filters]);
  const available = useMemo(() => data.groups.map((g) => ({ ...g, matched: matching.filter((p) => p.type === g.type).length })), [data, matching]);
  // The four most used types start on; more can be swapped in.
  const shown = useMemo(() => available.filter((g) => g.matched && !hidden.includes(g.type)).slice(0, 4).map((g) => g.type), [available, hidden]);
  const rows = useMemo(() => matching.filter((p) => shown.includes(p.type)), [matching, shown]);
  const groups = useMemo(() => shown.map((type) => {
    const own = rows.filter((p) => p.type === type);
    const speeds = own.map((p) => p.velocity).filter(Number.isFinite);
    return { type, name: own[0].name, rows: own, velocity: average(speeds), max: speeds.length ? Math.max(...speeds) : null, path: representative(own.map((p) => p.arc), plane) };
  }), [rows, shown, plane]);
  const picked = useMemo(() => {
    const valid = chosen.map((id) => rows.find((p) => p.id === id)).filter(Boolean);
    if (mode === "single") return valid.slice(0, 1).concat(valid.length ? [] : rows.slice(0, 1));
    return valid.length ? valid : groups.slice(0, 2).map((g) => g.rows[0]);
  }, [chosen, rows, groups, mode]);
  const items = useMemo(() => {
    if (mode === "pitch" || mode === "single") return picked.map((p, i) => ({ ...p, count: 1,
      // Two pitches of one type need different colours, so individual mode colours by selection.
      color: new Set(picked.map((q) => q.type)).size === picked.length ? pitchColor(p.type) : pitchShades[i], label: `${p.name} ${fixed(p.velocity)}km/h #${p.id}` }));
    return groups.map((g) => ({ id: g.type, type: g.type, color: pitchColor(g.type), label: `${g.name} 대표`, path: g.path, velocity: g.velocity, count: g.rows.length }));
  }, [mode, picked, groups]);
  const tracks = useMemo(() => [...items.map((item) => toTrack(item, plane)),
    ...(mode === "spread" ? groups.flatMap((g) => g.rows.filter((_, i) => i % Math.ceil(g.rows.length / FAINT_LIMIT) === 0)
      .map((p) => ({ ...toTrack(p, plane, 16), color: pitchColor(p.type), faint: true, id: `f${p.id}` }))) : [])], [items, groups, mode, plane]);
  const first = items.find((item) => String(item.id) === String(pairIds[0])) ?? items[0];
  const second = items.find((item) => String(item.id) === String(pairIds[1]) && item !== first) ?? items.find((item) => item !== first);
  const result = first && second ? compare(first, second, plane, depth) : null;
  const toggle = useCallback((id) => setChosen((old) => {
    if (mode === "single") return [id];
    const base = old.length ? old : picked.map((p) => p.id);
    return base.includes(id) ? base.filter((value) => value !== id) : [...base, id].slice(0, 4);
  }), [mode, picked]);
  return <>
    <div className="lab-bar">
      <div className="segmented" role="group" aria-label="비교 방식">{modes.map(([key, label]) => <button key={key} aria-pressed={mode === key} onClick={() => setMode(key)}>{label}</button>)}</div>
      <div className="type-toggles" role="group" aria-label="구종 표시">{available.map((g) => <button key={g.type} aria-pressed={shown.includes(g.type)} disabled={!g.matched || (!shown.includes(g.type) && shown.length >= 4)}
        onClick={() => setHidden(shown.includes(g.type) ? [...hidden, g.type] : hidden.filter((type) => type !== g.type))}>
        <i style={{ background: pitchColor(g.type) }} />{g.name} {n(g.matched)}</button>)}</div>
    </div>
    <Filters rows={all} change={setFilters} {...{ filters, league }} />
    {!items.length ? <p className="state" role="status">이 조건을 통과한 투구가 없습니다. 필터를 줄이거나 구종을 켜 주세요.</p> : <>
      <div className="lab-layout">
        <Panel title={mode === "single" ? "투구 재생" : "투구 비교"} note={{
          type: "구종별 중앙값으로 만든 대표 궤적입니다. 실제로 던진 한 투구가 아닙니다.", pitch: "선택한 실제 투구를 함께 재생합니다.",
          spread: `옅은 선은 실제 투구(구종마다 최대 ${FAINT_LIMIT}개), 굵은 선은 중앙값 대표 궤적입니다.`, single: "선택한 실제 투구 하나를 재생합니다." }[mode]}
          action={mode !== "single" && <div className="segmented" role="group" aria-label="시간 맞춤">
            <button aria-pressed={sync === "real"} onClick={() => setSync("real")}>실제 시간</button>
            <button aria-pressed={sync === "progress"} onClick={() => setSync("progress")}>같은 진행률</button></div>}>
          <FlightPlayer key={mode} lab tracks={tracks} sync={sync} marker={mode === "single" ? null : depth} />
        </Panel>
        {mode === "single" ? <Panel title="투구 정보" className="lab-metrics"><dl className="lab-values">
          {[["구종", picked[0].name], ["구속", `${fixed(picked[0].velocity)} km/h`], ["비행 시간", `${fixed(tracks[0].duration * 1000, 0)} ms`], ["경기", picked[0].date],
            ["상대", teamLabel(league, picked[0].opponent)], ["볼카운트", countOf(picked[0]) ?? "N/A"], ["결과", outcomeNames[picked[0].outcome]]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}
        </dl></Panel> : <MetricPanel {...{ items, result, depthFt, setDepthFt, mode }} pair={[first, second]} setPair={setPairIds} />}
      </div>
      {(mode === "pitch" || mode === "single") && <PitchChooser {...{ rows, toggle, league }} chosen={picked.map((p) => p.id)} single={mode === "single"} />}
      <Details {...{ groups, plane, depth }} items={mode === "single" ? [] : items} />
    </>}
    <p className="footnote">{pitcher.player_name}: 복원 가능한 투구 {n(all.length)}구, 벡터가 없어 제외한 투구 {n(data.excluded)}구. 가속도에는 중력이 이미 포함되어 있어 따로 더하지 않습니다.</p>
  </>;
}

export default function PitchLab({ league, season, params, setFilters, link }) {
  const scope = import.meta.env.VITE_DATA_MODE === "snapshot" ? "COLLEGE" : league;
  return <>
    <Heading title="Pitch Lab">같은 투수의 투구를 겹쳐 터널링을 비교하세요</Heading>
    <PublicScopeNote {...{ league, link }} path="/pitch-lab" />
    <PitcherPicker {...{ league, season, params, setFilters }}>{({ pitcher, season: year }) =>
      <Loader key={`${year}:${pitcher.player_id}`} {...{ league, scope, pitcher, year }} />}</PitcherPicker>
  </>;
}

function Loader({ league, scope, pitcher, year }) {
  const request = useRequest(`tunnel:${league}:${year}:${pitcher.player_id}`, (signal) => loadTunneling({ league, season: year, player: pitcher.player_id }, signal));
  return <Result request={request}>{(data) => data.groups.length ? <Lab {...{ data, pitcher }} league={scope} /> : <p className="state">{data.reason}</p>}</Result>;
}
