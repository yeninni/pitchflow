import { useState } from "react";
import { api } from "../api/client.js";
import { Plot, axes, chartLow, mint } from "../components/Plot.jsx";
import PlayerSilhouette from "../components/PlayerSilhouette.jsx";
import {
  Heading, Metrics, Panel, PitcherField, Result, SeasonField, Select, Table, TeamOptions,
  code, labelPlayer, n, percent, pitchColor, pitchSymbol, usePitchers, useRequest,
} from "../components/shared.jsx";

export default function PlayerLab({ league, season, catalog, params, setFilters, link }) {
  const team = params.get("team") ?? "";
  const player = params.get("player") ?? "";
  const other = params.get("compare") ?? "";
  const pitchType = params.get("type") ?? "";
  const [density, setDensity] = useState(false);
  const [search, setSearch] = useState("");
  const list = usePitchers(league, season, team);
  const teams = useRequest(`${league}:${season}`, (signal) => api.teams({ league, season }, signal));
  const options = list.data?.items ?? [];
  const selection = options.find((row) => String(row.player_id) === player);
  const comparison = options.find((row) => String(row.player_id) === other);
  const name = labelPlayer(selection?.player_name, selection?.external_id ?? player);
  const otherName = labelPlayer(comparison?.player_name, comparison?.external_id ?? other);
  const request = useRequest(player && `${league}:${season}:${team}:${player}:${other}:${pitchType}`,
    (signal) => Promise.all([
      api.playerCharts({ league, season, team, player_id: player, pitch_type: pitchType }, signal),
      other ? api.playerCharts({ league, season, team, player_id: other, pitch_type: pitchType }, signal) : null,
    ]));
  const pitchOptions = useRequest(player && `types:${league}:${season}:${team}:${player}:${other}`, (signal) => Promise.all(
    [player, other].filter(Boolean).map((id) => api.pitchSummary(id, { league, start: `${season}-01-01`, end: `${season}-12-31` }, signal))
  ));
  const recent = useRequest(player ? `recent:${league}:${season}:${team}:${player}:${pitchType}` : null, (signal) =>
    api.pitchList({ league, season, team, pitcher_id: player, pitch_type: pitchType, limit: 8 }, signal));

  const jump = (point) => {
    const [pitch, pitcher] = point?.customdata ?? [];
    if (pitch) window.location.hash = link("/tracking", { season, team, player: pitcher, pitch });
  };

  return <>
    <Heading eyebrow={`${league} · Player Lab`} title="Player Lab" actions={player && <a className="button" href={link("/tracking", { season, team, player })}>
      이 투수의 3D 리플레이
    </a>}>{league} · 구종 구성과 투구 특성 비교</Heading>
    <div className="filters">
      <SeasonField {...{ catalog, season }} setSeason={(value) => setFilters({ season: value, team: "", player: "", compare: "", type: "" })} />
      <Select label="구단" value={team} onChange={(value) => setFilters({ team: value, player: "", compare: "", type: "" })}>
        <TeamOptions rows={teams.data?.items ?? []} />
      </Select>
      <label className="field"><span>선수 이름 또는 ID 검색</span>
        <input type="search" value={search} onChange={(event) => setSearch(event.target.value)} />
      </label>
      <PitcherField request={list.data ? { ...list, data: { items: options.filter((row) =>
        String(row.player_id) === player || [row.player_name, row.external_id].some((value) =>
          String(value ?? "").normalize().toLowerCase().includes(search.trim().normalize().toLowerCase()))) } } : list} value={player} onChange={(value) => setFilters({ player: value, compare: value === other ? "" : other, type: "" })} />
      <PitcherField label="비교 투수" empty="비교 안 함"
        request={{ ...list, data: { items: options.filter((item) => String(item.player_id) !== player) } }}
        value={other} onChange={(value) => setFilters({ compare: value, type: "" })} />
      <Select label="구종" value={pitchType} onChange={(value) => setFilters({ type: value })}>
        <option value="">전체 구종</option>
        {[...new Set((pitchOptions.data ?? []).flatMap((result) => result.items).map((row) => row.pitch_type).filter(Boolean))].sort()
          .map((type) => <option key={type}>{type}</option>)}
      </Select>
    </div>
    <Result request={request} empty="시즌과 투수를 선택하면 투구 분석을 볼 수 있습니다.">{([first, second]) => {
      const datasets = second ? [[name, first], [otherName, second]] : [[name, first]];
      const groupTotal = (groups) => groups.reduce((total, row) => total + row.pitch_count, 0);
      const usage = (groups) => groups.reduce((total, row) => total + (row.pitch_type == null ? 0 : row.pitch_count), 0);
      const total = groupTotal(first.groups);
      if (!datasets.some(([, data]) => data.groups.length)) return <p className="state">선택한 범위에 투구가 없습니다.</p>;
      const velocityN = first.groups.reduce((sum, g) => sum + g.velocity_count, 0);
      const weighted = velocityN ? first.groups.reduce((sum, g) => sum + (g.avg_velocity_kmh ?? 0) * g.velocity_count, 0) / velocityN : null;
      const top = first.groups.map((g) => g.max_velocity_kmh).filter((v) => v != null);
      const types = [...new Set(datasets.flatMap(([, data]) => data.groups.map((row) => row.pitch_type)))];
      const scatter = (x, y) => datasets.flatMap(([playerName, data], idx) => types.flatMap((type, i) => {
        const groups = new Map();
        for (const row of data.points.filter((item) => item.pitch_type === type && item[x] != null && item[y] != null)) {
          const basis = x === "release_x_cm" && row.release_y_cm != null ? ` · y=${n(row.release_y_cm)}cm` : "";
          if (!groups.has(basis)) groups.set(basis, []);
          groups.get(basis).push(row);
        }
        return [...groups.entries()].map(([basis, points]) => ({
          type: "scattergl", mode: "markers", name: `${playerName} · ${code(type)}${basis}`,
          x: points.map((row) => row[x]), y: points.map((row) => row[y]),
          customdata: points.map((row) => [row.pitch_id, idx ? other : player]),
          marker: { color: pitchColor(type), symbol: pitchSymbol(i + idx), size: 6, opacity: idx ? 0.45 : 0.8 },
          hovertemplate: "%{x:.2f}, %{y:.2f} cm · 투구 %{customdata[0]}<extra>%{fullData.name}</extra>",
        }));
      }));
      const location = scatter("plate_x_cm", "plate_z_cm");
      const release = scatter("release_x_cm", "release_z_cm");
      const movement = scatter("movement_x_cm", "movement_z_cm");
      const densityRows = first.points.filter((row) => row.plate_x_cm != null && row.plate_z_cm != null);
      return <>
        <section className="panel player-profile" aria-label="선택 선수 프로필">
          <PlayerSilhouette />
          <div><h2>{name}</h2><p>{league} · {season} 시즌 투구 분석</p></div>
        </section>
        <Metrics values={[
          ["투수", name, selection?.source ?? league], ["투구", n(total), `비교 ${second ? n(groupTotal(second.groups)) : "—"}`],
          ["평균 구속", n(weighted), `km/h · 표본 ${n(velocityN)}구`], ["최고 구속", top.length ? n(Math.max(...top)) : "—", "km/h"],
        ]} />
        <div className="dashboard-grid">
          <Panel title="구종 사용률" note="분모 · 유효 구종 투구" className="span-5">
            <Plot label="선수 구종 사용률" data={datasets.map(([playerName, data], i) => ({
              type: "bar", name: playerName, x: types.filter(Boolean),
              y: types.filter(Boolean).map((type) => 100 * (data.groups.find((row) => row.pitch_type === type)?.pitch_count ?? 0) / (usage(data.groups) || 1)),
              marker: { color: types.filter(Boolean).map(pitchColor), opacity: i ? 0.48 : 1 },
              hovertemplate: "%{x} · %{y:.1f}%<extra>%{fullData.name}</extra>",
            }))} layout={{ ...axes("구종", "사용률 (%)"), barmode: "group" }} />
          </Panel>
          <Panel title="구속 분포" note="최솟값 · 사분위수 · 최댓값, 구속 표본만 사용" className="span-7">
            <Plot label="구종별 구속 박스플롯" data={datasets.flatMap(([playerName, data], i) => data.groups.filter((row) => row.velocity_count).map((row) => ({
              type: "box", name: `${code(row.pitch_type)} · ${playerName}`, x: [code(row.pitch_type)],
              q1: [row.velocity_quartiles[0]], median: [row.velocity_quartiles[1]], q3: [row.velocity_quartiles[2]],
              lowerfence: [row.min_velocity_kmh], upperfence: [row.max_velocity_kmh],
              text: [`표본 ${n(row.velocity_count)}구`], boxpoints: false,
              marker: { color: pitchColor(row.pitch_type), opacity: i ? 0.55 : 1 }, showlegend: false,
            })))} layout={{ ...axes("구종", "구속 (km/h)"), boxmode: "group" }} />
          </Panel>
          <Panel title="홈플레이트 통과 위치" className="span-6" note="최대 600구/선수 · KBO 높이는 궤적 계산값"
            action={<button onClick={() => setDensity(!density)}>{density ? "투구 점 보기" : "주 투수 밀도 보기"}</button>}>
            {location.length && (!density || densityRows.length) ? <Plot label="홈플레이트 투구 위치" onPick={density ? undefined : jump}
              data={density ? [{type: "histogram2d", x: densityRows.map((r) => r.plate_x_cm), y: densityRows.map((r) => r.plate_z_cm),
                colorscale: [[0, chartLow], [1, mint]], colorbar: { title: "투구" }}] : location}
              layout={axes("가로 (cm)", "높이 (cm)")} />
              : <p className="state">동일 기준면에서 비교 가능한 좌표가 없습니다. 2023 KBO 개별 투구는 Tracking에서 재구성할 수 있습니다.</p>}
          </Panel>
          <Panel title="릴리스 / 추적 시작 위치" className="span-6" note="KBO 위치는 추정 시작점 · 포수 기준 좌표">
            {release.length ? <Plot label="릴리스 위치 산점도" data={release} layout={axes("가로 (cm)", "높이 (cm)")} onPick={jump} />
              : <p className="state">위치 미제공 · N/A</p>}
          </Panel>
          <Panel title="무브먼트" className="span-6" note="원천 제공 수평·수직 변화량">
            {movement.length ? <Plot label="무브먼트 산점도" data={movement} layout={axes("수평 (cm)", "수직 (cm)")} onPick={jump} />
              : <p className="state">{league} 원천 무브먼트 미제공 · N/A</p>}
          </Panel>
          <Panel title="구속 추이" className="span-6" note="같은 구종 기준 일별 평균과 구속 표본">
            <Plot label="구종별 구속 변화" data={datasets.flatMap(([playerName, data], i) => types.map((type) => {
              const points = data.trend.filter((row) => row.pitch_type === type && row.velocity_kmh != null);
              return { type: "scatter", mode: "lines+markers", name: `${playerName} · ${code(type)}`,
                x: points.map((row) => row.game_date), y: points.map((row) => row.velocity_kmh),
                customdata: points.map((row) => row.sample_count), line: { color: pitchColor(type), dash: i ? "dot" : "solid" },
                hovertemplate: "%{x} · %{y:.2f} km/h · %{customdata}구<extra>%{fullData.name}</extra>" };
            }).filter((trace) => trace.x.length))} layout={axes("경기일", "구속 (km/h)")} />
          </Panel>
          <Panel title="구종별 상세 지표" className="span-12" note="구속 km/h · 회전수 RPM · 각 행의 유효 표본 표시">
            <Table headers={["투수", "구종", "투구", "사용률", "구속 표본", "평균", "중앙값", "최고", "좌표 제공률", "평균 회전수"]}>
              {datasets.flatMap(([playerName, data], index) => data.groups.map((row) => <tr key={`${index}:${row.pitch_type}`}>
                <td>{playerName}</td><td>{code(row.pitch_type)}</td><td>{n(row.pitch_count)}</td>
                <td>{row.pitch_type == null ? "—" : percent(row.pitch_count, usage(data.groups))}</td>
                <td>{n(row.velocity_count)}</td><td>{n(row.avg_velocity_kmh)}</td><td>{n(row.velocity_quartiles?.[1])}</td>
                <td>{n(row.max_velocity_kmh)}</td><td>{percent(row.location_count, row.pitch_count)}</td><td>{n(row.avg_spin_rate_rpm)}</td>
              </tr>))}
            </Table>
          </Panel>
          <Panel title="최근 개별 투구" className="span-12" note="투구 링크를 열면 Pitch Tracking에 해당 기록이 선택됩니다.">
            <Result request={recent}>{({ items }) => items.length ? <Table headers={["투구", "경기 날짜", "구종", "구속 (km/h)", "상대 타자"]}>
              {items.map((row) => <tr key={row.pitch_id}>
                <td><a href={link("/tracking", { season, team, player, game: row.game_id, pitch: row.pitch_id })}
                  aria-label={`투구 ${row.pitch_id} 리플레이 열기`}>#{row.pitch_id}</a></td>
                <td>{row.game_date}</td><td>{row.pitch_type ?? "N/A"}</td>
                <td>{row.velocity_kmh == null ? "N/A" : n(row.velocity_kmh)}</td><td>{row.batter_name ?? "N/A"}</td>
              </tr>)}
            </Table> : <p className="state">선택한 조건의 투구가 없습니다.</p>}</Result>
          </Panel>
        </div>
      </>;
    }}</Result>
  </>;
}
