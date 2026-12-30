import { useMemo, useState } from "react";
import {
  COLLEGE, callName, collegeReplay, collegeTeam, gameLabel, groupBy, halfLabel, isReady,
  loadCollege, pitchNames, playerName, scopeOf, velocityStats,
} from "../api/college.js";
import { LocationChart, MixChart, TrendChart, VelocityChart } from "../components/CollegeCharts.jsx";
import { Plot, axes, mint } from "../components/Plot.jsx";
import PlayerSilhouette from "../components/PlayerSilhouette.jsx";
import { Heading, Metrics, Pager, Panel, Result, Select, Table, n, percent, pitchColor, useRequest } from "../components/shared.jsx";
import Tracking from "./Tracking.jsx";

const replayParams = (p, data) => ({
  season: data.gameIndex.get(p.game).date.slice(0, 4), game: p.game, player: p.pitcher, pitch: p.id,
});
const profileParams = (p, data) => ({ season: data.gameIndex.get(p.game).date.slice(0, 4), player: p.pitcher });

function Search({ label, ids, value, onChange }) {
  const [query, setQuery] = useState("");
  const matches = ids.filter((id) => playerName(id).toLowerCase().includes(query.trim().toLowerCase()));
  const selectedOutside = value && ids.includes(value) && !matches.includes(value);
  return <div className="search-control">
    <label className="field"><span>{label} 검색</span><input type="search" placeholder="선수 ID" value={query}
      onChange={(event) => setQuery(event.currentTarget.value)} /></label>
    <Select label={label} value={value} onChange={onChange}>
      <option value="">선택</option>
      {selectedOutside && <option value={value}>{playerName(value)} (현재 선택)</option>}
      {matches.map((id) => <option key={id} value={id}>{playerName(id)}</option>)}
    </Select>
    {query && !matches.length && <p className="footnote" role="status">검색 결과가 없습니다.</p>}
  </div>;
}

function TeamField({ team, rows, onChange }) {
  const teams = [...new Set(rows.map((p) => p.team))].sort();
  return <Select label="구단" value={team} onChange={onChange}>
    <option value="">전체 구단</option>
    {teams.map((value) => <option key={value} value={value}>{collegeTeam(value)}</option>)}
  </Select>;
}

