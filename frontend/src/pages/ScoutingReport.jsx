import { useMemo, useState } from "react";
import { loadReport } from "../api/analysis.js";
import { PitcherPicker, PublicScopeNote } from "../components/PitcherPicker.jsx";
import PlayerSilhouette from "../components/PlayerSilhouette.jsx";
import { Plot, axes, mint } from "../components/Plot.jsx";
import { ZoneMap } from "../components/ZoneMap.jsx";
import { Heading, Panel, Result, Table, n, pitchColor, pitchSymbol, teamLabel, useRequest } from "../components/shared.jsx";
import { fixed, outcomeColors, outcomeNames } from "./lab/names.js";

const show = (kpi) => kpi.value == null ? "N/A" : kpi.key === "batting_avg" ? kpi.value.toFixed(3) : kpi.key === "pitch_types" ? kpi.value : kpi.value.toFixed(1);
const Chip = ({ type, children }) => <span className="pitch-chip"><i style={{ background: pitchColor(type) }} />{children}</span>;
const LOW = "표본 부족";

function Kpis({ items }) {
  return <dl className="metrics report-kpis">{items.map((k) => <div key={k.key} className="metric" data-kpi={k.key}>
    <dt>{k.label}</dt><dd>{show(k)}{k.value != null && k.unit && <small>{k.unit}</small>}</dd>
    <p>{k.numerator != null ? `${n(k.numerator)} / ${n(k.denominator)}` : `표본 ${n(k.denominator)}`}</p>
    <details><summary>계산식</summary><p>{k.formula}</p>{k.note && <p>{k.note}</p>}</details>
  </div>)}</dl>;
}

