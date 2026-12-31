import { useEffect, useState } from "react";
import { allPages, api } from "../api/client.js";

const numeric = new Intl.NumberFormat("ko-KR", { maximumFractionDigits: 2 });
export const n = (value) => value == null ? "—" : numeric.format(value);
export const percent = (part, whole, digits = 1) => whole > 0 ? `${(100 * part / whole).toFixed(digits)}%` : "—";
export const labelPlayer = (name, id) => name ?? `ID ${id}`;
export const seasonRange = (year) => ({ start: `${year}-01-01`, end: `${year}-12-31` });
const kboTeamNames = {
  HH: "한화 이글스", HT: "KIA 타이거즈", KT: "KT 위즈", LG: "LG 트윈스", LT: "롯데 자이언츠",
  NC: "NC 다이노스", OB: "두산 베어스", SK: "SSG 랜더스", SS: "삼성 라이온즈", WO: "키움 히어로즈",
};
export function teamLabel(league, team) {
  if (typeof team !== "string" || !team.trim()) return "N/A";
  if (league === "COLLEGE") return `팀 ${team.replace("T_", "")}`;
  const label = league === "KBO" && Object.hasOwn(kboTeamNames, team) ? kboTeamNames[team] : null;
  return label ? `${label} (${team})` : team;
}
export const code = (pitchType) => pitchType ?? "미분류";
export const pitchColor = (pitchType) => ({
  FF: "#b3443c", FB: "#b3443c", KN: "#8a7a6c", SI: "#c97a3e", FC: "#7a63ad", SL: "#2a5485", ST: "#5a8ab5",
  CU: "#c79a3c", KC: "#9a6b48", CH: "#4f8a63", FS: "#86a35a", FO: "#86a35a",
})[pitchType] ?? "#7d8ba3";
export const pitchSymbol = (index) => ["circle", "diamond", "square", "cross", "x"][index % 5];

export function useRequest(key, request) {
  const [state, setState] = useState({ key: null, data: null, error: null });
  const [attempt, retry] = useState(0);
  useEffect(() => {
    if (key == null) return undefined;
    const controller = new AbortController();
    request(controller.signal).then((data) => {
      if (!controller.signal.aborted) setState({ key, attempt, data, error: null });
    }).catch((error) => {
      if (!controller.signal.aborted) setState({ key, attempt, data: null, error });
    });
    return () => controller.abort();
    // The serialized key contains all request inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt]);
  const current = key != null && state.key === key && state.attempt === attempt;
  return {
    data: current ? state.data : null, error: current ? state.error : null, loading: key != null && !current,
    retry: () => retry((value) => value + 1),
  };
}

export function Result({ request, children, empty = "표시할 데이터가 없습니다." }) {
  if (request.loading) return <p className="state" role="status">데이터를 불러오는 중입니다<span className="loading-dots">…</span></p>;
  if (request.error) return <div className="state error" role="alert">
    <p>데이터를 불러오지 못했습니다. {request.error.message}</p>
    <button onClick={request.retry}>다시 시도</button>
  </div>;
  return request.data == null ? <p className="state">{empty}</p> : children(request.data);
}

export function Heading({ title, children, actions }) {
  return <div className="heading" data-scene={title}>
    <div className="heading-art" aria-hidden="true" />
    <div className="heading-copy"><h1>{title}</h1>{children && <p>{children}</p>}
    {actions && <div className="heading-actions">{actions}</div>}</div></div>;
}

export function Panel({ title, note, className = "", action, children }) {
  return <section className={`panel ${className}`}>
    <div className="panel-head"><div><h2>{title}</h2>{note && <p>{note}</p>}</div>{action}</div>
    {children}
  </section>;
}

export function Metrics({ values }) {
  return <dl className="metrics">{values.map(([title, value, detail]) => (
    <div key={title} className="metric"><dt>{title}</dt><dd>{value}</dd>{detail && <p>{detail}</p>}</div>
  ))}</dl>;
}

export function Select({ label, value, onChange, children }) {
  return <label className="field"><span>{label}</span><select aria-label={label} value={value} onChange={(event) => onChange(event.target.value)}>
    {children}
  </select></label>;
}

export function SeasonField({ catalog, season, setSeason }) {
  return <Select label="시즌" value={season} onChange={setSeason}>
    {catalog.map((row) => <option key={row.season} value={row.season}>{row.season}</option>)}
  </Select>;
}

export function Table({ headers, children, caption }) {
  return <div className="scroll"><table>
    {caption && <caption>{caption}</caption>}
    <thead><tr>{headers.map((title) => <th key={title} scope="col">{title}</th>)}</tr></thead>
    <tbody>{children}</tbody>
  </table></div>;
}

export function usePitchers(league, season, team, source = api) {
  return useRequest(season && `${league}:${season}:${team}`,
    (signal) => allPages(source.pitchers, { league, season, team }, signal));
}

export function PitcherField({ request, value, onChange, label = "투수", empty = "투수 선택" }) {
  return <Select label={label} value={value} onChange={onChange}>
    <option value="">{request.loading ? "불러오는 중…" : empty}</option>
    {request.data?.items.map((row) => <option key={row.player_id} value={row.player_id}>
      {labelPlayer(row.player_name, row.external_id)} · {n(row.pitch_count)}구
    </option>)}
  </Select>;
}

export function TeamOptions({ rows, league }) {
  return <>
    <option value="">전체 구단</option>
    {[...new Set(rows.map((row) => row.team).filter(Boolean))].sort().map((team) => <option key={team} value={team}>{teamLabel(league, team)}</option>)}
  </>;
}

export function SourceNotes({ sources, asOf }) {
  return <ul className="sources">{sources.map((source) => (
    <li key={`${source.source}:${source.schema_version}`}>
      {source.source_url ? <a href={source.source_url} target="_blank" rel="noreferrer">
        {source.source === "kbo-playbyplay" ? "KBO Play-by-Play · slothman3878" : source.source}
      </a> : source.source}
      {" · "}{source.schema_version}{source.license && ` · ${source.license}`}
      {source.artifact_revision && ` · ${source.artifact_revision.slice(0, 12)}`}
      {asOf && ` · 최근 처리 ${new Date(asOf).toLocaleString("ko-KR", { timeZone: "UTC" })} UTC`}
    </li>
  ))}</ul>;
}

export function Pager({ page, count, size, onChange, hasNext = count >= size }) {
  return <div className="pager">
    <button disabled={page === 0} onClick={() => onChange(page - 1)}>이전</button>
    <span>{page + 1} 페이지</span>
    <button disabled={!hasNext} onClick={() => onChange(page + 1)}>다음</button>
  </div>;
}
