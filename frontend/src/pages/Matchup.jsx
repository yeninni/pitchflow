import { useEffect, useState } from "react";
import { api } from "../api/client.js";
import { Plot, axes, chartLow, mint } from "../components/Plot.jsx";
import {
  Heading, Metrics, Panel, PitcherField, Result, SeasonField, Select, Table, code,
  labelPlayer, n, percent, pitchColor, usePitchers, useRequest,
} from "../components/shared.jsx";

function average(hits, atBats) {
  return atBats ? (hits / atBats).toFixed(3) : "—";
}

export default function Matchup({ league, season, catalog, params, setFilters, link }) {
  const pitcher = params.get("player") ?? "";
  const batter = params.get("batter") ?? "";
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [minimum, setMinimum] = useState("10");
  useEffect(() => {
    const id = setTimeout(() => setSearch(query.trim()), 250);
    return () => clearTimeout(id);
  }, [query]);
  const pitchers = usePitchers(league, season, "");
  const batters = useRequest(`${league}:${search}`,
    (signal) => api.players({ league, q: search, limit: search ? 60 : 20 }, signal));
  const chosen = useRequest(batter && `${league}:${batter}`, (signal) => api.player(batter, { league }, signal));
  const options = batters.data?.items ?? [];
  const matchup = useRequest(pitcher && batter && `${league}:${season}:${pitcher}:${batter}`,
    (signal) => Promise.all([
      api.matchup({ league, season, pitcher_id: pitcher, batter_id: batter }, signal),
      api.pitchList({ league, season, pitcher_id: pitcher, batter_id: batter, limit: 30 }, signal),
    ]));
  return <>
    <Heading eyebrow={`${league} · Matchup`} title="Matchup">{league} · 투수 대 타자 맞대결</Heading>
    <div className="filters">
      <SeasonField {...{ catalog, season }} setSeason={(value) => setFilters({ season: value })} />
      <PitcherField request={pitchers} value={pitcher} onChange={(value) => setFilters({ player: value })} />
      <label className="field"><span>타자 검색</span><input maxLength={120} value={query} placeholder="이름 또는 선수 ID"
        onChange={(event) => setQuery(event.target.value)} /></label>
      <Select label="타자" value={batter} onChange={(value) => setFilters({ batter: value })}>
        <option value="">타자 선택</option>
        {batter && !options.some((item) => String(item.player_id) === batter) &&
          <option value={batter}>{labelPlayer(chosen.data?.player_name, chosen.data?.external_id ?? batter)}</option>}
        {options.map((row) => <option key={row.player_id} value={row.player_id}>{labelPlayer(row.player_name, row.external_id)}</option>)}
      </Select>
    </div>
    <Result request={matchup} empty="투수와 타자를 선택하세요.">{([data, recent]) => {
      const s = data.summary;
      if (!s.pitches) return <p className="state">선택한 시즌에 두 선수의 맞대결 투구가 없습니다.</p>;
      const bins = new Map();
      for (const point of data.locations.filter((item) => item.swing)) {
        const x = Math.floor(point.plate_x_cm / 30) * 30 + 15;
        const z = Math.floor(point.plate_z_cm / 30) * 30 + 15;
        const key = `${x}:${z}`;
        const bin = bins.get(key) ?? { x, z, swings: 0, whiffs: 0 };
        bin.swings += 1;
        bin.whiffs += Number(point.whiff);
        bins.set(key, bin);
      }
      const eligible = [...bins.values()].filter((row) => row.swings >= Number(minimum));
      const countKeys = [...new Set(data.counts.map((row) => `${row.balls}-${row.strikes}`))];
      const types = [...new Set(data.counts.map((row) => row.pitch_type))];
      return <>
        <Metrics values={[
          ["종료 타석", n(s.pa), `${n(s.pitches)}구 · 유효 종료 이벤트 기준`],
          ["타수 / 상대 타율", `${n(s.at_bats)} / ${average(s.hits, s.at_bats)}`, `안타 ${n(s.hits)}`],
          ["삼진율", percent(s.strikeouts, s.pa), `${n(s.strikeouts)} 삼진 / ${n(s.pa)} 타석`],
          ["헛스윙률", percent(s.whiffs, s.swings), `${n(s.whiffs)} 헛스윙 / ${n(s.swings)} 스윙`],
        ]} />
        <div className="dashboard-grid">
          <Panel title="구종별 상대 성적" className="span-12" note="타율은 타석을 끝낸 구종 기준 · 헛스윙률은 스윙 대비">
            <Table headers={["구종", "투구", "종료 타석", "타수", "안타", "타율", "스윙", "헛스윙률"]}>
              {data.mix.map((row) => <tr key={code(row.pitch_type)}><td>{code(row.pitch_type)}</td><td>{n(row.pitches)}</td>
                <td>{n(row.pa)}</td><td>{n(row.at_bats)}</td><td>{n(row.hits)}</td><td>{average(row.hits, row.at_bats)}</td>
                <td>{n(row.swings)}</td><td>{percent(row.whiffs, row.swings)}</td></tr>)}
            </Table>
          </Panel>
          <Panel title="투구 위치 밀도" note={`동일 기준면에서 비교 가능한 최근 위치 표본 ${n(data.locations.length)}구`} className="span-6">
            {data.locations.length ? <Plot label="맞대결 투구 밀도" data={[{
              type: "histogram2d", x: data.locations.map((r) => r.plate_x_cm), y: data.locations.map((r) => r.plate_z_cm),
              colorscale: [[0, chartLow], [1, mint]], colorbar: { title: "투구" },
            }]} layout={axes("가로 (cm)", "높이 (cm)")} /> : <p className="state">일치하는 기준면의 좌표 미제공 · N/A</p>}
          </Panel>
          <Panel title="코스별 헛스윙률" note="30cm 구간 · 분모는 해당 위치의 스윙" className="span-6"
            action={<label className="field"><span>최소 스윙</span><input type="number" min="1" value={minimum}
              onChange={(event) => setMinimum(event.target.value)} /></label>}>
            {eligible.length ? <Plot label="코스별 헛스윙률" data={[{
              type: "scatter", mode: "markers", x: eligible.map((r) => r.x), y: eligible.map((r) => r.z),
              customdata: eligible.map((r) => r.swings),
              marker: { symbol: "square", size: 34, color: eligible.map((r) => 100 * r.whiffs / r.swings), cmin: 0, cmax: 100,
                colorscale: [[0, chartLow], [1, mint]], showscale: true, colorbar: { title: "%" } },
              hovertemplate: "스윙 %{customdata}회<extra></extra>",
            }]} layout={axes("가로 (cm)", "높이 (cm)")} /> : <p className="state">최소 표본을 충족하는 코스가 없습니다.</p>}
          </Panel>
          <Panel title="카운트별 구종 선택" note="원본 투구 직전 볼–스트라이크" className="span-6">
            {data.counts.length ? <Plot label="카운트별 구종 차트" data={types.map((type) => ({
              type: "bar", name: code(type), x: countKeys, y: countKeys.map((key) => data.counts.find((r) =>
                `${r.balls}-${r.strikes}` === key && r.pitch_type === type)?.count ?? 0), marker: { color: pitchColor(type) },
            }))} layout={{ ...axes("볼–스트라이크", "투구"), xaxis: { type: "category" }, barmode: "stack" }} />
              : <p className="state">카운트 미제공 · N/A</p>}
          </Panel>
          <Panel title="타석 종료 결과" className="span-6" note={`미분류 종료 이벤트 ${n(s.unclassified_pa)}건`}>
            <Plot label="타석 종료 결과 분포" data={[{type: "bar", x: data.events.map((row) => row.events),
              y: data.events.map((row) => row.count), marker: { color: mint }}]} layout={axes("종료 이벤트", "타석")} />
          </Panel>
          <Panel title="최근 맞대결 투구" className="span-12" note="최근 30구">
            <Table headers={["경기일", "이닝", "타석 / 투구", "구종", "구속 (km/h)", "결과", "궤적"]}>
              {recent.items.map((pitch) => <tr key={pitch.pitch_id}>
                <td>{pitch.game_date}</td><td>{pitch.inning} {pitch.inning_topbot}</td><td>{pitch.at_bat_number} / {pitch.pitch_number}</td>
                <td>{code(pitch.pitch_type)}</td><td>{n(pitch.velocity_kmh)}</td><td>{pitch.description}</td>
                <td><a href={link("/tracking", { season, game: pitch.game_id, pitch: pitch.pitch_id })}>#{pitch.pitch_id}</a></td>
              </tr>)}
            </Table>
          </Panel>
        </div>
        <p className="footnote">투구 로그에서 확인한 타석의 종료 이벤트를 한 번씩 집계합니다. 투구 없이 끝난 타석은 이 집계 범위에서 빠집니다.</p>
      </>;
    }}</Result>
  </>;
}
