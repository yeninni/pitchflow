const BASE = (import.meta.env?.VITE_API_BASE || "/api/v1").replace(/\/$/, "");

async function get(path, params = {}, signal) {
  const url = new URL(BASE + path, window.location.origin);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") url.searchParams.set(key, value);
  }
  const response = await fetch(url, { signal, headers: { Accept: "application/json" } });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

export const api = {
  health: (signal) => get("/health", {}, signal),
  overview: (filters, signal) => get("/overview", filters, signal),
  seasons: (filters, signal) => get("/analytics/seasons", filters, signal),
  teams: (filters, signal) => get("/analytics/teams", filters, signal),
  pitchers: (filters, signal) => get("/analytics/pitchers", filters, signal),
  vectors: (filters, signal) => get("/analytics/vectors", filters, signal),
  players: (filters, signal) => get("/players", filters, signal),
  player: (id, filters, signal) => get(`/players/${id}`, filters, signal),
  pitchSummary: (id, filters, signal) => get(`/players/${id}/pitch-summary`, filters, signal),
  locations: (id, filters, signal) => get(`/players/${id}/locations`, filters, signal),
  movement: (id, filters, signal) => get(`/players/${id}/movement`, filters, signal),
  games: (filters, signal) => get("/games", filters, signal),
  game: (id, filters, signal) => get(`/games/${id}`, filters, signal),
  pitches: (id, filters, signal) => get(`/games/${id}/pitches`, filters, signal),
  innings: (id, filters, signal) => get(`/games/${id}/inning-summary`, filters, signal),
  runs: (filters, signal) => get("/pipeline/runs", filters, signal),
  run: (id, filters, signal) => get(`/pipeline/runs/${id}`, filters, signal),
  quality: (id, filters, signal) => get(`/pipeline/runs/${id}/quality`, filters, signal),
  rejected: (id, filters, signal) => get(`/pipeline/runs/${id}/rejected`, filters, signal),
  catalog: (filters, signal) => get("/ui/catalog", filters, signal),
  dashboard: (filters, signal) => get("/ui/overview", filters, signal),
  playerCharts: (filters, signal) => get("/ui/player", filters, signal),
  pitchList: (filters, signal) => get("/ui/pitches", filters, signal),
  trajectory: (id, filters, signal) => get(`/pitches/${id}/trajectory`, filters, signal),
  matchup: (filters, signal) => get("/ui/matchup", filters, signal),
  gameContext: (filters, signal) => get("/ui/game-context", filters, signal),
  dataHealth: (filters, signal) => get("/ui/data", filters, signal),
};

export async function allPages(query, filters, signal, maximum = 2000) {
  const items = [];
  for (let offset = 0; offset < maximum; offset += 200) {
    const result = await query({ ...filters, limit: 200, offset }, signal);
    items.push(...result.items);
    if (result.items.length < 200) return { items, complete: true };
  }
  return { items, complete: false };
}
