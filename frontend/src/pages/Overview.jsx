import { useState } from "react";
import { api } from "../api/client.js";
import { Plot, axes, chartMuted, mint } from "../components/Plot.jsx";
import {
  Heading, Metrics, Panel, Result, SeasonField, Select, SourceNotes, Table, TeamOptions,
  code, labelPlayer, n, percent, pitchColor, usePitchers, useRequest,
} from "../components/shared.jsx";

export default function Overview({ league, season, catalog, params, setFilters, link }) {
  const team = params.get("team") ?? "";
  const pitchType = params.get("type") ?? "";
  const request = useRequest(`${league}:${season}:${team}:${pitchType}`,
    (signal) => api.dashboard({ league, season, team, pitch_type: pitchType }, signal));
  const teams = useRequest(`${league}:${season}`, (signal) => api.teams({ league, season }, signal));
  const pitchers = usePitchers(league, season, team);
  const [minPitches, setMinPitches] = useState("0");
  const [order, setOrder] = useState("pitch_count");
  const rows = pitchers.data?.items.filter((row) => row.pitch_count >= Number(minPitches))
    .sort((a, b) => (b[order] ?? -Infinity) - (a[order] ?? -Infinity)).slice(0, 12) ?? [];
  const scope = `${league} · ${season} 정규시즌${team ? ` · ${team}` : ""}`;

  return <>
    <Heading eyebrow={`${league} · Overview`} title="Overview" actions={<a className="button primary" href={link("/tracking", { season })}>3D 투구 열기 <span aria-hidden="true">↗</span></a>}>
      {scope} 투구와 트래킹 데이터 현황
    </Heading>
    {league === "KBO" && <aside className="portfolio-featured" aria-label="두산 베어스 분석">
      <div><strong>두산 베어스 분석</strong><small>{season} 시즌 · 투수 기록, 경기 및 실제 투구</small></div>
      <a href={link("/players", { season, team: "OB" })}>두산 선수</a>
      <a href={link("/games", { season, team: "OB" })}>두산 경기</a>
      <a href={link("/tracking", { season, team: "OB" })}>두산 3D 리플레이</a>
    </aside>}
    <div className="filters">
      <SeasonField {...{ catalog, season }} setSeason={(value) => setFilters({ season: value, team: "", type: "" })} />
      <Select label="구단" value={team} onChange={(value) => setFilters({ team: value, type: "" })}>
        <TeamOptions rows={teams.data?.items ?? []} />
      </Select>
      <button className="subtle" onClick={() => setFilters({ season: "", team: "", type: "" })}>필터 초기화</button>
    </div>
    <Result request={request}>{(data) => {
      const m = data.metrics;
      if (!m.pitch_count) return <p className="state">선택한 범위에 투구가 없습니다.</p>;
      const classified = data.mix.filter((row) => row.pitch_type !== null);
      const largest = Math.max(...data.teams.map((row) => row.pitch_count), 1);
      return <>
        <Metrics values={[
          ["경기", n(m.game_count), scope], ["실제 투구", n(m.pitch_count), "선택 범위의 투구"],
          ["투수", n(m.pitcher_count), "고유 선수 ID"], ["평균 구속", n(m.avg_velocity_kmh), `km/h · 표본 ${n(m.velocity_count)}구`],
        ]} />
        <div className="dashboard-grid">
          <Panel title="시즌별 투구 수" note={`막대를 선택하면 시즌이 바뀝니다 · ${team || "전체 구단"}`} className="span-7">
            <Plot label="시즌별 투구 수 막대 그래프" data={[{
              type: "bar", x: data.seasons.map((row) => String(row.season)), y: data.seasons.map((row) => row.pitch_count),
              customdata: data.seasons.map((row) => row.game_count),
              marker: { color: data.seasons.map((row) => String(row.season) === season ? mint : chartMuted) },
              hovertemplate: "%{x} · %{y:,}구 · %{customdata:,}경기<extra></extra>",
            }]} layout={{ ...axes("시즌", "투구 수"), xaxis: { type: "category", title: "시즌" } }}
            onPick={(point) => point && setFilters({ season: point.x, type: "" })} />
          </Panel>
          <Panel title="구종 구성" note={`유효 구종 ${n(m.classified_count)}구 · 미분류 ${n(m.pitch_count - m.classified_count)}구`} className="span-5">
            {classified.length ? <div className="donut-layout">
              <Plot className="donut" label="유효 구종 구성 도넛" data={[{
                type: "pie", hole: 0.69, sort: false, textinfo: "none",
                labels: classified.map((row) => row.pitch_type), values: classified.map((row) => row.pitch_count),
                marker: { colors: classified.map((row) => pitchColor(row.pitch_type)), line: { color: "#ffffff", width: 2 } },
                hovertemplate: "%{label} · %{value:,}구 · %{percent}<extra></extra>", showlegend: false,
              }]} layout={{ margin: { l: 3, r: 3, t: 10, b: 10 }, annotations: [{
                text: `<b>${n(m.classified_count)}</b><br>분류된 투구`, showarrow: false, font: { size: 13 },
              }] }} />
              <ul className="legend">{classified.map((row) => <li key={row.pitch_type}>
                <span><i style={{ background: pitchColor(row.pitch_type) }} />{row.pitch_type}</span>
                <strong>{percent(row.pitch_count, m.classified_count)}</strong>
              </li>)}</ul>
            </div> : <p className="state">유효 구종이 없습니다.</p>}
          </Panel>
          <Panel title="구단별 투구 비교" note="투구 당시 수비 구단 · 구속은 측정값 기준" className="span-7">
            <div className="team-bars">{data.teams.map((row) => <div key={row.team}>
              <button className="subtle" onClick={() => setFilters({ team: row.team ?? "" })}>{row.team ?? "미분류"}</button>
              <div className="bar-track"><i style={{ width: percent(row.pitch_count, largest) }} /></div>
              <strong>{n(row.pitch_count)}</strong>
              <span title={`구속 표본 ${n(row.velocity_count)}구 · 직구 비율 ${percent(row.fastball_count,row.pitch_count)}`}>
                {n(row.avg_velocity_kmh)} km/h · FF {percent(row.fastball_count,row.pitch_count)}
              </span>
            </div>)}</div>
          </Panel>
          <Panel title="트래킹 커버리지" note={`분모 · 실제 투구 ${n(m.pitch_count)}구`} className="span-5">
            <div className="coverage">{[
              ["구종", m.classified_count], ["구속", m.velocity_count], ["홈플레이트 좌표", m.location_count], ["속도·가속도 벡터", m.vector_count],
            ].map(([label, value]) => <div key={label}>
              <div><span>{label}</span><strong>{value < m.pitch_count && value / m.pitch_count >= .99999 ? "<100%" : percent(value, m.pitch_count, 2)}</strong></div>
              <div className="bar-track"><i style={{ width: `${100 * value / m.pitch_count}%` }} /></div>
              <small>{n(value)}구 제공</small>
            </div>)}</div>
          </Panel>
          <Panel title="월별 구속" note="평균 km/h · 측정된 표본만 포함" className="span-12"
            action={<Select label="구종" value={pitchType} onChange={(value) => setFilters({ type: value })}>
              <option value="">전체 구종</option>
              {classified.map((row) => <option key={row.pitch_type}>{row.pitch_type}</option>)}
            </Select>}>
            <Plot label="월별 평균 구속 그래프" data={[{ type: "scatter", mode: "lines+markers", x: data.trend.map((r) => r.month),
              y: data.trend.map((r) => r.velocity_kmh), customdata: data.trend.map((r) => r.sample_count),
              line: { color: pitchColor(pitchType || "CH") }, hovertemplate: "%{x} · %{y:.2f} km/h · 표본 %{customdata}구<extra></extra>" }]}
              layout={axes("월", "평균 구속 (km/h)")} />
          </Panel>
          <Panel title="투수 리더보드" note="선택 범위 상위 12명" className="span-12"
            action={<div className="inline">
              <label className="field"><span>최소 투구</span><input type="number" min="0" value={minPitches} onChange={(event) => setMinPitches(event.target.value)} /></label>
              <Select label="정렬" value={order} onChange={setOrder}><option value="pitch_count">투구 수</option><option value="avg_velocity_kmh">평균 구속</option></Select>
            </div>}>
            <Result request={pitchers}>{() => rows.length ? <Table headers={["투수", "출처", "경기", "투구", "평균 구속 (km/h)", "구속 표본"]}>
              {rows.map((row) => <tr key={row.player_id}>
                <td><a href={link("/players", { season, team, player: row.player_id })}>{labelPlayer(row.player_name, row.external_id)}</a></td>
                <td>{row.source}</td><td>{n(row.game_count)}</td><td>{n(row.pitch_count)}</td>
                <td>{n(row.avg_velocity_kmh)}</td><td>{n(row.velocity_sample_count)}</td>
              </tr>)}
            </Table> : <p className="state">조건에 맞는 투수가 없습니다.</p>}</Result>
          </Panel>
        </div>
        <SourceNotes sources={data.sources} asOf={data.as_of} />
      </>;
    }}</Result>
  </>;
}
