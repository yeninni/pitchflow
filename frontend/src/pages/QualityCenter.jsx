import { useMemo, useState } from "react";
import { loadQuality } from "../api/analysis.js";
import { Plot, axes, mint } from "../components/Plot.jsx";
import { Heading, Metrics, Pager, Panel, Result, Select, Table, n, teamLabel, useRequest } from "../components/shared.jsx";
import { fixed } from "./lab/names.js";

const dimensions = { completeness: "완전성", uniqueness: "유일성", validity: "유효성", consistency: "일관성", freshness: "최신성" };
const statuses = { pass: ["통과", "ok", "✓"], warn: ["주의", "warn", "!"], fail: ["실패", "bad", "✕"], not_applicable: ["검사 대상 없음", "mute", "–"] };
const stages = { success: ["성공", "ok", "✓"], failed: ["실패", "bad", "✕"], recorded: ["집계 기록", "warn", "•"], unrecorded: ["기록 없음", "mute", "–"] };
const Tag = ({ of, value }) => <span className={`tag ${of[value][1]}`}><span aria-hidden="true">{of[value][2]}</span> {of[value][0]}</span>;
const when = (value) => value ? `${new Date(value).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" })} (한국)` : "기록 없음";
const count = (value) => value == null ? "N/A" : n(value);

function Pipeline({ items }) {
  const [open, setOpen] = useState("validation");
  const chosen = items.find((s) => s.stage === open) ?? items[0];
  return <Panel title="ETL 파이프라인" note="단계를 누르면 실행 기록이 나옵니다. 기록이 없는 단계를 성공으로 표시하지 않습니다.">
    <ol className="stage-chain">{items.map((s) => <li key={s.stage}><button aria-pressed={chosen.stage === s.stage} onClick={() => setOpen(s.stage)}><strong>{s.label}</strong><Tag of={stages} value={s.status} /></button></li>)}</ol>
    <dl className="stage-detail" aria-live="polite">{[["단계", chosen.label], ["시작", when(chosen.started_at)], ["종료", when(chosen.ended_at)], ["소요 시간", chosen.duration_seconds == null ? "기록 없음" : `${fixed(chosen.duration_seconds, 3)}초`],
      ["입력", count(chosen.input_count)], ["출력", count(chosen.output_count)], ["내용", chosen.detail ?? "—"], ["오류", chosen.error ?? "없음"]].map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{chosen.status === "unrecorded" && k === "오류" ? "기록 없음" : v}</dd></div>)}</dl></Panel>;
}