function TypeCharts({ report }) {
  const { types, velocity, movement, trend } = report;
  const donut = useMemo(() => ({
    data: [{ type: "pie", hole: .58, sort: false, direction: "clockwise", labels: types.map((t) => t.name), values: types.map((t) => t.count),
      marker: { colors: types.map((t) => pitchColor(t.type)), line: { color: "#ffffff", width: 2 } }, textinfo: "none", hovertemplate: "%{label} %{value}구 · %{percent}<extra></extra>" }],
    layout: { showlegend: false, margin: { l: 6, r: 6, t: 6, b: 6 } } }), [types]);
  const spread = useMemo(() => {
    const all = Object.values(velocity).flat();
    const low = Math.floor(Math.min(...all) / 2) * 2;
    return { data: types.map((t) => ({ type: "histogram", name: t.name, x: velocity[t.type], xbins: { start: low, end: Math.max(...all) + 2, size: 2 },
      marker: { color: pitchColor(t.type), line: { color: "#ffffff", width: 1 } }, hovertemplate: `%{x} km/h · %{y}구<extra>${t.name}</extra>` })),
    layout: { ...axes("구속 (km/h)", "투구"), barmode: "stack", showlegend: types.length > 1 } };
  }, [types, velocity]);
  const box = useMemo(() => ({ data: types.map((t) => ({ type: "box", name: t.name, x: velocity[t.type], orientation: "h", boxpoints: velocity[t.type].length < 60 ? "all" : false, jitter: .4, pointpos: 0,
    marker: { color: pitchColor(t.type), size: 5, opacity: .6 }, line: { width: 2 } })), layout: { ...axes("구속 (km/h)", ""), showlegend: false } }), [types, velocity]);
  const move = useMemo(() => ({ data: types.map((t, i) => {
    const own = movement.filter((m) => m[2] === t.type);
    return { type: "scatter", mode: "markers", name: t.name, x: own.map((m) => m[0]), y: own.map((m) => m[1]),
      marker: { color: pitchColor(t.type), symbol: pitchSymbol(i), size: 8, opacity: .75, line: { color: "#ffffff", width: 1 } }, hovertemplate: "좌우 %{x:.1f} cm · 상하 %{y:.1f} cm<extra>%{fullData.name}</extra>" };
  }), layout: { ...axes("좌우 무브먼트 (cm)", "상하 무브먼트 (cm)"), showlegend: true } }), [types, movement]);
  const line = useMemo(() => ({ data: [{ type: "scatter", mode: "lines+markers", x: trend.map((t) => `${t.date} #${t.game}`), y: trend.map((t) => t.fastball_velocity), customdata: trend.map((t) => t.count),
    line: { color: mint, width: 2.5 }, marker: { size: 9 }, hovertemplate: "%{x}<br>%{y:.1f} km/h · 직구 %{customdata}구<extra></extra>" }], layout: { ...axes("", "직구 평균 구속 (km/h)"), xaxis: { type: "category", automargin: true } } }), [trend]);
  return <div className="dashboard-grid">
    <Panel title="구종 구성" className="span-5" note="전체 투구 대비 비율">
      <div className="donut-layout"><Plot className="donut" label="구종 구성 비율" {...donut} />
        <ul className="legend">{types.map((t) => <li key={t.type}><Chip type={t.type}>{t.name}</Chip><strong>{fixed(t.usage_pct)}%</strong></li>)}</ul></div></Panel>
    <Panel title="구속 분포" className="span-7" note="2km/h 구간"><Plot label="구종별 구속 분포" {...spread} /></Panel>
    <Panel title="구종별 구속 범위" className="span-6" note="상자는 가운데 50%, 선은 중앙값"><Plot label="구종별 구속 상자 그림" {...box} /></Panel>
    <Panel title="무브먼트" className="span-6" note="포수가 본 방향 · 플레이트 앞 40 ft 구간 · 중력 제외">
      {movement.length ? <Plot label="구종별 무브먼트" {...move} /> : <p className="state">무브먼트를 계산할 운동 벡터가 없습니다.</p>}</Panel>
    <Panel title="경기별 직구 평균 구속" className="span-12" note={`${report.season} 시즌 · 직구 구속이 측정된 경기`}>
      {trend.length > 1 ? <Plot label="경기별 직구 평균 구속" {...line} /> : <p className="state">직구가 측정된 경기가 1경기여서 추이를 그리지 않습니다.</p>}</Panel>
    <Panel title="구종별 상세" className="span-12" note={`${report.thresholds.type}구 미만은 표본 부족으로 표시합니다.`}>
      <Table headers={["구종", "투구", "구사율", "평균 구속", "최고 구속", "표준편차", "스트라이크", "헛스윙률", "존 투구율", "좌우 / 상하 무브먼트", "표본"]}>
        {types.map((t) => <tr key={t.type}><td><Chip type={t.type}>{t.name}</Chip></td><td>{n(t.count)}</td><td>{fixed(t.usage_pct)}%</td><td>{fixed(t.avg_velocity)}</td><td>{fixed(t.max_velocity)}</td>
          <td>{fixed(t.sd_velocity)}</td><td>{fixed(t.strike_pct)}{t.strike_pct != null && "%"}</td><td>{fixed(t.whiff_pct)}{t.whiff_pct != null && "%"} <small>({t.whiffs}/{t.swings})</small></td>
          <td>{fixed(t.zone_pct)}{t.zone_pct != null && "%"}</td><td>{t.movement_x == null ? "N/A" : `${fixed(t.movement_x)} / ${fixed(t.movement_z)} cm`}</td><td>{t.low_sample ? <span className="tag warn">{LOW}</span> : "충분"}</td></tr>)}
      </Table>
      <div className="outcome-bars" role="group" aria-label="구종별 투구 결과">{types.map((t) => <div key={t.type}><span>{t.name}</span><div className="stack">
        {Object.keys(outcomeNames).filter((o) => t.outcomes[o]).map((o) => <i key={o} style={{ flexGrow: t.outcomes[o], background: outcomeColors[o] }} title={`${outcomeNames[o]} ${t.outcomes[o]}구`} />)}</div></div>)}</div>
      <ul className="flight-legend">{Object.keys(outcomeNames).filter((o) => types.some((t) => t.outcomes[o])).map((o) => <li key={o}><i style={{ background: outcomeColors[o] }} />{outcomeNames[o]}</li>)}</ul>
    </Panel></div>;
}

