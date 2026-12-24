import { useMemo, useRef, useState } from "react";
import { api } from "../api/client.js";
import { Plot, axes } from "../components/Plot.jsx";
import { FlightPlayer, toFlightTrack } from "../components/PitchFlight.jsx";
import ReplayDetails, { inningLabel, pitchLabel } from "../components/ReplayDetails.jsx";
import {
  Heading, Pager, Panel, PitcherField, Result, SeasonField, Select, TeamOptions, labelPlayer, n, pitchColor,
  pitchSymbol, seasonRange, usePitchers, useRequest,
} from "../components/shared.jsx";

const isPitchId = (value) => /^[1-9]\d{0,9}$/.test(value) && Number(value) <= 2_147_483_647;
const PAGE_SIZE = 30;
const MAX_TRACKS = 5;
const CACHE_LIMIT = 64;

function useTrajectories(league, ids, source) {
  const cache = useRef(new Map());
  return useRequest(ids.length ? `${league}:${ids.join(",")}` : null, async (signal) => {
    const outcomes = await Promise.allSettled(ids.map(async (id) => {
      const key = `${league}:${id}`;
      const cached = cache.current.get(key);
      if (cached) return cached;
      const reply = await source.trajectory(id, { league }, signal);
      if (!signal.aborted) {
        cache.current.set(key, reply);
        if (cache.current.size > CACHE_LIMIT) cache.current.delete(cache.current.keys().next().value);
      }
      return reply;
    }));
    return {
      entries: outcomes.flatMap((item) => item.status === "fulfilled" ? [item.value] : []),
      failed: ids.filter((_, i) => outcomes[i].status === "rejected"),
    };
  });
}

