import { useState } from "react";
import { api } from "../api/client.js";
import { Plot, axes, mint } from "../components/Plot.jsx";
import { Heading, Metrics, Panel, Pager, Result, Select, SourceNotes, Table, n, percent, useRequest } from "../components/shared.jsx";
import benchmark from "../measurements/benchmark.json";
import rawCoverage from "../measurements/kbo-raw-coverage.json";

const fields = [["pitch_type", "구종"], ["velocity", "구속"], ["spin", "회전수"], ["plate", "플레이트 위치"],
  ["release", "릴리스/추적 위치"], ["vectors", "속도·가속도 벡터"]];
const statusLabel = { success: "성공", failed: "실패", empty: "빈 결과", running: "실행 중" };
const statusColor = { success: mint, failed: "#b34051", empty: "#6e8498", running: "#a86a22" };
const dateFormat = (value) => value ? new Date(value).toLocaleString("ko-KR", { timeZone: "UTC" }) : "—";

export default function DataEngineering({ league, params, setFilters }) {
  const [profileSeason, setProfileSeason] = useState("2026");
  const start = params.get("start") ?? "";
  const end = params.get("end") ?? "";
  const status = params.get("status") ?? "";
  const page = Math.max(0, Number(params.get("p") || 0)) || 0;
  const runId = params.get("run") ?? "";
  const args = { league, start, end, status };
  const key = JSON.stringify(args);
  const health = useRequest(key, (signal) => api.dataHealth(args, signal));
  const runQuery = useRequest(`${key}:${page}`, (signal) => api.runs({ ...args, limit: 15, offset: page * 15 }, signal));
  const quality = useRequest(runId && `${league}:${runId}`, (signal) => api.quality(runId, { league }, signal));
  const otherLeague = league === "KBO" ? "MLB" : "KBO";
  const other = useRequest(`${otherLeague}:${start}:${end}`, (signal) => api.dataHealth({ league: otherLeague, start, end }, signal));
  return <>
    <Heading eyebrow={`${league} · Data Engineering`} title="Data Engineering">{league} · 수집 출처, 검증 규칙, 적재 이력</Heading>
    <div className="filters">
      <label className="field"><span>시작일</span><input type="date" value={start} onChange={(event) => setFilters({ start: event.target.value, p: "", run: "" })} /></label>
      <label className="field"><span>종료일</span><input type="date" value={end} onChange={(event) => setFilters({ end: event.target.value, p: "", run: "" })} /></label>
      <Select label="실행 상태" value={status} onChange={(value) => setFilters({ status: value, p: "", run: "" })}>
        <option value="">전체 상태</option>{Object.entries(statusLabel).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select>
    </div>
    <Result request={health}>{(data) => {
      const matching = data.runs.filter((row) => !status || row.status === status);
      const sum = (key) => matching.length ? matching.reduce((total, row) => total + (row[key] ?? 0), 0) : null;
      const coverage = [league === "KBO" ? data.coverage : other.data?.coverage, league === "MLB" ? data.coverage : other.data?.coverage]
        .flatMap((items, i) => (items ?? []).map((row) => ({ ...row, name: i ? "MLB" : "KBO" })));
      const last = data.runs.find((row) => row.status === "success")?.last_finished;
      return <>
        <Metrics values={[
          ["수집 행", n(sum("fetched")), "실행 누계 · 재처리 포함"], ["신규 삽입", n(sum("inserted")), "선택 기간의 적재 실행"],
          ["격리 행", n(sum("rejected")), "실행 이력 기준"], ["최근 성공 실행", dateFormat(last), "UTC"],
        ]} />
        <div className="dashboard-grid">
          <Panel title="데이터 리니지" note="출처에서 읽기 전용 화면까지" className="span-12">
            <div className="lineage">{[
              ["01", "Source", data.sources[0]?.source ?? "—"], ["02", "Raw", "검증된 원본 파일"],
              ["03", "Adapter", "리그·출처 키 정규화"], ["04", "Validation", `격리 ${n(sum("rejected"))}행`],
              ["05", "PostgreSQL", `삽입 ${n(sum("inserted"))}행`], ["06", "API", "읽기 전용 분석"],
            ].map(([index, stage, note]) => <div key={stage}><small>{index}</small><strong>{stage}</strong><span>{note}</span></div>)}</div>
            <SourceNotes sources={data.sources} asOf={last} />
          </Panel>
          <Panel title="실행 상태 분포" className="span-5" note="선택 기간 전체 상태">
            {data.runs.length ? <Plot label="실행 상태 분포" data={[{
              type: "pie", hole: 0.66, labels: data.runs.map((row) => statusLabel[row.status] ?? row.status),
              values: data.runs.map((row) => row.count), marker: { colors: data.runs.map((row) => statusColor[row.status]) },
              textinfo: "label+value",
            }]} layout={{ margin: { l: 10, r: 10, t: 12, b: 35 } }} /> : <p className="state">기간 내 실행이 없습니다.</p>}
          </Panel>
          <Panel title="최근 ETL 처리량과 실행 시간" className="span-7" note="현재 페이지의 실제 실행 기록 · 초">
            <Result request={runQuery}>{({ items }) => {
              if (!items.length) return <p className="state">실행 이력이 없습니다.</p>;
              const ordered = [...items].reverse();
              return <Plot label="ETL 실행 처리량과 시간" data={[
                { type: "bar", name: "수집 행", x: ordered.map((r) => String(r.run_id)), y: ordered.map((r) => r.fetched_count), marker: { color: mint } },
                { type: "scatter", name: "시간", mode: "lines+markers", x: ordered.map((r) => String(r.run_id)), y: ordered.map((r) => r.duration_seconds),
                  yaxis: "y2", line: { color: "#ac6921" } },
              ]} layout={{ ...axes("실행 ID", "원본 행"), margin: { l: 55, r: 50, t: 12, b: 49 }, xaxis: { type: "category", title: "실행 ID" },
                yaxis2: { title: "초", overlaying: "y", side: "right", showgrid: false } }} />;
            }}</Result>
          </Panel>
          <Panel title="원본 → 적재 대사" className="span-12" note="출처·일자별 마지막 성공 또는 빈 실행의 합계 · 재처리 중복 제외">
            <Table headers={["출처 / 스키마", "원본", "승인", "비투구 제외", "복제 제거", "격리", "미대사"]}>
              {data.reconciliation.map((row) => <tr key={row.source + row.schema_version}>
                <td>{row.source} · {row.schema_version}</td><td>{n(row.fetched)}</td><td>{n(row.accepted)}</td>
                <td>{n(row.non_pitch)}</td><td>{n(row.duplicate)}</td><td>{n(row.rejected)}</td>
                <td>{n(row.fetched - row.accepted - row.non_pitch - row.duplicate - row.rejected)}</td>
              </tr>)}
            </Table>
          </Panel>
          <Panel title="리그별 필드 가용성" className="span-6" note="제공률 · 실제 투구 행 기준. 결측은 필드 정의와 분리해 해석합니다.">
            <Table headers={["리그 / 출처", "표본", ...fields.map(([, label]) => label)]}>
              {coverage.map((row) => <tr key={row.name + row.source}><td>{row.name} · {row.source}</td><td>{n(row.sample_count)}</td>
                {fields.map(([key]) => <td key={key}>{row[key] ? percent(row[key], row.sample_count) : "N/A"}</td>)}</tr>)}
            </Table>
            {other.error && <p className="state">비교 리그 가용성을 불러오지 못했습니다.</p>}
          </Panel>
          {league === "KBO" && <Panel title="KBO 원본 컬럼별 결측률" className="span-12"
            note="고정 Parquet v0 · 전체 원본 시즌 · 현재 실행 필터와 독립"
            action={<Select label="원본 시즌" value={profileSeason} onChange={setProfileSeason}>
              {Object.keys(rawCoverage).reverse().map((year) => <option key={year}>{year}</option>)}
            </Select>}>
            <details><summary>48개 컬럼 펼치기</summary>
              <Table headers={["원본 컬럼", "Arrow 자료형", "원본 표본", "결측 행", "결측률"]}>
                {Object.entries(rawCoverage[profileSeason].fields).map(([name, field]) => <tr key={name}>
                  <td>{name}</td><td>{field.type}</td><td>{n(rawCoverage[profileSeason].rows)}</td>
                  <td>{n(field.missing)}</td><td>{percent(field.missing, rawCoverage[profileSeason].rows, 3)}</td>
                </tr>)}
              </Table>
            </details>
          </Panel>}
          <Panel title="품질 규칙" className="span-6" note="실행별 평가 합계 · 실패와 경고를 함께 표시">
            {data.quality.length ? <Table headers={["규칙", "구분", "평가", "표시 건수"]}>
              {data.quality.map((row) => <tr key={row.rule_name + row.severity}>
                <td>{row.rule_name}</td><td>{row.severity}</td><td>{n(row.checked)}</td><td>{n(row.flagged)}</td>
              </tr>)}</Table> : <p className="state">기록된 품질 검사가 없습니다.</p>}
          </Panel>
          <Panel title="실행 이력" className="span-12" note="실행 ID를 선택하면 해당 실행의 품질 검사를 엽니다.">
            <Result request={runQuery}>{({ items }) => <>
              <Table headers={["실행 ID", "날짜 / 출처", "상태", "시작 UTC", "종료 UTC", "초", "수집", "승인", "삽입", "갱신", "중복", "격리"]}>
                {items.map((row) => <tr key={row.run_id}>
                  <td><button className="subtle" onClick={() => setFilters({ run: row.run_id })}>#{row.run_id}</button></td>
                  <td>{row.requested_date} · {row.source}</td><td>{statusLabel[row.status] ?? row.status}</td>
                  <td>{dateFormat(row.started_at)}</td><td>{dateFormat(row.ended_at)}</td><td>{n(row.duration_seconds)}</td>
                  <td>{n(row.fetched_count)}</td><td>{n(row.accepted_count)}</td><td>{n(row.inserted_count)}</td>
                  <td>{n(row.updated_count)}</td><td>{n(row.duplicate_count)}</td><td>{n(row.rejected_count)}</td>
                </tr>)}
              </Table>
              <Pager page={page} count={items.length} size={15} onChange={(value) => setFilters({ p: value })} />
            </>}</Result>
            {runId && <div className="run-detail"><h3>실행 #{runId} 품질 결과</h3>
              <Result request={quality}>{({ items }) => <Table headers={["규칙", "상태", "평가", "검출"]}>
                {items.map((row) => <tr key={row.rule_name}><td>{row.rule_name}</td><td>{row.status}</td>
                  <td>{n(row.evaluated_count)}</td><td>{n(row.failed_count)}</td></tr>)}
              </Table>}</Result>
            </div>}
          </Panel>
          <Panel title="API 실측 응답시간" className="span-7" note={`${benchmark.date} · ${benchmark.environment}`}>
            <Table headers={["측정 경로", "응답 행", "p50 ms", "p95 ms"]}>
              {benchmark.items.map((row) => <tr key={row.path}><td>{row.path}</td><td>{n(row.rows)}</td>
                <td>{n(row.p50_ms)}</td><td>{n(row.p95_ms)}</td></tr>)}
            </Table>
            <p className="footnote">{benchmark.scope} · {benchmark.method}. 이전 KBO 검증의 측정 기록입니다.</p>
          </Panel>
          <Panel title="스키마와 검증" className="span-5" note="관계형 구조 · 출처 단위로 식별">
            <ul className="schema-list"><li>games → pitches ← players</li><li>pitches → tracking_data / pitch_context</li>
              <li>etl_runs → quality_checks</li><li>source_profiles → pitches</li></ul>
            <p className="footnote">2026-12-09 UTC · 기존 KBO·MLB 통합 테스트 47개와 신규 궤적·화면 데이터 검증 6개 통과.</p>
          </Panel>
        </div>
      </>;
    }}</Result>
  </>;
}
