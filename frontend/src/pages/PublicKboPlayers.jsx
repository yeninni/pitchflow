import { Heading, Panel, Result, Select, Table, n, teamLabel, useRequest } from "../components/shared.jsx";

async function read(path, signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}kbo-aggregates/${path}.json`, { signal });
  if (!response.ok) throw new Error(`KBO 공개 집계 HTTP ${response.status}`);
  return response.json();
}

export default function PublicKboPlayers({ params, setFilters }) {
  const catalog = useRequest("kbo-aggregates", (signal) => read("index", signal));
  const seasons = catalog.data?.seasons ?? [];
  const season = seasons.includes(params.get("season")) ? params.get("season") : seasons[0];
  const year = useRequest(season, (signal) => read(`${season}/index`, signal));
  const teams = year.data?.teams ?? [];
  const team = teams.includes(params.get("team")) ? params.get("team") : teams[0];
  const roster = useRequest(team && `${season}/${team}`, (signal) => read(`${season}/${team}/index`, signal));
  const players = roster.data?.players ?? [];
  const player = players.find((row) => String(row.id) === params.get("player")) ?? players[0];
  const details = useRequest(player && `${season}/${team}/${player.id}`, (signal) => read(`${season}/${team}/${player.id}`, signal));

  return <>
    <Heading title="Player Lab">KBO · 승인된 선수별 투구 집계</Heading>
    <Result request={catalog}>{({ reference }) => <>
      <p className="footnote">출처 KBO Play-by-Play · 공개 허가 근거 {reference}</p>
      <div className="filters">
        <Select label="시즌" value={season} onChange={(value) => setFilters({ season: value, team: null, player: null })}>
          {seasons.map((value) => <option key={value}>{value}</option>)}
        </Select>
        <Select label="구단" value={team ?? ""} onChange={(value) => setFilters({ team: value, player: null })}>
          {teams.map((value) => <option key={value} value={value}>{teamLabel("KBO", value)}</option>)}
        </Select>
        <Select label="투수" value={player?.id ?? ""} onChange={(value) => setFilters({ player: value })}>
          {players.map((row) => <option key={row.id} value={row.id}>{row.name ?? row.id} · {n(row.pitches)}구</option>)}
        </Select>
      </div>
      {(year.error || roster.error) ? <Result request={year.error ? year : roster}>{() => null}</Result> :
        <Result request={details} empty={year.loading || roster.loading ? "선수 목록을 불러오는 중…" : "공개된 선수 집계가 없습니다."}>
          {({ name, pitches, groups }) => <Panel title={name ?? "선수 기록"} note={`${n(pitches)}구 · 구속은 측정 표본 기준`}>
            <Table headers={["구종", "투구", "구속 표본", "평균 km/h", "최고 km/h"]}>
              {groups.map((row) => <tr key={row.type ?? "unknown"}><td>{row.type ?? "미분류"}</td><td>{n(row.pitches)}</td>
                <td>{n(row.measured)}</td><td>{n(row.average)}</td><td>{n(row.maximum)}</td></tr>)}
            </Table>
          </Panel>}
        </Result>}
    </>}</Result>
  </>;
}
