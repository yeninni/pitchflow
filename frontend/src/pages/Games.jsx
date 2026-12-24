import { useState } from "react";
import { allPages, api } from "../api/client.js";
import { Plot, axes } from "../components/Plot.jsx";
import { Heading, Metrics, Panel, Pager, Result, SeasonField, Select, Table, TeamOptions, code,
  labelPlayer, n, pitchColor, seasonRange, useRequest } from "../components/shared.jsx";

export default function Games({ league, season, catalog, params, setFilters, link }) {
  const range = seasonRange(season);
  const team = params.get("team") ?? "";
  const day = params.get("date") ?? (team ? "" : catalog.find((row) => String(row.season) === season)?.latest_date ?? "");
  const teams = useRequest(`${league}:${season}`, (signal) => api.teams({ league, season }, signal));
  const games = useRequest(`${league}:${season}:${team}:${day}`, (signal) => api.games({ league, ...range, team, game_date: day, limit: 30 }, signal));
  const gameRows = games.data?.items ?? [];
  const id = params.get("game") || String(gameRows[0]?.game_id ?? "");
  const requested = useRequest(id && `${league}:${season}:${id}`, (signal) => Promise.all([
    api.game(id, { league }, signal), api.gameContext({ league, game_id: id }, signal),
    allPages(api.pitchList, { league, season, game_id: id }, signal), api.innings(id, { league }, signal),
  ]));
  return <>
    <Heading eyebrow={`${league} · Game Analysis`} title="Game Analysis">{league} · 경기 진행과 실제 투구 로그</Heading>
    <div className="filters">
      <SeasonField {...{ catalog, season }} setSeason={(value) => setFilters({ season: value, date: "", game: "" })} />
      <Select label="구단" value={team} onChange={(value) => setFilters({ team: value, date: "", game: "" })}>
        <TeamOptions rows={teams.data?.items ?? []} league={league} />
      </Select>
      <label className="field"><span>경기 날짜</span><input type="date" value={day} min={range.start} max={range.end}
        onChange={(event) => setFilters({ date: event.target.value, game: "" })} /></label>
      <Select label="경기" value={id} onChange={(value) => setFilters({ game: value })}>
        <option value="">경기 선택</option>
        {id && !gameRows.some((row) => String(row.game_id) === id) && <option value={id}>경기 #{id}</option>}
        {gameRows.map((row) => <option key={row.game_id} value={row.game_id}>{row.game_date} · {row.away_team} @ {row.home_team} · #{row.game_id}</option>)}
      </Select>
    </div>
    <Result request={games} empty="선택한 날짜에 경기가 없습니다.">{() => !id ? <p className="state">선택한 날짜에 경기가 없습니다.</p> :
      <Result request={requested}>{([game, score, pitches, innings]) => (
        <GameCharts key={id} {...{ league, game, score, pitches, innings, season, link }} />
      )}</Result>
    }</Result>
  </>;
}

function GameCharts({ league, game, score, pitches, innings, season, link }) {
  const [pitcher, setPitcher] = useState("");
  const [type, setType] = useState("");
  const [inning, setInning] = useState("");
  const [page, setPage] = useState(0);
  const [order, setOrder] = useState("clock");
  const [smooth, setSmooth] = useState(false);
  const all = pitches.items;
  const pitchers = new Map(all.map((row) => [row.pitcher_id, labelPlayer(row.pitcher_name, row.pitcher_id)]));
  const types = [...new Set(all.map((row) => row.pitch_type).filter(Boolean))];
  const selected = all.map((pitch, idx) => ({ ...pitch, sequence: idx + 1 })).filter((row) =>
    (!pitcher || String(row.pitcher_id) === pitcher) && (!type || row.pitch_type === type)
    && (!inning || String(row.inning) === inning));
  const timeline = new Map();
  const events = all.filter((row) => {
    const key = row.inning_topbot;
    const old = timeline.get(key);
    timeline.set(key, row.pitcher_id);
    return old !== row.pitcher_id;
  });
  const groups = [...new Set(selected.map((row) => `${row.inning} ${row.inning_topbot}`))];
  const rates = types.filter((value) => !type || value === type);
  const log = useRequest(`${league}:${game.game_id}:${pitcher}:${type}:${inning}:${page}:${order}`,
    (signal) => api.pitchList({ league, season, game_id: game.game_id, pitcher_id: pitcher, pitch_type: type,
      inning, sort: order === "speed" ? "velocity" : "sequence", limit: 20, offset: page * 20 }, signal));
  const coords = selected.filter((row) => row.plate_x_cm != null && row.plate_z_cm != null);
  const counts = selected.filter((row) => row.balls != null && row.strikes != null);
  const countKeys = [...new Set(counts.map((row) => `${row.balls}-${row.strikes}`))].sort();
  const scatter = rates.map((value) => {
    const points = selected.filter((row) => row.pitch_type === value && row.velocity_kmh != null);
    return { type: "scatter", mode: "markers", name: value, x: points.map((row) => row.sequence), y: points.map((row) => row.velocity_kmh),
      customdata: points.map((row) => row.pitch_id), marker: { color: pitchColor(value), size: 7 },
      hovertemplate: "경기 순번 %{x} · %{y:.2f} km/h<extra>%{fullData.name}</extra>" };
  });
  if (smooth && pitcher && type) {
    const sample = selected.filter((row) => row.velocity_kmh != null);
    scatter.push({ type: "scatter", mode: "lines", name: "최근 5구 평균", line: { color: "#193651", width: 2 }, x: sample.map((row) => row.sequence),
      y: sample.map((_, i) => i < 4 ? null : sample.slice(i - 4, i + 1).reduce((sum, row) => sum + row.velocity_kmh, 0) / 5) });
  }
  const jump = (point) => { if (point?.customdata) window.location.hash = link("/tracking", { season, game: game.game_id, pitch: point.customdata }); };
  return <>
    <Metrics values={[
      ["원정", game.away_team ?? "—", game.game_date],
      ["기록된 종료 점수", score.home_score == null ? "—" : `${score.away_score} : ${score.home_score}`, "원정 : 홈 · 원본 마지막 투구 기준"],
      ["홈", game.home_team ?? "—", game.source],
      ["실제 투구", n(all.length), `경기 #${game.game_id}${pitches.complete ? "" : " · 조회 제한"}`],
    ]} />
    <Panel title="이닝과 투수 교체" note="같은 팀의 첫 투수 또는 투수 ID 변경 · 실제 기록 순서">
      <div className="timeline">{events.map((row) => <div key={row.pitch_id}>
        <small>{row.inning}회 {row.inning_topbot === "Top" ? "초" : "말"}</small>
        <strong>{labelPlayer(row.pitcher_name, row.pitcher_id)}</strong><span>{row.at_bat_number}번 타석</span>
      </div>)}</div>
      <Table headers={["이닝", "투구", "평균 구속 (km/h)", "구속 표본"]}>
        {innings.items.map((r) => <tr key={`${r.inning}:${r.inning_topbot}`}>
          <td>{r.inning} {r.inning_topbot}</td><td>{n(r.sample_count)}</td><td>{n(r.avg_velocity_kmh)}</td><td>{n(r.velocity_sample_count)}</td>
        </tr>)}
      </Table>
    </Panel>
    <div className="filters">
      <Select label="투수" value={pitcher} onChange={(value) => { setPitcher(value); setPage(0); }}>
        <option value="">전체 투수</option>{[...pitchers].map(([id, name]) => <option key={id} value={id}>{name}</option>)}
      </Select>
      <Select label="구종" value={type} onChange={(value) => { setType(value); setPage(0); }}>
        <option value="">전체 구종</option>{types.map((value) => <option key={value}>{value}</option>)}
      </Select>
      <Select label="이닝" value={inning} onChange={(value) => { setInning(value); setPage(0); }}>
        <option value="">전체 이닝</option>{[...new Set(all.map((row) => row.inning))].map((value) => <option key={value}>{value}</option>)}
      </Select>
      {pitcher && type && <label className="check"><input type="checkbox" checked={smooth} onChange={(event) => setSmooth(event.target.checked)} />5구 이동 평균</label>}
    </div>
    {!selected.length ? <p className="state">선택한 조건의 투구가 없습니다.</p> : <div className="dashboard-grid">
      <Panel title="투구 순번별 구속" note="경기 실제 순번 · 점 선택 시 개별 투구로 이동" className="span-8">
        <Plot label="경기별 투구 구속 차트" data={scatter} layout={axes("실제 투구 순번", "구속 (km/h)")} onPick={jump} />
      </Panel>
      <Panel title="이닝별 구종 구성" note="선택 범위의 투구 수" className="span-4">
        <Plot label="이닝별 구종 선택" data={rates.map((value) => ({ type: "bar", name: value, x: groups,
          y: groups.map((key) => selected.filter((row) => row.pitch_type === value && `${row.inning} ${row.inning_topbot}` === key).length),
          marker: { color: pitchColor(value) } }))} layout={{ ...axes("이닝", "투구"), barmode: "stack" }} />
      </Panel>
      <Panel title="투구 위치" className="span-6" note="측정된 가로 위치 · KBO 높이는 궤적 계산값">
        {coords.length ? <Plot label="경기 투구 위치" data={rates.map((value) => {
          const local = coords.filter((row) => row.pitch_type === value);
          return { type: "scatter", mode: "markers", name: value, x: local.map((r) => r.plate_x_cm),
            y: local.map((r) => r.plate_z_cm), customdata: local.map((r) => r.pitch_id), marker: { color: pitchColor(value), size: 6 } };
        })} layout={axes("가로 (cm)", "높이 (cm)")} onPick={jump} /> : <p className="state">비교 가능한 위치 미제공 · N/A</p>}
      </Panel>
      <Panel title="카운트별 구종 사용" className="span-6" note="투구 직전 볼–스트라이크">
        {counts.length ? <Plot label="경기 카운트별 구종 차트" data={rates.map((value) => ({ type: "bar", name: value, x: countKeys,
          y: countKeys.map((key) => counts.filter((r) => r.pitch_type === value && `${r.balls}-${r.strikes}` === key).length),
          marker: { color: pitchColor(value) } }))} layout={{ ...axes("카운트", "투구"), xaxis: { type: "category" }, barmode: "stack" }} />
          : <p className="state">카운트 미제공 · N/A</p>}
      </Panel>
      <Panel title="투구 로그" className="span-12" note={`선택 ${n(selected.length)}구`}
        action={<Select label="정렬" value={order} onChange={(value) => { setOrder(value); setPage(0); }}>
          <option value="clock">투구 순서</option><option value="speed">구속 높은 순</option>
        </Select>}>
        <Result request={log}>{({ items }) => <>
        <Table headers={["이닝", "타석 / 투구", "투수", "타자", "구종", "구속 (km/h)", "결과", "궤적"]}>
          {items.map((row) => <tr key={row.pitch_id}>
            <td>{row.inning} {row.inning_topbot}</td><td>{row.at_bat_number} / {row.pitch_number}</td>
            <td>{labelPlayer(row.pitcher_name, row.pitcher_id)}</td><td>{labelPlayer(row.batter_name, row.batter_id)}</td>
            <td>{code(row.pitch_type)}</td><td>{n(row.velocity_kmh)}</td><td>{row.description}</td>
            <td><a href={link("/tracking", { season, game: game.game_id, pitch: row.pitch_id })}
              aria-label={`투구 ${row.pitch_id} 리플레이 열기`}>#{row.pitch_id}</a></td>
          </tr>)}
        </Table>
        <Pager page={page} hasNext={selected.length > (page + 1) * 20} onChange={setPage} />
        </>}</Result>
      </Panel>
    </div>}
  </>;
}
