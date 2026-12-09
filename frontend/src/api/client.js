const BASE = import.meta.env.VITE_API_BASE ?? "/api/v1";

async function get(path, params = {}) {
  const url = new URL(BASE + path, window.location.origin);
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && v !== "") url.searchParams.set(k, v);
  });
  const res = await fetch(url);
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`${res.status} ${body.slice(0, 200)}`);
  }
  return res.json();
}

export const api = {
  health: () => get("/health"),
  overview: () => get("/overview"),
  players: (q) => get("/players", { q, limit: 50 }),
  player: (id) => get(`/players/${id}`),
  games: (date) => get("/games", { game_date: date, limit: 50 }),
  game: (id) => get(`/games/${id}`),
  runs: () => get("/pipeline/runs", { limit: 20 }),
};