function Locations({ report }) {
  const { locations, types } = report;
  const plots = useMemo(() => Object.fromEntries(["whiffs", "hits", "putaways"].map((key) => [key, { data: types.map((t, i) => {
    const own = locations[key].filter((p) => p[2] === t.type);
    return { type: "scatter", mode: "markers", name: t.name, x: own.map((p) => p[0]), y: own.map((p) => p[1]), marker: { color: pitchColor(t.type), symbol: pitchSymbol(i), size: 10, line: { color: "#ffffff", width: 1 } } };
  }).filter((t) => t.x.length), layout: { ...axes("좌우 (cm)", "높이 (cm)"), showlegend: true, xaxis: { ...axes("좌우 (cm)", "").xaxis, range: [-75, 75] }, yaxis: { ...axes("", "높이 (cm)").yaxis, range: [0, 170] },
    shapes: [{ type: "rect", x0: -21.59, x1: 21.59, y0: 46, y1: 107, line: { color: "#b43a32", width: 2 } }] } }])), [locations, types]);
  return <div className="dashboard-grid">
    <Panel title="위치 히트맵" className="span-6" note="빈도와 성과 비율은 따로 골라 보세요."><ZoneMap {...{ locations, types }} /></Panel>
    {[["whiffs", "헛스윙 위치"], ["hits", "안타 허용 위치"], ["putaways", "삼진을 잡은 마지막 공"]].map(([key, title]) => <Panel key={key} title={title} className="span-6" note={`포수가 본 방향 · ${n(locations[key].length)}구`}>
      {locations[key].length ? <Plot label={title} {...plots[key]} /> : <p className="state">기록이 없습니다.</p>}</Panel>)}
    {locations.batter_side_reason && <p className="state span-12">좌타자와 우타자 상대 위치: {locations.batter_side_reason}</p>}</div>;
}

function MixCells({ row, types }) {
  return types.map((t) => { const [count, share] = row.mix?.[t.type] ?? [0, 0];
    return <td key={t.type} className="heat-cell" style={{ background: row.low_sample ? undefined : `rgb(31 98 208 / ${Math.min(.62, share / 130)})` }}>{row.pitches ? `${fixed(share, 0)}%` : "–"}<small> {row.pitches ? count : ""}</small></td>; });
}

function Situations({ report }) {
  const { situations, types } = report;
  const [view, setView] = useState("cases");
  const rows = situations[view].map((r) => ({ ...r, title: r.label ?? r.count ?? `${r.inning}회` }));
  return <Panel title="상황별 구종 선택" note="칸 색이 진할수록 그 상황에서 많이 던진 구종입니다. 작은 숫자는 투구 수입니다."
    action={<div className="segmented" role="group" aria-label="상황 구분">{[["cases", "주요 상황"], ["matrix", "볼카운트"], ["innings", "이닝"]].map(([k, label]) => <button key={k} aria-pressed={view === k} onClick={() => setView(k)}>{label}</button>)}</div>}>
    <Table headers={["상황", "투구", ...types.map((t) => t.name), "표본"]}>{rows.map((r) => <tr key={r.title}><th scope="row">{r.title}</th>
      {r.pitches == null ? <td colSpan={types.length + 2} className="missing">N/A · {r.reason}</td> : <><td>{n(r.pitches)}</td><MixCells row={r} types={types} /><td>{r.low_sample ? <span className="tag warn">{LOW}</span> : "충분"}</td></>}</tr>)}</Table>
  </Panel>;
}

function Performance({ report }) {
  const rows = report.performance.filter((b) => b.pitches);
  const chart = (key, label, unit) => ({ data: [{ type: "scatter", mode: "lines+markers", x: rows.map((r) => r.label), y: rows.map((r) => r[key]), customdata: rows.map((r) => [r.pitches, r.games]),
    line: { color: mint, width: 2.5 }, marker: { size: 9, color: rows.map((r) => r.low_sample ? "#ffffff" : mint), line: { color: mint, width: 2 } }, hovertemplate: `%{x}<br>%{y:.1f}${unit}<br>%{customdata[0]}구 · %{customdata[1]}경기<extra></extra>` }], layout: { ...axes("경기 내 투구 수", label), xaxis: { type: "category" } } });
  const charts = useMemo(() => [["직구 평균 구속", chart("fastball_velocity", "km/h", "km/h")], ["스트라이크 비율", chart("strike_pct", "%", "%")], ["직구 릴리스 흔들림", chart("release_spread_cm", "cm", "cm")]], [report]); // eslint-disable-line react-hooks/exhaustive-deps
  return <><div className="dashboard-grid">{charts.map(([title, plot]) => <Panel key={title} title={title} className="span-4" note="경기마다 1구부터 다시 셉니다.">
    {rows.length > 1 ? <Plot label={`투구 수별 ${title}`} {...plot} /> : <p className="state">한 구간의 투구만 있어 변화를 그리지 않습니다.</p>}</Panel>)}</div>
  <Panel title="투구 수 구간별 기록" note="빈 원과 표본 부족은 20구 미만입니다. 구간마다 등판한 경기가 달라 이 표만으로 피로나 부상을 판단할 수 없습니다.">
    <Table headers={["구간", "투구", "경기", "직구 평균 구속", "스트라이크", "존 투구율", "릴리스 흔들림", ...report.types.map((t) => t.name), "표본"]}>{report.performance.map((b) => <tr key={b.from}><th scope="row">{b.label}</th><td>{n(b.pitches)}</td><td>{n(b.games)}</td>
      <td>{fixed(b.fastball_velocity)}</td><td>{fixed(b.strike_pct)}</td><td>{fixed(b.zone_pct)}</td><td>{fixed(b.release_spread_cm)}</td><MixCells row={b} types={report.types} /><td>{b.low_sample ? <span className="tag warn">{b.pitches ? LOW : "투구 없음"}</span> : "충분"}</td></tr>)}</Table></Panel></>;
}