function Rules({ quality }) {
  const [query, setQuery] = useState(""), [dimension, setDimension] = useState(""), [status, setStatus] = useState(""), [sort, setSort] = useState("rule_id"), [page, setPage] = useState(0), [open, setOpen] = useState(null);
  const size = 8;
  const text = query.trim().toLowerCase();
  const order = ["fail", "warn", "pass", "not_applicable"];
  const rows = quality.results.filter((r) => (!dimension || r.dimension === dimension) && (!status || r.status === status) && `${r.rule_id} ${r.name} ${r.target}`.toLowerCase().includes(text))
    .sort((a, b) => sort === "failed" ? b.failed - a.failed : sort === "rate" ? (b.failure_pct ?? -1) - (a.failure_pct ?? -1) : sort === "status" ? order.indexOf(a.status) - order.indexOf(b.status) : 0);
  const change = (set) => (value) => { set(value); setPage(0); };
  const rule = quality.results.find((r) => r.rule_id === open);
  const issues = quality.issues.filter((i) => i.rule_id === open);
  return <Panel title="검증 규칙" note={`${n(rows.length)}개 규칙`} className="quality-rules">
    <div className="filters"><label className="field"><span>규칙 검색</span><input type="search" value={query} placeholder="ID, 항목, 테이블" onChange={(e) => change(setQuery)(e.target.value)} /></label>
      <Select label="영역" value={dimension} onChange={change(setDimension)}><option value="">전체</option>{Object.entries(dimensions).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      <Select label="상태" value={status} onChange={change(setStatus)}><option value="">전체</option>{Object.entries(statuses).map(([k, [v]]) => <option key={k} value={k}>{v}</option>)}</Select>
      <Select label="정렬" value={sort} onChange={change(setSort)}><option value="rule_id">규칙 ID</option><option value="failed">실패 건수</option><option value="rate">실패율</option><option value="status">상태</option></Select></div>
    {rows.length ? <Table headers={["ID", "검증 항목", "대상", "검사", "실패", "실패율", "심각도", "실행 시각", "상태", "상세"]}>{rows.slice(page * size, (page + 1) * size).map((r) => <tr key={r.rule_id}><td><code>{r.rule_id}</code></td><td>{r.name}</td><td><code>{r.target}</code></td>
      <td>{n(r.checked)}</td><td>{n(r.failed)}</td><td>{r.failure_pct == null ? "N/A" : `${r.failure_pct.toFixed(3)}%`}</td><td>{r.severity === "error" ? "오류" : "경고"}</td><td>{when(r.executed_at)}</td><td><Tag of={statuses} value={r.status} /></td>
      <td><button aria-expanded={open === r.rule_id} onClick={() => setOpen(open === r.rule_id ? null : r.rule_id)}>{open === r.rule_id ? "닫기" : "보기"}</button></td></tr>)}</Table> : <p className="state">조건에 맞는 규칙이 없습니다.</p>}
    <Pager page={page} size={size} count={rows.length} hasNext={(page + 1) * size < rows.length} onChange={setPage} />
    {rule && <section className="rule-detail" aria-label="규칙 상세"><h3>{rule.rule_id} {rule.name}</h3><dl className="stage-detail"><div><dt>실패가 뜻하는 것</dt><dd>{rule.cause}</dd></div><div><dt>처리 방식</dt><dd>{rule.action}</dd></div></dl>
      {issues.length ? <Table headers={["경기일", "경기 / 타석 / 투구"]}>{issues.map((i) => <tr key={i.record_key}><td>{i.game_date}</td><td><code>{i.record_key}</code></td></tr>)}</Table>
        : <p className="footnote">{rule.failed ? "실패 행 목록은 이 공개 자료에 포함하지 않습니다." : "실패한 행이 없습니다."}</p>}</section>}</Panel>;
}

function Charts({ quality, league }) {
  const bars = (rows, x, y, label, colors = mint) => ({ data: [{ type: "bar", x: rows.map(x), y: rows.map(y), marker: { color: colors, cornerradius: 4 }, hovertemplate: "%{x}<br>%{y:,}<extra></extra>" }], layout: { ...axes("", label), xaxis: { type: "category", automargin: true } } });
  const charts = useMemo(() => ({
    seasons: bars(quality.seasons, (r) => String(r.label), (r) => r.pitches, "투구"), months: bars(quality.months, (r) => r.label, (r) => r.pitches, "투구"),
    teams: bars(quality.teams, (r) => teamLabel(league, r.label), (r) => r.pitches, "투구"), missing: { data: [{ type: "bar", orientation: "h", y: quality.missing.map((m) => m.label), x: quality.missing.map((m) => m.rate), customdata: quality.missing.map((m) => m.missing), marker: { color: mint, cornerradius: 4 }, hovertemplate: "%{y} %{x:.3f}% · %{customdata:,}건<extra></extra>" }], layout: { ...axes("결측률 (%)", "") } },
    failures: bars(quality.results.filter((r) => r.failed), (r) => `${r.rule_id} ${r.name}`, (r) => r.failed, "실패 건수", "#b43a32"),
    history: { data: [{ type: "scatter", mode: "lines+markers", x: quality.history.map((h) => when(h.executed_at)), y: quality.history.map((h) => h.overall), line: { color: mint, width: 2.5 }, marker: { size: 10 } }], layout: { ...axes("", "종합 품질률 (%)"), xaxis: { type: "category", automargin: true } } },
    anomalies: { data: [{ type: "heatmap", x: quality.anomalies.games.map((g) => g.label), y: quality.anomalies.rules, z: quality.anomalies.rules.map((_, i) => quality.anomalies.games.map((g) => g.values[i])), xgap: 2, ygap: 2, colorscale: [[0, "#edf2f8"], [1, "#1e3f68"]], colorbar: { thickness: 10, title: { text: "실패" } }, hovertemplate: "%{x}<br>%{y} 실패 %{z}건<extra></extra>" }], layout: { ...axes("", ""), xaxis: { type: "category", automargin: true, tickangle: -50, tickfont: { size: 10 } }, yaxis: { type: "category", automargin: true } } },
  }), [quality, league]);
  const t = quality.totals;
  return <div className="dashboard-grid">
    <Panel title="시즌별 투구 수" className="span-6"><Plot label="시즌별 투구 수" {...charts.seasons} /></Panel>
    <Panel title="컬럼별 결측률" className="span-6" note={`분모 ${n(t.pitches)}구`}><Plot label="컬럼별 결측률" {...charts.missing} /></Panel>
    {quality.months.length > 0 && <Panel title="월별 투구 수" className="span-6"><Plot label="월별 투구 수" {...charts.months} /></Panel>}
    {quality.teams.length > 0 && <Panel title="팀별 투구 수" className="span-6" note="수비 팀 기준"><Plot label="팀별 투구 수" {...charts.teams} /></Panel>}
    <Panel title="규칙별 실패 건수" className="span-6">{quality.results.some((r) => r.failed) ? <Plot label="규칙별 실패 건수" {...charts.failures} /> : <p className="state">실행한 규칙에서 실패가 없습니다.</p>}</Panel>
    <Panel title="원천과 적재 건수" className="span-6" note="원천 투구 행과 저장된 투구 행"><Table headers={["구분", "건수"]}>{[["원천 투구", t.source], ["저장된 투구", t.loaded], ["차이", t.source == null ? null : t.source - t.loaded], ["운동 벡터 제공", t.vectors ?? t.reconstructable]].map(([k, v]) => <tr key={k}><td>{k}</td><td>{count(v)}</td></tr>)}</Table></Panel>
    {quality.anomalies.games.length > 0 && quality.anomalies.rules.length > 0 && <Panel title="경기별 이상 데이터" className="span-12" note="규칙에 걸린 행이 많은 경기부터 최대 30경기를 날짜순으로 표시합니다."><Plot className="anomaly-map" label="경기별 이상 데이터 히트맵" {...charts.anomalies} /></Panel>}
    <Panel title="검증 이력" className="span-12" note={`${n(quality.history.length)}회 기록`}>{quality.history.length > 1 ? <Plot label="종합 품질률 이력" {...charts.history} /> : <Table headers={["실행 시각", "검사", "실패", "종합 품질률"]}>{quality.history.map((h) => <tr key={h.executed_at}><td>{when(h.executed_at)}</td><td>{n(h.checked)}</td><td>{n(h.failed)}</td><td>{fixed(h.overall, 2)}%</td></tr>)}</Table>}</Panel>
  </div>;
}

function Center({ quality, league }) {
  const t = quality.totals;
  return <><p className="scope-note" role="note"><strong>{quality.scope === "recorded" ? "과거 집계 기록" : "규칙 실행 결과"}</strong> {quality.note} 기준 시각은 {when(quality.executed_at)}입니다.</p>
    <Metrics values={[["종합 품질률", quality.overall == null ? "N/A" : `${quality.overall.toFixed(2)}%`, "검사한 규칙만 반영"], ["경기", count(t.games), t.first_date ? `${t.first_date} ~ ${t.last_date}` : league], ["투구", count(t.pitches), "저장된 행"], ["선수", count(t.players), t.players == null ? "이 기록에 없음" : `투수 ${count(t.pitchers)}명`],
      ["3D 복원 가능", t.reconstructable_pct == null ? "N/A" : `${t.reconstructable_pct.toFixed(2)}%`, t.reconstructable == null ? "이 기록에 없음" : `${n(t.reconstructable)}구`], ["실행한 규칙", n(quality.results.filter((r) => r.checked).length), `전체 ${n(quality.results.length)}개`],
      ["주의", n(quality.results.filter((r) => r.status === "warn").length), "경고 등급 규칙"], ["실패", n(quality.results.filter((r) => r.status === "fail").length), "오류 등급 규칙"]]} />
    <Pipeline items={quality.pipeline} />
    <Panel title="영역별 품질률" note={quality.method}><div className="coverage quality-dimensions">{Object.entries(dimensions).map(([k, label]) => { const v = quality.dimensions[k]; return <div key={k}><div><span>{label}</span><strong>{v == null ? "N/A" : `${v.toFixed(2)}%`}</strong></div><div className="bar-track"><i style={{ width: `${v ?? 0}%` }} /></div><small>{v == null ? "검사 대상 없음" : `규칙 ${quality.results.filter((r) => r.dimension === k && r.checked).length}개`}</small></div>; })}</div></Panel>
    <Rules quality={quality} /><Charts {...{ quality, league }} /></>;
}

export default function QualityCenter({ league, link }) {
  const request = useRequest(`quality:${league}`, (signal) => loadQuality(league, signal));
  return <><Heading title="Data Quality">수집한 투구 데이터를 규칙으로 검사한 결과입니다</Heading>
    <Result request={request}>{(quality) => <Center key={league} {...{ quality, league }} />}</Result>
    <p className="footnote"><a href={link("/data")}>Data Engineering에서 적재 이력 보기</a></p></>;
}
