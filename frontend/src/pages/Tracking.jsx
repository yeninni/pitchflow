import { useMemo } from "react";
import { api } from "../api/client.js";
import { Plot, axes } from "../components/Plot.jsx";
import { FlightPlayer, toFlightTrack } from "../components/PitchFlight.jsx";
import {
  Heading, Panel, PitcherField, Result, SeasonField, Select, code, labelPlayer, n, pitchColor, pitchSymbol,
  seasonRange, usePitchers, useRequest,
} from "../components/shared.jsx";

const validId = (value) => /^[1-9]\d{0,9}$/.test(value ?? "");
const pitchLabel = (pitch) => `${code(pitch.pitch_type)} · #${pitch.pitch_id}`;
export default function Tracking({ league, season, catalog, params, setFilters }) {
  const pitcher = params.get("player") ?? "";
  const pitchType = params.get("type") ?? "";
  const game = params.get("game") ?? "";
  const day = params.get("date") ?? "";
  const page = Math.max(0, Number(params.get("p") || 0)) || 0;
  const list = usePitchers(league, season, "");
  const games = useRequest(`${league}:${season}:${day}`, (signal) => api.games({ league, ...seasonRange(season), game_date: day, limit: 35 }, signal));
  const gameRows = games.data?.items ?? [];
  const currentGame = game || (!pitcher ? String(gameRows[0]?.game_id ?? "") : "");
  const pitches = useRequest((currentGame || pitcher) && `${league}:${season}:${currentGame}:${pitcher}:${pitchType}:${page}`,
    (signal) => api.pitchList({ league, season, game_id: currentGame, pitcher_id: pitcher, pitch_type: pitchType,
      limit: 60, offset: page * 60 }, signal));
  const records = pitches.data?.items ?? [];
  const currentGameOption = gameRows.some((row) => String(row.game_id) === currentGame);
  const pinned = params.get("picks") ?? params.get("pitch");
  const initial = records.find((pitch) => pitch.plate_x_cm != null) ?? records[0];
  const ids = [...new Set(pinned != null ? pinned.split(",").filter(validId) : initial ? [String(initial.pitch_id)] : [])].slice(0, 5);
  const arcs = useRequest(ids.length ? `${league}:${ids.join(",")}` : null,
    (signal) => Promise.all(ids.map((id) => api.trajectory(id, { league }, signal))));
  const toggle = (id) => {
    const value = String(id);
    const selected = ids.includes(value) ? ids.filter((item) => item !== value) : [...ids, value].slice(0, 5);
    setFilters({ pitch: "", picks: selected.join(",") || "none" });
  };
  const change = (fields) => setFilters({ pitch: "", picks: "", p: "", ...fields });
  return <>
    <Heading title="Pitch Tracking">{league} · 개별 투구의 위치, 속도와 가속도를 같은 좌표계에서 탐색합니다.</Heading>
    <div className="filters">
      <SeasonField {...{ catalog, season }} setSeason={(value) => change({ season: value, game: "", date: "", player: "", type: "" })} />
      <PitcherField request={list} value={pitcher} empty="전체 투수" onChange={(value) => change({ player: value, game: "" })} />
      <label className="field"><span>경기 날짜</span><input type="date" value={day}
        min={seasonRange(season).start} max={seasonRange(season).end}
        onChange={(event) => change({ date: event.target.value, game: "" })} /></label>
      <Select label="경기" value={currentGame} onChange={(value) => change({ game: value })}>
        <option value="">전체 경기</option>
        {currentGame && !currentGameOption && <option value={currentGame}>경기 #{currentGame}</option>}
        {gameRows.map((row) => <option key={row.game_id} value={row.game_id}>
          {row.game_date} {row.away_team} @ {row.home_team} · #{row.game_id}
        </option>)}
      </Select>
      <label className="field"><span>구종 코드</span><input placeholder="전체 구종" maxLength={8}
        value={pitchType} onChange={(event) => change({ type: event.target.value.toUpperCase() })} /></label>
      <button className="subtle" onClick={() => change({ game: "", date: "", player: "", type: "" })}>필터 초기화</button>
    </div>
    <Result request={arcs} empty="투구 목록에서 재구성할 투구를 선택하세요.">{(selected) => (
      <TrackingScene key={`${league}:${ids.join(",")}`} selected={selected} />
    )}</Result>
    <Panel title="투구 선택" note={`선택 ${ids.length}/5 · 날짜와 타석·투구 순서`}>
      <Result request={pitches}>{() => records.length ? <>
        <div className="pitch-list">{records.map((pitch) => (
          <button key={pitch.pitch_id} aria-pressed={ids.includes(String(pitch.pitch_id))}
            disabled={ids.length >= 5 && !ids.includes(String(pitch.pitch_id))} onClick={() => toggle(pitch.pitch_id)}>
            <i style={{ background: pitchColor(pitch.pitch_type) }} />
            <span>{pitchLabel(pitch)} · {labelPlayer(pitch.pitcher_name, pitch.pitcher_id)}</span>
            <small>{pitch.game_date} · {pitch.inning}회 · {n(pitch.velocity_kmh)} km/h</small>
          </button>
        ))}</div>
        <div className="pager"><button disabled={page === 0} onClick={() => setFilters({ p: page - 1 })}>이전</button>
          <span>{page + 1} 페이지</span>
          <button disabled={records.length < 60} onClick={() => setFilters({ p: page + 1 })}>다음</button>
        </div>
      </> : <p className="state">선택한 조건의 투구가 없습니다.</p>}</Result>
    </Panel>
  </>;
}

function TrackingScene({ selected }) {
  const ready = useMemo(() => selected.filter(({ trajectory }) => trajectory.status === "ready"), [selected]);
  const tracks = useMemo(() => ready.map(toFlightTrack), [ready]);

  const frontTraces = useMemo(() => selected.flatMap(({ pitch, trajectory }, i) => {
    if (trajectory.status !== "ready") {
      const mixedPlanes = pitch.source === "kbo-playbyplay" && pitch.game_date.startsWith("2023");
      if (pitch.plate_x_cm == null || pitch.plate_z_cm == null || mixedPlanes) return [];
      return [{ type: "scatter", mode: "markers", name: `${pitchLabel(pitch)} · 원본`, x: [pitch.plate_x_cm / 100],
        y: [pitch.plate_z_cm / 100], marker: { color: pitchColor(pitch.pitch_type), size: 10, symbol: "circle-open" } }];
    }
    const point = trajectory.points.at(-1);
    return { type: "scatter", mode: "markers", name: pitchLabel(pitch), x: [point.x_m], y: [point.z_m],
      marker: { color: pitchColor(pitch.pitch_type), size: 12, symbol: pitchSymbol(i) },
      text: [trajectory.plane === "front" ? "앞면" : "중앙면"], hovertemplate: "%{text} · x %{x:.2f}, z %{y:.2f} m<extra>%{fullData.name}</extra>" };
  }), [selected]);
  const speedTraces = useMemo(() => ready.map(({ pitch, trajectory }, i) => ({
    type: "scatter", mode: "lines", name: pitchLabel(pitch), x: trajectory.points.map((p) => p.time_s * 1000),
    y: trajectory.points.map((p) => p.speed_mps), line: { color: pitchColor(pitch.pitch_type), dash: i % 2 ? "dash" : "solid" },
  })), [ready]);
  return <div className="dashboard-grid tracking-grid">
    <Panel title="투구 궤적" note="실제 측정 파라미터를 바탕으로 재구성한 궤적" className="span-8">
      {tracks.length ? <FlightPlayer tracks={tracks} />
        : <p className="state">선택한 투구에 재구성 가능한 벡터가 없습니다. 사용 가능한 원본 위치는 아래에 표시합니다.</p>}
    </Panel>
    <Panel title="선택 투구" className="span-4" note="위치 m · 속도 m/s · 가속도 m/s²">
      {selected.map(({ pitch, trajectory }) => <article className="pitch-detail" key={pitch.pitch_id}>
        <h3><i style={{ background: pitchColor(pitch.pitch_type) }} />{pitchLabel(pitch)}</h3>
        <p>{labelPlayer(pitch.pitcher_name, pitch.pitch_id)} · {n(pitch.velocity_kmh)} km/h</p>
        <small>{pitch.game_date} · {pitch.inning}회 {pitch.inning_topbot} · {pitch.source}</small>
        {trajectory.status === "ready" ? <dl>
          <dt>시작 위치</dt><dd>{trajectory.origin_m.map(n).join(" / ")}</dd>
          <dt>초기 속도</dt><dd>{trajectory.velocity_mps.map(n).join(" / ")}</dd>
          <dt>가속도</dt><dd>{trajectory.acceleration_mps2.map(n).join(" / ")}</dd>
          <dt>기준면 / 비행시간</dt><dd>{trajectory.plane === "front" ? "앞면" : "중앙"} / {n(trajectory.duration_s * 1000)} ms</dd>
          <dt>원본 x와 오차</dt><dd>{n(trajectory.x_residual_m * 1000)} mm</dd>
          <dt>원본 높이</dt><dd>{n(trajectory.source_plate_z_m)} m · 중앙면 계산</dd>
          <dt>모델</dt><dd>{trajectory.model_version}</dd>
        </dl> : <p className="missing">{trajectory.reason} 원본 x / z: {n(pitch.plate_x_cm)} / {n(pitch.plate_z_cm)} cm</p>}
      </article>)}
    </Panel>
    {frontTraces.length > 0 && <Panel title="홈플레이트 통과 위치" className="span-6"
      note="궤적 종점과 원본 위치를 구분 · 기준면은 툴팁에 표시">
      <Plot label="홈플레이트 통과 위치" data={frontTraces} layout={axes("가로 x (m)", "높이 z (m)")} />
    </Panel>}
    {ready.length > 0 && <Panel title="비행 중 속도" className="span-6" note="벡터의 크기 · 재구성 시작점에서부터의 시간">
      <Plot label="비행 중 속도 그래프" data={speedTraces} layout={axes("경과 시간 (ms)", "속도 (m/s)")} />
    </Panel>}
  </div>;
}
