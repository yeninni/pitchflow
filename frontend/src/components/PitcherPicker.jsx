import { useState } from "react";
import { isSnapshot, searchPitchers } from "../api/analysis.js";
import { Result, Select, n, teamLabel, useRequest } from "./shared.jsx";

export function PublicScopeNote({ league, link, path }) {
  if (!isSnapshot || league === "COLLEGE") return null;
  return <p className="scope-note" role="note"><strong>대학 야구 공개 계측으로 보여 드립니다.</strong>{" "}
    {league} 상세 투구는 재배포 권한을 확인한 범위가 아니어서 공개 사이트에 싣지 않습니다. 같은 분석은 로컬 API 모드에서 {league} 데이터로 동작합니다.{" "}
    <a href={link(path, { league: "COLLEGE" })}>대학 야구 데모로 이동</a></p>;
}

export function PitcherPicker({ league, season, params, setFilters, children }) {
  const [query, setQuery] = useState("");
  const request = useRequest(`pitchers:${league}:${isSnapshot ? "all" : season}`, (signal) => searchPitchers({ league, season }, signal));
  return <Result request={request}>{({ items }) => {
    const seasons = [...new Set(items.map((row) => row.season))].sort().reverse();
    const year = seasons.includes(params.get("season")) ? params.get("season") : isSnapshot ? seasons[0] : String(season);
    const yearly = items.filter((row) => row.season === year);
    const teams = [...new Set(yearly.flatMap((row) => row.teams))].filter(Boolean).sort();
    const team = teams.includes(params.get("team")) ? params.get("team") : "";
    const pool = yearly.filter((row) => !team || row.teams.includes(team)).sort((a, b) => b.pitch_count - a.pitch_count);
    const selected = pool.find((row) => String(row.player_id) === params.get("player")) ?? pool[0];
    const text = query.trim().toLowerCase();
    const matches = pool.filter((row) => row.player_name.toLowerCase().includes(text) || String(row.player_id).includes(text));
    const reset = { player: null };
    return <>
      <div className="filters pitcher-filters">
        {isSnapshot && <Select label="시즌" value={year} onChange={(value) => setFilters({ season: value, ...reset })}>
          {seasons.map((value) => <option key={value}>{value}</option>)}</Select>}
        <Select label="구단" value={team} onChange={(value) => setFilters({ team: value, ...reset })}>
          <option value="">전체 구단</option>
          {teams.map((value) => <option key={value} value={value}>{teamLabel(isSnapshot ? "COLLEGE" : league, value)}</option>)}
        </Select>
        <label className="field"><span>투수 검색</span><input type="search" placeholder={isSnapshot ? "선수 ID" : "선수 이름"} value={query}
          onChange={(event) => setQuery(event.currentTarget.value)} /></label>
        <Select label="투수" value={selected?.player_id ?? ""} onChange={(player) => setFilters({ player })}>
          {selected && !matches.includes(selected) && <option value={selected.player_id}>{selected.player_name} (현재 선택)</option>}
          {matches.map((row) => <option key={row.player_id} value={row.player_id}>{row.player_name} · {n(row.pitch_count)}구</option>)}
        </Select>
        {text && !matches.length && <p className="footnote" role="status">검색 결과가 없습니다.</p>}
      </div>
      {selected ? children({ pitcher: selected, season: year }) : <p className="state">선택 조건에 투수가 없습니다.</p>}
    </>;
  }}</Result>;
}