function CollegeOverview({ data, season, rows, seasonRows, team, setFilters, link }) {
  const [sort, setSort] = useState("average");
  const [min, setMin] = useState("10");
  const ranking = [...groupBy(rows, (p) => p.pitcher)].map(([id, pitches]) => ({
    id, count: pitches.length, ...velocityStats(pitches), recent: pitches.find(isReady),
    teams: [...new Set(pitches.map((p) => collegeTeam(p.team)))],
  })).filter((p) => p.samples >= Number(min) && p.samples)
    .sort((a, b) => b[sort] - a[sort]);
  const leading = ranking.find((item) => item.recent);
  const stats = velocityStats(rows);
  const timeline = groupBy(data.pitches.filter((p) => !team || p.team === team), (p) => data.gameIndex.get(p.game).date.slice(0, 4));
  const orderedTimeline = new Map([...timeline].sort(([a], [b]) => a.localeCompare(b)));
  const teams = [...groupBy(seasonRows, (p) => p.team)].map(([key, ps]) => ({ team: key, count: ps.length, ...velocityStats(ps) }));
  const linkSet = leading ? replayParams(leading.recent, data) : { season };
  const latest = [...new Set(rows.map((p) => data.gameIndex.get(p.game).date))].sort().at(-1);
  return <>
    <section className="portfolio-hero">
      <div>
        <p className="hero-label"><span className="status-dot" />TRACKMAN V3 · 공개 계측 자료</p>
        <h2>실제 투구를 기록에서<br />3D 리플레이까지</h2>
        <p className="hero-copy">미국 대학 야구 연습 경기의 구속, 구종, 플레이트 위치를 분석하고 개별 투구를 재생하세요.</p>
        <div className="inline"><a className="button primary" href={link("/tracking", linkSet)}>실측 3D 리플레이 열기 <span aria-hidden="true">→</span></a>
          <a className="button" href={link("/players", { season, player: leading?.id })}>선수 분석 열기</a></div>
      </div>
      <div className="hero-art" aria-hidden="true" />
      <div className="hero-board">
        <span className="hero-label">선택 시즌 · {season}</span>
        <strong>{n(rows.length)} <small>구</small></strong>
        <span>{n(new Set(rows.map((p) => p.game)).size)}경기 · {n(new Set(rows.map((p) => p.pitcher)).size)}명</span>
        <span>표본의 최근 경기일 · {latest ?? "—"}</span>
      </div>
    </section>
    <div className="filters portfolio-filters"><TeamField rows={seasonRows} team={team} onChange={(value) => setFilters({ team: value })} /></div>
    <Metrics values={[
      ["관측 경기", n(new Set(rows.map((p) => p.game)).size), "연습 경기 표본"],
      ["투수", n(new Set(rows.map((p) => p.pitcher)).size), "익명 선수 ID"],
      ["평균 구속", `${n(stats.average)} km/h`, `측정 ${n(stats.samples)}구`],
      ["3D 지원", n(rows.filter(isReady).length), "위치·속도·가속도 검증"],
    ]} />
    <div className="dashboard-grid">
      <TrendChart groups={orderedTimeline} title="연도별 평균 구속" xLabel="표본 연도" values={(ps) => velocityStats(ps).average} />
      <MixChart rows={rows} />
      <Panel title="구단별 구속 비교" className="span-6" note={`${season} · 수비 당시 구단 · 실측값 기준`}>
        <Plot label="구단별 평균 구속" data={[{ type: "bar", x: teams.map((r) => collegeTeam(r.team)),
          y: teams.map((r) => r.average), customdata: teams.map((r) => r.samples),
          marker: { color: teams.map((r) => r.team === team || !team ? mint : "#a9cdf7") },
          hovertemplate: "%{x} · %{y:.2f} km/h · %{customdata}구<extra></extra>" }]} layout={axes("수비 구단", "평균 구속 (km/h)")}
          onPick={(point) => point && setFilters({ team: teams[point.pointIndex]?.team })} />
      </Panel>
      <LocationChart rows={rows} title="투구 위치 분포" />
      <Panel title="투수 구속 순위" className="span-12" note="상위 12명 · 구속 측정 표본 기준"
        action={<div className="inline"><Select label="정렬" value={sort} onChange={setSort}>
          <option value="average">평균 구속</option><option value="max">최고 구속</option></Select>
          <label className="field"><span>최소 측정 투구</span><input type="number" min="1" value={min} onChange={(e) => setMin(e.target.value)} /></label>
        </div>}>
        {leading && <div className="portfolio-featured">
          <PlayerSilhouette size={52} />
          <div><strong>{playerName(leading.id)}</strong><small>{leading.teams.join(" · ")} · 평균 {n(leading.average)} km/h</small></div>
          <a href={link("/players", { player: leading.id, season })}>선수 기록</a>
          <a href={link("/tracking", linkSet)}>투구 리플레이</a>
        </div>}
        <Table headers={["투수", "구단", "측정 구수", "평균 km/h", "최고 km/h"]}>{ranking.slice(0, 12).map((item) => <tr key={item.id}>
          <td><a href={link("/players", { season, player: item.id })}>{playerName(item.id)}</a></td>
          <td>{item.teams.join(", ")}</td><td>{n(item.samples)}</td><td>{n(item.average)}</td><td>{n(item.max)}</td>
        </tr>)}</Table>
      </Panel>
    </div>
  </>;
}

function PitchTable({ rows, data, link, title = "투구 기록" }) {
  const [page, setPage] = useState(0);
  const size = 12;
  if (!rows.length) return <p className="state">투구가 없습니다.</p>;
  return <Panel title={title} note={`${n(rows.length)}구 · 구속 km/h`}>
    <Table headers={["경기", "이닝", "투수 / 타자", "구종", "구속", "볼카운트", "투구 결과", "리플레이"]}>
      {rows.slice(page * size, (page + 1) * size).map((p) => <tr key={p.id}>
        <td><a href={link("/games", { season: data.gameIndex.get(p.game).date.slice(0, 4), game: p.game })}>
          {data.gameIndex.get(p.game).date} #{p.game}</a></td>
        <td>{p.inning}회 {halfLabel(p.half)} · {p.pa}타석</td>
        <td><a href={link("/players", profileParams(p, data))}>{p.pitcher}</a> / {p.batter}</td>
        <td><span className="pitch-chip"><i style={{ background: pitchColor(p.type) }} />{pitchNames[p.type]}</span></td>
        <td>{n(p.velocity)}</td><td>{p.balls}–{p.strikes}</td><td>{callName(p.call)}</td>
        <td>{isReady(p) ? <a href={link("/tracking", replayParams(p, data))}>3D 재생</a> : "미지원"}</td>
      </tr>)}
    </Table>
    <Pager page={page} size={size} count={rows.length} hasNext={(page + 1) * size < rows.length} onChange={setPage} />
  </Panel>;
}

