import { SpotArt } from "../components/PlayerSilhouette.jsx";
import { Plot, axes, chartMuted, mint } from "../components/Plot.jsx";
import { Heading, Metrics, Panel, Select, Table, n, percent } from "../components/shared.jsx";

export default function PublicSnapshot({ path, title, league, season, setFilters, link, snapshot }) {
  const rows = snapshot.seasons.filter((row) => row.league === league);
  const selected = rows.find((row) => String(row.season) === season);
  const captured = Object.fromEntries(new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Seoul", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(snapshot.captured_at)).map(({ type, value }) => [type, value]));
  const tag = `${captured.year}-${captured.month}-${captured.day} ${captured.hour}:${captured.minute}`;
  const capturedDate = new Date(snapshot.captured_at).toISOString().slice(0, 10);
  const runs = snapshot.runs.filter((row) => row.league === league);
  const total = (key) => runs.reduce((sum, row) => sum + (row[key] ?? 0), 0);
  return <>
    <Heading title={title}>{league} · 공개 스냅샷 · {tag} KST</Heading>
    {path === "/" && league === "KBO" && <div className="quick-grid">
      <section className="portfolio-featured" aria-label="KBO 선수 분석">
        <SpotArt name="search" size={64} />
        <div><h2>KBO 선수 분석</h2><small>10개 구단 투수의 정규시즌 성적</small></div>
        <a className="button primary" href={link("/players")}>KBO 선수 검색</a>
        <a href={link("/players", { profile: "Q31180692" })}>곽빈 프로필</a>
      </section>
      <section className="tracking-feature">
        <SpotArt name="spot" size={64} />
        <div><h2>3D 투구 시뮬레이션</h2><p>가상 투구로 구종별 궤적과 카메라 시점을 비교하세요.</p>
          <div className="inline"><a href={link("/tracking", { tab: "real" })}>실제 선수 리플레이</a>
            <a href={link("/players", { league: "MLB" })}>월드시리즈 선수 분석</a></div></div>
        <a className="button primary" href={link("/tracking")}>3D 투구 데모 열기 <span aria-hidden="true">→</span></a>
      </section>
    </div>}
    {path === "/" && selected && <>
      <div className="filters">
        <Select label="시즌" value={season} onChange={(value) => setFilters({ season: value })}>
          {[...rows].reverse().map((row) => <option key={row.season}>{row.season}</option>)}
        </Select>
      </div>
      <Metrics values={[
        ["경기", n(selected.games), `${league} · ${season}`],
        ["실제 투구", n(selected.pitches), "투구 수 기준"],
        ["투수", n(selected.pitchers), "고유 투수 수"],
        ["평균 구속", n(selected.avg_velocity_kmh), `km/h · 표본 ${n(selected.velocity_samples)}구`],
      ]} />
      <div className="dashboard-grid">
        <Panel title="시즌별 투구 수" note="막대를 선택하면 시즌이 바뀝니다." className="span-7">
          <Plot label="시즌별 투구 수 막대 그래프"
            data={[{ type: "bar", x: rows.map((row) => String(row.season)), y: rows.map((row) => row.pitches),
              customdata: rows.map((row) => row.games),
              marker: { color: rows.map((row) => String(row.season) === season ? mint : chartMuted) },
              hovertemplate: "%{x} · %{y:,}구 · %{customdata:,}경기<extra></extra>" }]}
            layout={{ ...axes("시즌", "실제 투구"), xaxis: { type: "category", title: "시즌" } }}
            onPick={(point) => point && setFilters({ season: point.x })} />
        </Panel>
        <Panel title="트래킹 커버리지" note={`분모 · 실제 투구 ${n(selected.pitches)}구`} className="span-5">
          <div className="coverage">{[
            ["구속", selected.velocity_samples], ["플레이트 좌표", selected.plate_samples], ["속도·가속도 벡터", selected.vector_samples],
          ].map(([label, count]) => <div key={label}>
            <div><span>{label}</span><strong>{percent(count, selected.pitches, 2)}</strong></div>
            <div className="bar-track"><i style={{ width: `${100 * count / selected.pitches}%` }} /></div>
            <small>{n(count)}구 제공</small>
          </div>)}</div>
        </Panel>
      </div>
    </>}
    {path === "/data" && <>
      <Metrics values={[
        ["실행 횟수", n(total("runs")), "성공·실패 전체 기록"],
        ["신규 적재 행", n(total("inserted")), "재처리 중복 제외"],
        ["격리 행", n(total("rejected")), "검증 실패 격리"],
        ["공개 집계 기준일", capturedDate, "UTC"],
      ]} />
      <Panel title="ETL 실행 집계" note="정적 기록 · 전체 처리 이력">
        <Table headers={["상태", "실행 횟수", "신규 적재 행", "격리 행"]}>
          {runs.map((row) => <tr key={row.status}>
            <td>{({ success: "성공", failed: "실패", empty: "빈 결과", running: "실행 중" })[row.status] ?? row.status}</td>
            <td>{n(row.runs)}</td><td>{n(row.inserted)}</td><td>{n(row.rejected)}</td>
          </tr>)}
        </Table>
      </Panel>
    </>}
    <ul className="sources">{snapshot.sources.filter((source) => source.league === league).map((source) => (
      <li key={`${source.source}:${source.schema_version}`}>
        {source.source === "kbo-playbyplay"
          ? <a href="https://huggingface.co/datasets/slothman3878/kbo_playbyplay">KBO Play-by-Play · slothman3878</a>
          : <a href="https://baseballsavant.mlb.com/statcast_search">MLB Statcast · Baseball Savant</a>}
        {" · "}{source.schema_version}{source.revision && ` · ${source.revision.slice(0, 12)}`}
      </li>))}</ul>
  </>;
}