function PdfButton({ report }) {
  const [state, setState] = useState("idle");
  const [message, setMessage] = useState("");
  const save = async () => {
    setState("busy");
    try {
      const { downloadReport } = await import("../report/pdf.js");
      setMessage(`${await downloadReport(report)} 저장을 시작했습니다.`);
      setState("done");
    } catch (error) { setMessage(`PDF를 만들지 못했습니다. ${error.message}`); setState("failed"); }
  };
  return <div className="pdf-action"><button className="primary" onClick={save} disabled={state === "busy"}>{state === "busy" ? "PDF 만드는 중…" : "PDF 다운로드"}</button>
    {message && <small role="status">{message}</small>}</div>;
}

function Report({ report, league }) {
  const { player } = report;
  const hand = (value) => ({ R: "우", L: "좌", S: "양" })[value];
  const facts = [["팀", player.team.map((t) => teamLabel(league, t)).join(", ")], ["투구손", hand(player.throws) && `${hand(player.throws)}투`], ["타석", hand(player.bats) && `${hand(player.bats)}타`], ["시즌", report.season],
    ["분석 경기", `${n(player.games)}경기`], ["총 투구", `${n(player.pitches)}구`], ["기간", player.period.join(" ~ ")], ["분석 가능 비율", `${fixed(player.analyzable_pct)}%`]].filter(([, value]) => value);
  return <article className="scouting">
    <section className="portfolio-profile report-profile"><PlayerSilhouette role="pitcher" size={88} /><div><h2>{player.name}</h2>
      <dl className="report-facts">{facts.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v}</dd></div>)}</dl></div><PdfButton report={report} /></section>
    <Kpis items={report.kpis} />
    <Panel title="전력분석 요약" note="계산된 수치를 정해진 규칙으로 옮긴 문장입니다. 언어 모델을 쓰지 않습니다.">
      <ul className="report-comments">{report.comments.map((c) => <li key={c.category} data-held={c.held || undefined}><strong>{c.category}</strong><p>{c.text}</p><small>{c.held ? "해석 보류" : `근거 ${n(c.sample)}구`}</small></li>)}</ul></Panel>
    <h2 className="section-title">구종</h2><TypeCharts report={report} />
    <h2 className="section-title">투구 위치</h2><Locations report={report} />
    <h2 className="section-title">상황별 분석</h2><Situations report={report} />
    <h2 className="section-title">투구 수별 변화</h2><Performance report={report} />
    <p className="footnote">출처: {report.source}. 비교 기준은 같은 자료의 {report.season} 시즌 전체 투구 {n(report.league.pitches)}구입니다.</p>
  </article>;
}

export default function ScoutingReport({ league, season, params, setFilters, link }) {
  const scope = import.meta.env.VITE_DATA_MODE === "snapshot" ? "COLLEGE" : league;
  return <><Heading title="Scouting Report">투수 한 명의 전력분석 보고서를 보고 PDF로 저장하세요</Heading>
    <PublicScopeNote {...{ league, link }} path="/scouting" />
    <PitcherPicker {...{ league, season, params, setFilters }}>{({ pitcher, season: year }) => <Loader {...{ league, scope, pitcher, year }} />}</PitcherPicker></>;
}
function Loader({ league, scope, pitcher, year }) {
  const request = useRequest(`report:${league}:${year}:${pitcher.player_id}`, (signal) => loadReport({ league, season: year, player: pitcher.player_id }, signal));
  return <Result request={request}>{(report) => <Report key={`${year}:${pitcher.player_id}`} report={report} league={scope} />}</Result>;
}
