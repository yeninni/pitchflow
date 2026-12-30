// The public build reads generated files; the local build reads the same shapes from the API.
export const isSnapshot = import.meta.env?.VITE_DATA_MODE === "snapshot";
const API = (import.meta.env?.VITE_API_BASE || "/api/v1").replace(/\/$/, "");

async function read(url, signal) {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(response.status === 404 ? "이 조건의 분석 자료가 없습니다. (HTTP 404)" : `HTTP ${response.status}`);
  return response.json();
}
const file = (path, signal) => read(`${import.meta.env.BASE_URL}data/${path}`, signal);
const call = (path, params, signal) => read(`${API}${path}?${new URLSearchParams(params)}`, signal);

export const loadManifest = (signal) => file("manifest.json", signal);

export async function searchPitchers({ league, season }, signal) {
  if (isSnapshot) return file("players/index.json", signal);
  const found = await call("/players/search", { league, season, limit: 200 }, signal);
  return { items: found.items.map((row) => ({ ...row, season: String(season), player_name: row.player_name ?? `ID ${row.external_id}` })) };
}

export const loadTunneling = ({ league, season, player }, signal) => isSnapshot
  ? file(`tunneling/${season}-${player}.json`, signal)
  : call(`/players/${player}/tunneling`, { league, season }, signal);

export const loadReport = ({ league, season, player }, signal) => isSnapshot
  ? file(`reports/${season}-${player}.json`, signal)
  : call(`/players/${player}/scouting-report`, { league, season }, signal);

export async function loadQuality(league, signal) {
  if (isSnapshot) return file(`quality/${league}.json`, signal);
  const [overview, results, issues, pipeline, history] = await Promise.all([
    call("/quality/overview", { league }, signal), call("/quality/results", { league }, signal),
    call("/quality/issues", { league, limit: 200 }, signal), call("/quality/pipeline", { league }, signal),
    call("/quality/history", { league }, signal),
  ]);
  return { ...overview, scope: "audited", note: "PostgreSQL에 저장된 최근 품질 검증 결과입니다.", results: results.items,
    issues: issues.items, pipeline: pipeline.items, history: history.items };
}
