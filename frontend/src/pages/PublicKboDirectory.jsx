import { useState } from "react";
import PlayerSilhouette from "../components/PlayerSilhouette.jsx";
import { Heading, Metrics, Panel, Result, Table, n, useRequest } from "../components/shared.jsx";

async function loadDirectory(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}kbo-player-profiles.json`, { signal });
  if (!response.ok) throw new Error(`KBO 선수 프로필 HTTP ${response.status}`);
  const data = await response.json();
  if (data.version !== 1 || !Array.isArray(data.players)) throw new Error("KBO 선수 프로필 형식을 확인할 수 없습니다.");
  return data;
}

const searchKey = (text) => text.normalize("NFKC").toLowerCase().replace(/\s/g, "");
const innings = (outs) => {
  const remainder = outs % 3;
  return `${Math.floor(outs / 3)}${remainder ? ` ${remainder}/3` : ""}`;
};

function Directory({ players, params, setFilters }) {
  const [query, setQuery] = useState(params.get("q") ?? "");
  const key = searchKey(query);
  const matches = players.filter(({ name, romanName, team, aliases }) =>
    [name, romanName, team, ...aliases].some((text) => searchKey(text).includes(key)));
  const selected = matches.find((player) => player.id === params.get("profile")) ?? matches[0];

  return <>
    <Panel title="KBO 선수 찾기" note="공개 프로필에 수록된 투수만 검색합니다." className="directory-search">
      <label className="field"><span>선수 이름 또는 구단</span>
        <input type="search" placeholder="예: 곽빈, 두산 베어스" value={query} onChange={(event) => setQuery(event.target.value)} />
      </label>
      <p className="directory-count" role="status">검색 결과 {n(matches.length)}명 · 공개 표본 {n(players.length)}명</p>
      {matches.length > 0 && <div className="directory-chips">{matches.map((player) => (
        <button key={player.id} aria-pressed={selected?.id === player.id}
          onClick={() => setFilters({ profile: player.id, q: query || null })}>{player.name} · {player.team}</button>
      ))}</div>}
    </Panel>
    {selected ? <Profile player={selected} /> : <p className="state">공개 표본에서 일치하는 선수를 찾지 못했습니다.</p>}
  </>;
}

function Profile({ player }) {
  const latest = player.seasons[0];
  return <>
    <section className="portfolio-profile" aria-label="선수 프로필">
      <PlayerSilhouette size={72} />
      <div><h2>{player.name}</h2>
        <ul className="meta-chips" aria-label="선수 정보">
          <li>{player.romanName}</li><li>{player.team}</li><li>{player.position}</li><li>{player.throws}</li>
        </ul>
      </div>
      <a className="button" href={player.officialRecord}>KBO 공식 기록에서 대조</a>
    </section>
    <Metrics values={[
      ["등판", n(latest.games), `${latest.season} KBO 정규시즌`],
      ["승–패", `${latest.wins}–${latest.losses}`, `${latest.season} KBO 정규시즌`],
      ["평균자책점", latest.era.toFixed(2), `${latest.season} KBO 정규시즌`],
      ["탈삼진", n(latest.strikeouts), `${latest.season} KBO 정규시즌`],
    ]} />
    <Panel title="정규시즌 투수 성적" note="등판 기록이 있는 시즌 · 이닝의 1/3은 아웃 하나">
      <Table headers={["시즌", "등판", "승", "패", "평균자책점", "이닝", "탈삼진"]}>
        {player.seasons.map((season) => <tr key={season.season}>
          <th scope="row">{season.season}</th><td>{season.games}</td><td>{season.wins}</td><td>{season.losses}</td>
          <td>{season.era.toFixed(2)}</td><td>{innings(season.outs)}</td><td>{season.strikeouts}</td>
        </tr>)}
      </Table>
    </Panel>
    <Panel title="공개 트래킹 항목" note="정규시즌 성적과 별도로 확인한 선수별 계측 항목">
      <Table headers={["항목", "현재 상태"]}><tr><td>평균 구속 · 구종별 사용 비율</td><td>공개 이용이 확인된 선수별 자료 미확보</td></tr>
        <tr><td>상세 투구 좌표 · 3D 재구성 궤적</td><td>이용 범위 확인 전</td></tr>
      </Table>
    </Panel>
    <footer className="data-attribution">
      <p>선수명·소속 <a href={player.profileSource.url}>Wikidata {player.name}</a> · <a href={player.profileSource.license}>CC0</a></p>
      <p>시즌 기록 <a href={player.seasonSource.url}>한국어 위키백과 {player.name}</a> · <a href={player.seasonSource.history}>기여자 이력</a> ·
        <a href={player.seasonSource.license}> CC BY-SA 4.0</a> · 열 선별 및 이닝 표기 변환</p>
    </footer>
  </>;
}

export default function PublicKboDirectory({ params, setFilters, children }) {
  const directory = useRequest("kbo-player-profiles", loadDirectory);
  return <>
    <Heading eyebrow="KBO · Player Lab" title="Player Lab">KBO · 공개 선수 프로필과 정규시즌 기록</Heading>
    <Result request={directory}>{({ players }) => <Directory {...{ players, params, setFilters }} />}</Result>
    {children}
  </>;
}