function CollegePlayers({ data, season, rows, seasonRows, team, params, setFilters, link }) {
  const pitchers = groupBy(rows, (p) => p.pitcher);
  const ids = [...pitchers.keys()].sort();
  const selected = pitchers.has(params.get("player")) ? params.get("player") : ids[0] ?? "";
  const comparison = pitchers.has(params.get("compare")) && params.get("compare") !== selected ? params.get("compare") : "";
  const pitches = pitchers.get(selected) ?? [];
  const compare = pitchers.get(comparison);
  const first = pitches.find(isReady);
  const stats = velocityStats(pitches);
  const full = data.pitches.filter((p) => p.pitcher === selected);
  const bySeason = [...groupBy(full, (p) => data.gameIndex.get(p.game).date.slice(0, 4))].sort(([a], [b]) => a.localeCompare(b));
  const byGame = new Map([...groupBy(pitches, (p) => p.game)]
    .sort(([a], [b]) => b - a).map(([id, ps]) => [`${data.gameIndex.get(id).date} #${id}`, ps]));
  return <>
    <div className="filters portfolio-filters">
      <TeamField rows={seasonRows} team={team} onChange={(value) => setFilters({ team: value, player: null, compare: null })} />
      <Search key={team} label="투수" ids={ids} value={selected} onChange={(player) => setFilters({ player, compare: player === comparison ? null : comparison })} />
      <Select label="비교 투수" value={comparison} onChange={(value) => setFilters({ compare: value })}>
        <option value="">비교 안 함</option>{ids.filter((id) => id !== selected).map((id) => <option key={id}>{id}</option>)}
      </Select>
    </div>
    {!selected ? <p className="state">선택 조건에 투수가 없습니다.</p> : <>
      <section className="portfolio-profile">
        <PlayerSilhouette size={76} />
        <div><h2>{playerName(selected)}</h2>
          <ul className="meta-chips" aria-label="선수 정보">
            <li>{[...new Set(pitches.map((p) => collegeTeam(p.team)))].join(", ")}</li>
            <li>{pitches.find((p) => p.hand)?.hand === "Right" ? "우투" :
              pitches.find((p) => p.hand)?.hand === "Left" ? "좌투" : "투구손 미제공"}</li>
          </ul>
        </div>
        <div className="inline">
          {first && <a className="button primary" href={link("/tracking", replayParams(first, data))}>3D 리플레이</a>}
          <a className="button" href={link("/matchup", { season, player: selected })}>맞대결 분석</a>
        </div>
      </section>
      <Metrics values={[
        ["투구", n(pitches.length), `${n(byGame.size)}경기`],
        ["평균 구속", `${n(stats.average)} km/h`, `${n(stats.samples)}구 계측`],
        ["최고 구속", `${n(stats.max)} km/h`, "현재 선택 조건"],
        ["구종", n(new Set(pitches.map((p) => p.type)).size), "운영자 분류"],
      ]} />
      <div className="dashboard-grid">
        <MixChart rows={pitches} comparison={compare} />
        <VelocityChart rows={pitches} />
        <LocationChart rows={pitches} />
        <Panel title="투구 시작 위치" className="span-6" note="계측 릴리스 좌표 · cm · 점을 선택해 3D 보기">
          <Plot label="릴리스 산점도" data={[...groupBy(pitches.filter((p) => p.release.every(Number.isFinite)), (p) => p.type)].map(([type, ps]) => ({
            name: pitchNames[type], type: "scatter", mode: "markers", x: ps.map((p) => p.release[0]), y: ps.map((p) => p.release[1]),
            customdata: ps.map((p) => p.id), marker: { color: pitchColor(type), size: 7, opacity: .7 },
          }))} layout={axes("릴리스 좌우 (cm)", "릴리스 높이 (cm)")}
            onPick={(point) => { const p = pitches.find((p) => p.id === point?.customdata); if (p && isReady(p)) window.location.hash = link("/tracking", replayParams(p, data)); }} />
        </Panel>
        <TrendChart groups={byGame} title="경기별 평균 구속" xLabel="경기" values={(ps) => velocityStats(ps).average} />
        <Panel title={compare ? "투수 비교" : "연도별 투구 기록"} className="span-6" note="구속은 제공된 값만 집계합니다.">
          <Table headers={[compare ? "투수" : "연도", "투구", "구속 표본", "평균 km/h", "최고 km/h"]}>
            {(compare ? [[selected, pitches], [comparison, compare]] : bySeason).map(([key, ps]) => {
              const v = velocityStats(ps);
              return <tr key={key}><td>{key}</td><td>{n(ps.length)}</td><td>{n(v.samples)}</td><td>{n(v.average)}</td><td>{n(v.max)}</td></tr>;
            })}
          </Table>
        </Panel>
      </div>
      <PitchTable key={`${selected}:${season}:${team}`} rows={pitches} {...{ data, link }} title="선수별 투구 기록" />
    </>}
  </>;
}

