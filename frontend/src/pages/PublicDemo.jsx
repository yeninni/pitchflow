import { useMemo, useRef, useState } from "react";
import { loadPublicReplay } from "../api/publicReplay.js";
import { Heading, Metrics, Pager, Panel, Result, Select, Table, n, useRequest } from "../components/shared.jsx";
import PlayerSilhouette from "../components/PlayerSilhouette.jsx";
import SimulationDemo from "../components/SimulationDemo.jsx";
import CameraDemo from "../components/CameraDemo.jsx";
import ReplayDetails from "../components/ReplayDetails.jsx";
import { FlightPlayer, readFlightFile, toFlightTrack } from "../components/PitchFlight.jsx";
import Tracking from "./Tracking.jsx";

const names = {
  B: "볼", C: "루킹 스트라이크", F: "파울", H: "몸에 맞는 공", I: "고의 볼",
  K: "유형 미확인 스트라이크", L: "파울 번트", M: "헛스윙 번트", O: "번트 파울팁",
  P: "피치아웃", Q: "피치아웃 스윙", R: "피치아웃 파울", S: "헛스윙", T: "파울팁",
  U: "결과 미확인", X: "인플레이", Y: "피치아웃 인플레이",
};

async function loadDemo(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}retrosheet-2024-ws.json`, { signal });
  if (!response.ok) throw new Error(`Retrosheet HTTP ${response.status}`);
  const data = await response.json();
  if (data.version !== 1 || data.league !== "MLB") throw new Error("공개 경기 파일 형식을 지원하지 않습니다.");
  return data;
}

function labelGame(game, teams) {
  return `${game.date} · ${teams[game.away]} @ ${teams[game.home]}`;
}

function count(plays) {
  return plays.reduce((total, play) => total + play.codes.length, 0);
}

function ids(plays, role, players) {
  return [...new Set(plays.map((play) => play[role]))].sort((a, b) => players[a].localeCompare(players[b]));
}

function Bars({ title, note, rows }) {
  const max = Math.max(1, ...rows.map(([, total]) => total));
  return <Panel title={title} note={note} className="span-12">
    <ul className="demo-bars">{rows.map(([label, total]) => <li key={label}>
      <span>{label}</span><span className="bar-track" aria-hidden="true"><i style={{ width: `${100 * total / max}%` }} /></span>
      <strong>{n(total)}구</strong>
    </li>)}</ul>
  </Panel>;
}

function OutcomeBars({ plays }) {
  const byCode = new Map();
  for (const play of plays) {
    for (const code of play.codes) byCode.set(code, (byCode.get(code) ?? 0) + 1);
  }
  const rows = [...byCode].sort((a, b) => b[1] - a[1]).map(([code, total]) => [names[code], total]);
  return <Bars title="투구 결과 분포" note={`공개 표본 ${n(count(plays))}구 기준`} rows={rows} />;
}

function PlayTable({ plays, players }) {
  const [page, setPage] = useState(0);
  const size = 12;
  return <Panel title="투구 순서" note="득점·주루 등 세부 플레이 결과는 Retrosheet 원본 코드로 표시합니다.">
    <Table headers={["이닝", "투수", "타자", "투구 결과 순서", "플레이 코드"]}>
      {plays.slice(page * size, (page + 1) * size).map((play, index) => (
        <tr key={page * size + index}>
          <td>{play.inning}회{play.half === "top" ? " 초" : " 말"}</td>
          <td>{players[play.pitcher]}</td><td>{players[play.batter]}</td>
          <td>{Array.from(play.codes, (code) => names[code]).join(" → ")}</td><td><code>{play.event}</code></td>
        </tr>
      ))}
    </Table>
    <Pager page={page} count={plays.length} size={size} onChange={setPage} hasNext={(page + 1) * size < plays.length} />
  </Panel>;
}

function Matches({ data, path, params, setFilters, link }) {
  const [pitcherSearch, setPitcherSearch] = useState("");
  const [batterSearch, setBatterSearch] = useState("");
  const match = (id, query) => !query || players[id].toLowerCase().includes(query.trim().toLowerCase());
  const { games, players, teams } = data;
  const gameId = params.get("game");
  const game = games.find((row) => row.id === gameId) ?? games[0];
  const plays = games.flatMap((row) => row.plays);
  const pitchers = ids(plays, "pitcher", players);
  const defaultPitcher = pitchers.includes("flahj002") ? "flahj002" : pitchers[0];
  const pitcher = pitchers.includes(params.get("player")) ? params.get("player") : defaultPitcher;
  const pitcherPlays = plays.filter((play) => play.pitcher === pitcher);
  const batters = ids(pitcherPlays, "batter", players);
  const requestedBatter = params.get("batter");
  const batter = batters.includes(requestedBatter) ? requestedBatter : batters[0];
  const selected = path === "/games" ? game.plays : path === "/players" ? pitcherPlays : pitcherPlays.filter((play) => play.batter === batter);
  const innings = new Map();
  if (path === "/games") {
    for (const play of selected) {
      const label = `${play.inning}회 ${play.half === "top" ? "초" : "말"}`;
      innings.set(label, (innings.get(label) ?? 0) + play.codes.length);
    }
  }
  return <>
    {path === "/players" && <div className="public-player-profile">
      <PlayerSilhouette />
      <div><h2>{players[pitcher]}</h2>
        <ul className="meta-chips" aria-label="선수 정보"><li>Retrosheet</li><li>월드시리즈 투수 기록</li></ul></div>
    </div>}
    <div className="filters demo-filters">
      {path === "/games" ? (
        <Select label="경기" value={game.id} onChange={(value) => setFilters({ game: value })}>
          {games.map((row) => <option key={row.id} value={row.id}>{labelGame(row, teams)}</option>)}
        </Select>
      ) : (
        <><label className="field"><span>투수 이름 검색</span><input type="search" value={pitcherSearch}
          onChange={(event) => setPitcherSearch(event.target.value)} /></label>
        <Select label="투수" value={pitcher} onChange={(value) => setFilters({ player: value, batter: null })}>
          {pitchers.filter((id) => id === pitcher || match(id, pitcherSearch)).map((id) => <option key={id} value={id}>{players[id]}</option>)}
        </Select></>
      )}
      {path === "/matchup" && <><label className="field"><span>타자 이름 검색</span><input type="search" value={batterSearch}
        onChange={(event) => setBatterSearch(event.target.value)} /></label><Select label="타자" value={batter} onChange={(value) => setFilters({ batter: value })}>
        {batters.filter((id) => id === batter || match(id, batterSearch)).map((id) => <option key={id} value={id}>{players[id]}</option>)}
      </Select></>}
      {path === "/players" && <a className="button" href={link("/matchup", { player: pitcher })}>이 투수의 맞대결</a>}
    </div>
    <Metrics values={[
      ["기록된 투구", n(count(selected)), "Retrosheet 실제 결과 코드"],
      ["투수", n(ids(selected, "pitcher", players).length), "공개 표본 내 고유 투수"],
      ["타자", n(ids(selected, "batter", players).length), "공개 표본 내 고유 타자"],
      ["플레이 기록", n(selected.length), "투구 코드가 있는 플레이"],
    ]} />
    <div className="dashboard-grid">
      {path === "/games" && <Bars title="이닝별 투구 수" rows={[...innings]} />}
      <OutcomeBars plays={selected} />
    </div>
    <PlayTable key={`${path}:${game.id}:${pitcher}:${batter}`} plays={selected} players={players} />
  </>;
}

function LocalReplayFile() {
  const [loaded, setLoaded] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const version = useRef(0);
  const tracks = useMemo(() => loaded?.entries.map(toFlightTrack) ?? [], [loaded]);

  async function loadFile(event) {
    const file = event.currentTarget.files?.[0];
    if (!file) return;
    event.currentTarget.value = "";
    const revision = ++version.current;
    setError("");
    setLoading(true);
    try {
      const entries = await readFlightFile(file);
      if (revision === version.current) setLoaded({ name: file.name, entries, revision });
    } catch (cause) {
      if (revision === version.current) {
        setLoaded(null);
        setError(cause instanceof SyntaxError ? "JSON 파일을 읽을 수 없습니다." : cause.message);
      }
    } finally {
      if (revision === version.current) setLoading(false);
    }
  }

  return <details className="panel replay-stage advanced-replay">
      <summary>고급 옵션 · 승인된 JSON 열기</summary>
      <div className="replay-import">
        <p>승인된 궤적 파일을 브라우저 안에서 최대 5구까지 재생합니다.</p>
        <label className="field flight-file"><span>궤적 JSON 선택</span>
          <input type="file" accept=".json,application/json" onChange={loadFile} />
        </label>
      </div>
      {loading && <p className="state" role="status">궤적 파일을 확인하는 중입니다.</p>}
      {error && <p className="state error" role="alert">{error}</p>}
      {loaded && <div className="replay-grid imported-replay">
        <div><p className="footnote">로컬 파일 · {loaded.name} · 파일 제공자가 출처를 확인합니다.</p>
          <FlightPlayer key={loaded.revision} tracks={tracks} autoPlay /></div>
        <ReplayDetails entries={loaded.entries} />
      </div>}
  </details>;
}

function PublishedTracking({ config, league, params, setFilters, link }) {
  const { source } = config;
  const catalog = useRequest(league, (signal) => source.catalog({ league }, signal));
  return <>
    <p className="footnote published-replay-note">{config.mode === "api" ? "승인된 HTTPS API" : "승인된 공개 투구 표본"} · {config.approval}</p>
    <Result request={catalog}>{({ items }) => {
      if (!items.length) return <p className="state">{league}에서 공개 승인된 투구가 없습니다.</p>;
      const requested = params.get("season");
      const season = items.some((row) => String(row.season) === requested) ? requested : String(items[0].season);
      return <Tracking embedded {...{ source, league, season, params, setFilters, link }} catalog={items} />;
    }}</Result>
  </>;
}

export default function PublicDemo({ path, title, league, params, setFilters, link }) {
  const tracking = path === "/tracking";
  const replay = useRequest(tracking ? "public-replay" : null, loadPublicReplay);
  const tab = params.get("tab");
  const real = !tracking || tab === "real" || (tab !== "simulation" && Boolean(replay.data?.source));
  const demo = useRequest(league === "MLB" && real ? "retrosheet-2024-ws" : null, loadDemo);
  return <>
    <Heading eyebrow={`${league} · ${tracking ? "Pitch Tracking" : title}`} title={title}>{tracking ? "구종별 궤적을 비교하고 투구 장면을 재생하세요." : `${league} · 공개 정적 데모`}</Heading>
    {tracking && <div className="tracking-tabs" role="group" aria-label="투구 데이터 종류">
      <button aria-pressed={real} onClick={() => setFilters({ tab: "real" })}>실제 데이터</button>
      <button aria-pressed={!real} onClick={() => setFilters({ tab: "simulation" })}>3D 시뮬레이션</button>
    </div>}
    {tracking && (replay.loading || replay.error) && <Result request={replay}>{() => null}</Result>}
    {!real && (!replay.loading || tab === "simulation") && <SimulationDemo />}
    {real && <>
      {tracking && <div className="demo-tracking">
        {replay.data?.source && <PublishedTracking {...{ league, params, setFilters, link }} config={replay.data} />}
        {replay.data && !replay.data.source && <Panel title="실제 선수 3D 리플레이" className="replay-stage">
          <p>공개용 선수별 3D 트래킹의 재배포 권한을 확인하지 못했습니다. 대학 야구 공개 자료에는 파일 없이 재생할 수 있는 실측 표본이 있습니다.</p>
          <a className="button primary" href={link("/tracking", { league: "COLLEGE" })}>대학 야구 실측 리플레이</a>
        </Panel>}
        <CameraDemo />
        <LocalReplayFile />
      </div>}
      {league === "KBO" && <Panel title="KBO 공개 범위" note="공개 스냅샷에서 확인할 수 있는 범위">
        <div className="scope-panel">
          <p>KBO의 시즌 집계와 공개 선수 기록을 볼 수 있습니다. 이 화면의 선수별 상세 투구는 이용 범위를 확인 중입니다.</p>
          <ul className="scope-list">
            <li><strong>시즌 집계</strong><span>Overview · Data Engineering</span></li>
            <li><strong>선수 프로필</strong><span>Player Lab 정규시즌 기록</span></li>
            <li><strong>3D 투구 데모</strong><span>Pitch Tracking 가상 구종 비교</span></li>
          </ul>
          <div className="inline"><a className="button primary" href={link("/players")}>KBO 선수 검색</a>
            <a className="button" href={link(path, { league: "MLB", tab: tracking ? "real" : null })}>MLB 월드시리즈 데모 보기</a></div>
        </div>
      </Panel>}
      {league === "MLB" && <Result request={demo}>{(data) => <>
        <section className="demo-scope" aria-label="공개 데이터 범위">
          <strong>{data.competition} · {n(data.games.length)}경기 · {n(count(data.games.flatMap((game) => game.plays)))}구</strong>
          <p>실제 경기의 투구 결과 표본입니다. 구종, 구속, 좌표 및 운동 벡터는 이 자료에서 제공되지 않습니다.</p>
          <p lang="en">{data.source.notice}</p>
          <div className="inline"><a href={data.source.terms}>재배포 조건</a><a href={data.source.format}>기록 형식</a></div>
        </section>
        {path === "/tracking" ? (
          <details className="demo-scope">
            <summary>월드시리즈 투구 결과 분포</summary>
            <OutcomeBars plays={data.games.flatMap((game) => game.plays)} />
          </details>
        ) : <Matches {...{ data, path, params, setFilters, link }} />}
      </>}</Result>}
    </>}
  </>;
}