export default function Tracking({ league, season, catalog, params, setFilters, link, source = api, embedded = false }) {
  const stage = useRef(null);
  const [playRequest, requestPlay] = useState(0);
  const [sequence, setSequence] = useState(null);
  const team = params.get("team") ?? "";
  const pitcher = params.get("player") ?? "";
  const pitchType = params.get("type") ?? "";
  const game = params.get("game") ?? "";
  const day = params.get("date") ?? "";
  const rawPage = Number(params.get("p") || 0);
  const page = Number.isSafeInteger(rawPage) && rawPage >= 0 && rawPage <= 10000 ? rawPage : 0;
  const teams = useRequest(`${league}:${season}`, (signal) => source.teams({ league, season }, signal));
  const pitchers = usePitchers(league, season, team, source);
  const games = useRequest(`${league}:${season}:${day}:${pitcher}:${team}`, (signal) =>
    source.games({ league, ...seasonRange(season), game_date: day, pitcher_id: pitcher, team, limit: pitcher ? 200 : 35 }, signal));
  const gamesInScope = games.data?.items ?? [];
  const currentGame = game || (!pitcher ? String(gamesInScope[0]?.game_id ?? "") : "");
  const typeKey = source.pitchTypes ? `${season}:${team}:${pitcher}:${currentGame}:${day}`
    : pitcher ? `${league}:${season}:${pitcher}` : null;
  const types = useRequest(typeKey, (signal) => source.pitchTypes
    ? source.pitchTypes({ season, team, pitcher_id: pitcher, game_id: currentGame, game_date: day }, signal)
    : source.pitchSummary(pitcher, { league, ...seasonRange(season) }, signal));
  const pitchTypes = [...new Set((types.data?.items ?? []).map((row) => row.pitch_type).filter(Boolean))].sort();
  const filters = { league, season, team, game_id: currentGame, pitcher_id: pitcher, game_date: day,
    pitch_type: pitchType, limit: PAGE_SIZE, offset: page * PAGE_SIZE };
  const pitches = useRequest(currentGame || pitcher ? JSON.stringify(filters) : null,
    (signal) => source.pitchList(filters, signal));
  const records = pitches.data?.items ?? [];
  const pinned = params.get("picks") ?? params.get("pitch");
  const initial = records.find((pitch) => pitch.replay_candidate) ?? records[0];
  const ids = [...new Set(pinned != null ? pinned.split(",").filter(isPitchId) : initial ? [String(initial.pitch_id)] : [])]
    .slice(0, MAX_TRACKS);
  const arcs = useTrajectories(league, ids, source);
  const toggle = (id) => {
    const value = String(id);
    const next = ids.includes(value) ? ids.filter((item) => item !== value) : [...ids, value].slice(0, MAX_TRACKS);
    setFilters({ pitch: null, picks: next.join(",") || "none" });
  };
  const change = (fields) => {
    setSequence(null);
    setFilters({ pitch: null, picks: null, p: null, ...fields });
  };
  const changePage = (next) => {
    setSequence(null);
    setFilters({ p: next, picks: ids.length ? ids.join(",") : pinned });
  };
  const sequenceIds = records.filter((row) => row.replay_candidate).map((row) => String(row.pitch_id));
  const sequenceIndex = sequence?.indexOf(ids[0]) ?? -1;
  const playNext = sequenceIndex >= 0 ? () => {
    const next = sequence[sequenceIndex + 1];
    if (next) setFilters({ pitch: next, picks: null });
    else setSequence(null);
  } : undefined;
  const startSequence = () => {
    if (!sequenceIds.length) return;
    setSequence(sequenceIds);
    setFilters({ pitch: sequenceIds[0], picks: null });
    requestPlay((value) => value + 1);
    stage.current?.scrollIntoView({ block: "start" });
  };
  const selected = arcs.data?.entries ?? [];
  const play = (id) => {
    setSequence(null);
    if (!ids.includes(String(id))) toggle(id);
    requestPlay((number) => number + 1);
    stage.current?.scrollIntoView({ block: "start" });
  };

  return <>
    {!embedded && <Heading eyebrow={`${league} · Pitch Tracking`} title="Pitch Tracking" actions={<div className="replay-heading-links">
      <a href={link("/players", { season, team, player: pitcher })}>Player Lab <span aria-hidden="true">↗</span></a>
    </div>}>{league} · 실제 투구의 트래킹 파라미터로 비행 경로를 재구성합니다.</Heading>}
    <section className="replay-filters" aria-label="리플레이 필터">
      <div className="filters">
        <SeasonField {...{ catalog, season }} setSeason={(value) => change({ season: value, team: null,
          game: null, date: null, player: null, type: null })} />
        <Select label="구단" value={team} onChange={(value) => change({ team: value, player: null, game: null, type: null })}>
          <TeamOptions rows={teams.data?.items ?? []} league={league} />
        </Select>
        <PitcherField request={pitchers} value={pitcher} empty="투수 선택"
          onChange={(value) => change({ player: value, game: null, type: null })} />
      </div>
      <details className="replay-extra-filters">
        <summary>경기·날짜·구종 필터</summary>
        <div className="filters">
          <label className="field"><span>경기 날짜</span><input type="date" value={day}
            min={seasonRange(season).start} max={seasonRange(season).end}
            onChange={(event) => change({ date: event.target.value, game: null })} /></label>
          <Select label="경기" value={currentGame} onChange={(value) => change({ game: value })}>
            <option value="">전체 경기</option>
            {currentGame && !gamesInScope.some((row) => String(row.game_id) === currentGame) &&
              <option value={currentGame}>경기 #{currentGame}</option>}
            {gamesInScope.map((row) => <option key={row.game_id} value={row.game_id}>
              {row.game_date} {row.away_team} @ {row.home_team}
            </option>)}
          </Select>
          {typeKey && !types.error ? <Select label="구종" value={pitchType} onChange={(value) => change({ type: value })}>
            <option value="">{types.loading ? "구종 불러오는 중…" : "전체 구종"}</option>
            {pitchType && !pitchTypes.includes(pitchType) && <option value={pitchType}>{pitchType}</option>}
            {pitchTypes.map((type) => <option key={type}>{type}</option>)}
          </Select> : <label className="field"><span>구종 코드</span><input placeholder="전체 구종" maxLength={8}
            value={pitchType} onChange={(event) => change({ type: event.target.value.toUpperCase() })} /></label>}
          <button className="subtle" onClick={() => change({ team: null, game: null, date: null, player: null, type: null })}>필터 초기화</button>
        </div>
      </details>
    </section>

    <div className="replay-grid replay-stage-anchor" ref={stage}>
      <Panel title="실제 선수 3D 리플레이" className="replay-stage"
        note="트래킹 파라미터 기반 재구성 · 실제 연속 측정 영상 아님">
        {sequenceIndex >= 0 && <div className="sequence-status">
          <strong>시퀀스 {sequenceIndex + 1}/{sequence.length}</strong>
          <button onClick={() => setSequence(null)}>시퀀스 종료</button>
        </div>}
        <Result request={arcs} empty="투수를 선택하거나 아래 투구 목록에서 재생할 투구를 고르세요.">{({ entries, failed }) =>
          <ReplayStage entries={entries} failed={failed} retry={arcs.retry} playRequest={playRequest} onEnded={playNext} />}
        </Result>
      </Panel>
      <Panel title="선택한 투구" className="replay-inspector" note={`선택 ${ids.length}/${MAX_TRACKS} · 구단은 경기 당시 수비팀`}>
        {selected.length ? <ReplayDetails entries={selected} onRemove={(id) => { setSequence(null); toggle(id); }} /> :
          <p className="footnote">투구를 선택하면 경기와 선수 정보를 확인할 수 있습니다.</p>}
      </Panel>
    </div>

    <Panel title="투구 목록" className="replay-library" note="투구를 누르면 재생 · 최대 5구 비교 · 시퀀스는 현재 페이지 기준"
      action={<button onClick={startSequence} disabled={sequenceIds.length < 2}>투구 시퀀스 재생</button>}>
      <Result request={pitches} empty="투수를 선택하면 해당 시즌의 투구를 조회합니다.">{() => records.length ? <>
        <div className="pitch-list">{records.map((pitch) => {
          const included = ids.includes(String(pitch.pitch_id));
          return <button key={pitch.pitch_id} aria-pressed={included}
            disabled={ids.length >= MAX_TRACKS && !included} onClick={() => play(pitch.pitch_id)}>
            <i style={{ background: pitchColor(pitch.pitch_type) }} />
            <span>{pitchLabel(pitch)} · {labelPlayer(pitch.pitcher_name, pitch.pitcher_id)}</span>
            <small>{pitch.game_date} · {inningLabel(pitch)} · {pitch.velocity_kmh == null ? "구속 N/A" : `${n(pitch.velocity_kmh)} km/h`}</small>
            <small>상대 타자 {pitch.batter_name ?? "N/A"} · 결과 {pitch.description ?? "N/A"}</small>
            {pitch.replay_candidate === false && <small>3D 미지원 · 투구 정보 조회 가능</small>}
          </button>;
        })}</div>
        <Pager page={page} count={records.length} size={PAGE_SIZE} onChange={changePage} />
      </> : <p className="state">선택한 조건의 투구가 없습니다.</p>}</Result>
    </Panel>
    {selected.length > 0 && <TrackingCharts selected={selected} />}
  </>;
}

function ReplayStage({ entries, failed, retry, playRequest, onEnded }) {
  const tracks = useMemo(() => entries.filter(({ trajectory }) => trajectory.status === "ready").map(toFlightTrack), [entries]);
  return <>
    {failed.length > 0 && <div className="state error" role="alert">
      <p>투구 {failed.map((id) => `#${id}`).join(", ")}의 불러오기에 실패했습니다.</p>
      <button onClick={retry}>다시 시도</button>
    </div>}
    {tracks.length ? <FlightPlayer key={tracks.map(({ id }) => id).join(",")} tracks={tracks} autoPlay playRequest={playRequest} onEnded={onEnded} />
      : entries.length > 0 && <p className="state">선택한 투구는 3D 재구성을 지원하지 않습니다. 투구 정보와 제공된 원본 좌표를 확인할 수 있습니다.</p>}
  </>;
}

function TrackingCharts({ selected }) {
  const ready = useMemo(() => selected.filter(({ trajectory }) => trajectory.status === "ready"), [selected]);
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
  if (!frontTraces.length && !ready.length) return null;
  return <div className="dashboard-grid tracking-charts">
    {frontTraces.length > 0 && <Panel title="홈플레이트 통과 위치" className="span-6"
      note="궤적 종점과 원본 위치를 구분 · 기준면은 툴팁에 표시">
      <Plot label="홈플레이트 통과 위치" data={frontTraces} layout={axes("가로 x (m)", "높이 z (m)")} />
    </Panel>}
    {ready.length > 0 && <Panel title="비행 중 속도" className="span-6" note="벡터의 크기 · 재구성 시작점에서부터의 시간">
      <Plot label="비행 중 속도 그래프" data={speedTraces} layout={axes("경과 시간 (ms)", "속도 (m/s)")} />
    </Panel>}
  </div>;
}