function Sequence({ rows, data, link }) {
  const groups = [...groupBy(rows, (p) => `${p.game}:${p.inning}:${p.half}:${p.pa}:${p.batter}`)];
  const target = groups[0]?.[0];
  const plays = groups[0]?.[1];
  const [key, select] = useState(target);
  const [picked, pick] = useState(null);
  const selected = groups.find(([id]) => id === key)?.[1] ?? plays;
  if (!selected?.length) return null;
  const p0 = selected[0];
  const row = selected.find((p) => p.id === picked) ?? p0;
  return <div className="dashboard-grid">
    <LocationChart rows={selected} mode="sequence" title="타석 투구 위치" selected={row.id} onReplay={pick} />
    <Panel title="타석 투구 시퀀스" note={`타자 ${p0.batter} · ${p0.inning}회 ${halfLabel(p0.half)}`} className="span-6"
      action={<Select label="타석" value={key} onChange={(value) => { select(value); pick(null); }}>
        {groups.map(([id, [p]]) => <option key={id} value={id}>{data.gameIndex.get(p.game).date} #{p.game} · {p.inning}회 {halfLabel(p.half)} {p.pa}타석</option>)}
      </Select>}>
      <ol className="sequence-list">{selected.map((p) => <li key={p.id}>
        <button aria-pressed={row.id === p.id} onClick={() => pick(p.id)}>
          <span className="sequence-no" style={{ background: pitchColor(p.type) }}>{p.ordinal}</span>
          <span><strong>{callName(p.call)}</strong><small>{pitchNames[p.type]} · {n(p.velocity)} km/h</small></span>
          <span>{p.balls}–{p.strikes}</span>
        </button>
      </li>)}</ol>
      {isReady(row) && <a className="button primary" href={link("/tracking", replayParams(row, data))}>선택 투구 3D 재생</a>}
    </Panel>
  </div>;
}

const swings = new Set(["StrikeSwinging", "FoulBall", "InPlay"]);
const whiffCount = (rows) => rows.filter((p) => p.call === "StrikeSwinging").length;
const swingCount = (rows) => rows.filter((p) => swings.has(p.call)).length;

function CollegeMatchup({ data, season, rows, params, setFilters, link }) {
  const pitchers = groupBy(rows, (p) => p.pitcher);
  const pitcherIds = [...pitchers.keys()].sort();
  const pitcher = pitchers.has(params.get("player")) ? params.get("player") : pitcherIds[0];
  const batters = groupBy(pitchers.get(pitcher) ?? [], (p) => p.batter);
  const batterIds = [...batters.keys()].sort((a, b) => batters.get(b).length - batters.get(a).length);
  const batter = batters.has(params.get("batter")) ? params.get("batter") : batterIds[0];
  const selected = batters.get(batter) ?? [];
  const byCount = [...groupBy(selected, (p) => `${p.balls}–${p.strikes}`)].sort(([a], [b]) => a.localeCompare(b));
  const byType = [...groupBy(selected, (p) => p.type)].sort((a, b) => b[1].length - a[1].length);
  const swingsAll = swingCount(selected);
  return <>
    <div className="filters portfolio-filters">
      <Search label="투수" ids={pitcherIds} value={pitcher ?? ""} onChange={(player) => setFilters({ player, batter: null })} />
      <Search key={pitcher} label="타자" ids={batterIds} value={batter ?? ""} onChange={(value) => setFilters({ batter: value })} />
    </div>
    <div className="versus-card">
      <div><PlayerSilhouette /><div><small>투수</small><strong>{pitcher ? playerName(pitcher) : "—"}</strong></div></div>
      <span aria-hidden="true">VS</span>
      <div><PlayerSilhouette role="batter" /><div><small>타자</small><strong>{batter ? playerName(batter) : "—"}</strong></div></div>
    </div>
    <Metrics values={[
      ["맞대결 투구", n(selected.length), `${n(new Set(selected.map((p) => p.game)).size)}경기`],
      ["헛스윙", n(whiffCount(selected)), `스윙 표본 ${n(swingsAll)}구`],
      ["헛스윙률", percent(whiffCount(selected), swingsAll), "헛스윙 ÷ 스윙"],
      ["인플레이", n(selected.filter((p) => p.call === "InPlay").length), "관측된 타구"],
    ]} />
    <div className="dashboard-grid">
      <LocationChart rows={selected.filter((p) => p.call === "StrikeSwinging")} mode="outcome" title="헛스윙 코스"
        onReplay={(id) => { const p = selected.find((p) => p.id === id); if (p && isReady(p)) window.location.hash = link("/tracking", replayParams(p, data)); }} />
      <Panel title="구종별 상대 성적" className="span-6" note="소표본은 투구 및 스윙 수와 함께 읽으세요.">
        <Table headers={["구종", "투구", "스윙", "헛스윙률", "인플레이", "안타"]}>
          {byType.map(([type, ps]) => <tr key={type}>
            <td>{pitchNames[type]}</td><td>{ps.length}</td><td>{swingCount(ps)}</td><td>{percent(whiffCount(ps), swingCount(ps))}</td>
            <td>{ps.filter((p) => p.call === "InPlay").length}</td>
            <td>{ps.filter((p) => ["Single", "Double", "Triple", "HomeRun"].includes(p.result)).length}</td>
          </tr>)}
        </Table>
      </Panel>
      <Panel title="볼카운트별 구종 선택" className="span-12" note="투구 전 볼–스트라이크">
        <Table headers={["카운트", "투구", ...byType.map(([type]) => pitchNames[type])]}>{byCount.map(([key, ps]) => <tr key={key}>
          <td>{key}</td><td>{ps.length}</td>{byType.map(([type]) => <td key={type}>{ps.filter((p) => p.type === type).length}</td>)}
        </tr>)}</Table>
      </Panel>
    </div>
    <Sequence key={`${season}:${pitcher}:${batter}`} rows={selected} {...{ data, link }} />
  </>;
}

function GameTimeline({ rows, data, link }) {
  const halves = [...groupBy(rows, (p) => `${p.inning}회 ${halfLabel(p.half)}`)];
  const changes = rows.filter((p, i) => {
    if (!i) return true;
    const prev = rows.slice(0, i).findLast((other) => other.half === p.half);
    return !prev || prev.pitcher !== p.pitcher;
  });
  return <div className="dashboard-grid">
    <Panel title="이닝별 경기 타임라인" note="기록된 득점과 투구 수" className="span-6">
      <ol className="game-timeline">{halves.map(([label, ps]) => <li key={label}><strong>{label}</strong>
        <span>{n(ps.length)}구</span><span>{n(ps.reduce((sum, p) => sum + p.runs, 0))}득점</span>
      </li>)}</ol>
    </Panel>
    <Panel title="투수 등판·교체" note="같은 초·말에서 기록된 투수가 바뀐 첫 투구" className="span-6">
      <ol className="game-timeline">{changes.map((p) => <li key={p.id}><strong>{p.inning}회 {halfLabel(p.half)} · {p.seq}구째</strong>
        <a href={link("/players", profileParams(p, data))}>{playerName(p.pitcher)}</a>
        <span>{collegeTeam(p.team)}</span>
      </li>)}</ol>
    </Panel>
  </div>;
}

function GameVelocity({ rows, data, link }) {
  const grouped = [...groupBy(rows.filter((p) => Number.isFinite(p.velocity)), (p) => p.pitcher)];
  return <Panel title="경기 투구 순번별 구속" note="계측값 · 점을 누르면 해당 투구 재생" className="span-6">
    <Plot label="경기 투구 순번별 구속" data={grouped.map(([id, ps]) => ({
      name: id, type: "scatter", mode: "markers", x: ps.map((p) => p.seq), y: ps.map((p) => p.velocity),
      customdata: ps.map((p) => p.id), marker: { size: 8, opacity: .75, color: ps.map((p) => pitchColor(p.type)) },
      hovertemplate: "%{x}구째 · %{y:.1f} km/h<br>투수 %{fullData.name}<extra></extra>",
    }))} layout={{ ...axes("경기 투구 순번", "km/h"), showlegend: false }} onPick={(point) => {
      const p = rows.find((p) => p.id === point?.customdata);
      if (p && isReady(p)) window.location.hash = link("/tracking", replayParams(p, data));
    }} />
  </Panel>;
}

function CollegeGames({ data, season, params, setFilters, link }) {
  const date = params.get("date") ?? "";
  const team = params.get("team") ?? "";
  const seasonGames = data.games.filter((g) => g.date.startsWith(season));
  const matches = seasonGames.filter((g) => (!date || g.date === date) && (!team || g.teams.includes(team)));
  const game = matches.find((g) => String(g.id) === params.get("game")) ?? matches[0];
  const rows = data.pitches.filter((p) => p.game === game?.id);
  const teams = [...new Set(seasonGames.flatMap((g) => g.teams))].sort();
  return <>
    <div className="filters portfolio-filters">
      <Select label="구단" value={team} onChange={(value) => setFilters({ team: value, game: null })}>
        <option value="">전체 구단</option>{teams.map((id) => <option key={id} value={id}>{collegeTeam(id)}</option>)}
      </Select>
      <label className="field"><span>경기 날짜</span><input type="date" value={date}
        onChange={(event) => setFilters({ date: event.target.value, game: null })} /></label>
      <Select label="경기" value={String(game?.id ?? "")} onChange={(value) => setFilters({ game: value })}>
        {!matches.length && <option value="">경기 없음</option>}
        {matches.map((g) => <option key={g.id} value={g.id}>{gameLabel(g)}</option>)}
      </Select>
      <button onClick={() => setFilters({ team: null, date: null, game: null })}>필터 초기화</button>
    </div>
    {game ? <>
      <div className="score-card"><div><small>공개 연습 경기 #{game.id}</small><h2>{game.teams.map(collegeTeam).join(" vs ")}</h2><p>{game.date}</p></div>
        <div><small>관측 득점 · 초 / 말</small><strong>{game.runs.join(" : ")}</strong></div></div>
      <GameTimeline {...{ rows, data, link }} />
      <div className="dashboard-grid"><GameVelocity {...{ rows, data, link }} /><MixChart rows={rows} /></div>
      <Sequence key={`sequence:${game.id}`} {...{ rows, data, link }} />
      <PitchTable key={`pitches:${game.id}`} {...{ rows, data, link }} />
    </> : <p className="state">선택한 날짜와 구단의 경기가 없습니다.</p>}
  </>;
}

async function loadEngineering(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}portfolio-evidence.json`, { signal });
  if (!response.ok) throw new Error(`운영 검증 기록 HTTP ${response.status}`);
  return response.json();
}

function EngineeringEvidence() {
  const evidence = useRequest("portfolio-evidence", loadEngineering);
  return <Result request={evidence}>{(run) => <>
    <Panel title="DB와 API 대사" className="span-12" note={`${run.recorded_at} · 개발 PostgreSQL · 공개 서빙 트래픽과 독립`}>
      <Table headers={["리그", "DB 투구", "API 투구", "경기", "투구 키 중복", "투구–트래킹 누락"]}>
        {run.reconciliation.map((row) => <tr key={row.league}><td>{row.league}</td><td>{n(row.db_pitches)}</td>
          <td>{n(row.api_pitches)}</td><td>{n(row.games)}</td><td>{n(row.duplicates)}</td>
          <td>{n(row.missing_tracking_rows)}</td></tr>)}
      </Table>
    </Panel>
    <div className="dashboard-grid">
      <Panel title="로컬 HTTP 실측" className="span-7" note={`경로별 ${run.http.samples}회 · 예열 제외 · p95 nearest-rank`}>
        <Table headers={["조회 경로", "p50 ms", "p95 ms"]}>{run.http.items.map((r) => <tr key={r.path}>
          <td><code>{r.path}</code></td><td>{n(r.p50_ms)}</td><td>{n(r.p95_ms)}</td>
        </tr>)}</Table>
      </Panel>
      <Panel title="SQL 실행 계획" className="span-5" note="EXPLAIN (ANALYZE, BUFFERS) · 경기별 투구 50행">
        <dl className="engineering-facts">
          <div><dt>계획</dt><dd>{n(run.sql.planning_ms)} ms</dd></div>
          <div><dt>실행</dt><dd>{n(run.sql.execution_ms)} ms</dd></div>
          <div><dt>인덱스</dt><dd>{run.sql.indexes.join(", ")}</dd></div>
        </dl>
      </Panel>
    </div>
    <Panel title="검증 및 재처리" note="PostgreSQL 격리 스키마에서 실행한 실제 테스트">
      <p>{run.tests.total}개 중 {run.tests.passed}개 통과 · 실패 {run.tests.failures} · 건너뜀 {run.tests.skipped}</p>
      <ul className="sources">{run.tests.idempotency.map((test) => <li key={test}>{test}</li>)}</ul>
    </Panel>
  </>}</Result>;
}

function CollegeEngineering({ data, snapshot, link }) {
  const q = data.quality;
  return <>
    <div className="pipeline-chain" aria-label="PITCHFLOW 파이프라인">
      {[
        ["01", "공개 원본", "Mendeley · Retrosheet"],
        ["02", "검증", "SHA-256 · 단위 · 복합키"],
        ["03", "정규화", "투구 · 경기 · 운동 벡터"],
        ["04", "서빙", "공개 스냅샷 · 개발 FastAPI"],
      ].map(([id, title, description]) => <div key={id}><span>{id}</span><strong>{title}</strong><small>{description}</small></div>)}
    </div>
    <Metrics values={[
      ["원본 스키마", `${q.columns}개 컬럼`, "TrackMan V3 · Mendeley v3"],
      ["검증된 투구", n(q.rows), "공개 이벤트 스냅샷 수록"],
      ["게임 내 키 중복", q.duplicates, "경기 + 투구 순번"],
      ["플레이트 오차 p95", `${n(q.p95_residual_cm)} cm`, `벡터 제공 ${n(q.rows - q.vector_missing)}구`],
    ]} />
    <div className="dashboard-grid">
      <Panel title="원본 → 공개 스냅샷 대사" className="span-6" note="TrackMan 자료는 PostgreSQL KBO·MLB 적재와 별도입니다.">
        <Table headers={["검증 항목", "건수"]}>
          {[
            ["CSV 원본 행", q.rows], ["스냅샷 투구", data.pitches.length], ["운동 벡터 결측", q.vector_missing],
            ["교차점 오차 2cm 초과", q.crossing_failed], ["경기 날짜 이상 코드", q.date_anomalies], ["중복 키", q.duplicates],
          ].map(([label, value]) => <tr key={label}><td>{label}</td><td>{n(value)}</td></tr>)}
        </Table>
        <p className="footnote">실측 누락 5행의 날짜 코드 1900-01-04는 검증된 경기 순번으로 연결했습니다. 계측은 결측으로 보존했습니다.</p>
      </Panel>
      <Panel title="데이터베이스 ERD" className="span-6" note="개발 PostgreSQL의 외래 키 관계">
        <div className="erd-rows" role="list">
          <p role="listitem"><code>games</code><span>1 → N</span><code>pitches</code><span>N ← 1</span><code>players</code></p>
          <p role="listitem"><code>pitches</code><span>1 → 0..1</span><code>tracking_data / pitch_context</code></p>
          <p role="listitem"><code>etl_runs</code><span>1 → N</span><code>quality_checks / rejected_records</code></p>
        </div>
        <a href="https://github.com/yeninni/pitchflow/blob/main/docs/erd.md">전체 ERD 및 키 정의</a>
      </Panel>
      <Panel title="원본 컬럼별 결측률" className="span-12" note="빈 문자열 기준 · 원본 3,344행">
        <Table headers={["컬럼", "표준 필드", "결측", "결측률"]}>{q.missing.map((col) => <tr key={col.name}>
          <td>{col.name}</td><td>{col.field}</td><td>{n(col.empty)}</td><td>{percent(col.empty, q.rows, 2)}</td>
        </tr>)}</Table>
        <details><summary>원본 141개 컬럼 펼치기</summary>
          <Table headers={["원본 컬럼", "결측", "결측률"]}>{q.raw_missing.map(([name, empty]) =>
            <tr key={name}><td>{name}</td><td>{n(empty)}</td><td>{percent(empty, q.rows, 2)}</td></tr>)}</Table>
        </details>
      </Panel>
    </div>
    <EngineeringEvidence />
    <Result request={snapshot}>{(stats) => <>
      <Panel title="KBO · MLB 데이터 커버리지" note={`UTC ${stats.captured_at.slice(0, 10)} 집계`}>
        <Table headers={["리그", "시즌", "경기", "투구", "구속 제공", "위치 제공", "벡터 제공"]}>{stats.seasons.map((s) => <tr key={s.league + s.season}>
          <td>{s.league}</td><td>{s.season}</td><td>{n(s.games)}</td><td>{n(s.pitches)}</td><td>{percent(s.velocity_samples, s.pitches, 2)}</td>
          <td>{percent(s.plate_samples, s.pitches, 2)}</td><td>{percent(s.vector_samples, s.pitches, 2)}</td>
        </tr>)}</Table>
      </Panel>
      <Panel title="ETL 실행 이력" note="운영 데이터의 공개 범위 · 실행 상태별 합계">
        <Table headers={["리그", "상태", "실행", "삽입", "격리"]}>{stats.runs.map((r) => <tr key={r.league + r.status}>
          <td>{r.league}</td><td>{r.status}</td><td>{n(r.runs)}</td><td>{n(r.inserted)}</td><td>{n(r.rejected)}</td>
        </tr>)}</Table>
        <div className="inline"><a href={link("/data", { league: "KBO" })}>KBO 출처·버전</a>
          <a href={link("/data", { league: "MLB" })}>MLB 출처·버전</a>
          <a href="https://github.com/yeninni/pitchflow/blob/main/docs/source_audit.md">출처 검증 기록</a></div>
      </Panel>
    </>}</Result>
  </>;
}

function CollegeContent({ data, path, params, setFilters, link, snapshot, title }) {
  const seasons = [...new Set(data.games.map((g) => g.date.slice(0, 4)))].sort().reverse();
  const catalog = seasons.map((season) => ({ season }));
  const season = seasons.includes(params.get("season")) ? params.get("season") : seasons[0];
  const seasonRows = useMemo(() => scopeOf(data, season), [data, season]);
  const team = params.get("team") ?? "";
  const rows = team ? seasonRows.filter((p) => p.team === team) : seasonRows;
  const source = useMemo(() => collegeReplay(data), [data]);
  const common = { data, season, rows, seasonRows, team, params, setFilters, link };
  const changeSeason = (value) => setFilters({ season: value, team: null, player: null, compare: null,
    game: null, date: null, batter: null, type: null });
  return <>
    <Heading title={title} actions={path !== "/tracking" && path !== "/data" &&
      <Select label="시즌" value={season} onChange={changeSeason}>
        {seasons.map((value) => <option key={value}>{value}</option>)}
      </Select>}>
      대학 야구 공개 실측 · 익명 ID · {data.quality.games}경기 {n(data.quality.rows)}구
    </Heading>
    {path === "/" && <CollegeOverview {...common} />}
    {path === "/players" && <CollegePlayers {...common} />}
    {path === "/matchup" && <CollegeMatchup {...common} />}
    {path === "/games" && <CollegeGames {...common} />}
    {path === "/tracking" && <>
      <Tracking {...{ season, source, catalog, params, setFilters, link }} league={COLLEGE} embedded />
      <p className="footnote">공의 비행 경로를 원본 다항식으로 재구성했습니다. 그려진 스트라이크존은 고정 참고 범위입니다.</p>
      <div className="inline"><a href={link("/tracking", { league: "MLB", tab: "simulation" })}>가상 3D 시뮬레이션</a>
        <a href={link("/tracking", { league: "MLB", tab: "real" })}>카메라 실험의 2D 궤적 / 고급 JSON</a></div>
    </>}
    {path === "/data" && <CollegeEngineering {...{ data, snapshot, link }} />}
    <footer className="data-attribution">
      <p>{data.source.author} · <a href={data.source.doi}>Optical Tracking Data from College Baseball Scrimmages, v{data.source.revision}</a>
        {" · "}<a href={data.source.license}>CC BY 4.0</a></p>
      <details><summary>익명화 및 변경 범위</summary>
      <p>미국 대학 야구 연습 경기의 TrackMan V3 계측 자료입니다. 구단·선수와 날짜는 제공자가 익명화했습니다.
        공식 전적, 선수 실명, 타자별 스트라이크존 높이, 신체 동작은 제공되지 않습니다.</p>
      <p>변경 범위는 컬럼 선별, 날짜·키 정규화, 단위 변환, 집계 및 투구 궤적 재구성입니다.</p>
      </details>
    </footer>
  </>;
}

export default function CollegePortfolio(props) {
  const request = useRequest("college-portfolio", loadCollege);
  return <Result request={request}>{(data) => <CollegeContent {...props} data={data} />}</Result>;
}
