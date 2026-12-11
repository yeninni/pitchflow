import { createReplayApi } from "./client.js";

const validId = (value) => Number.isSafeInteger(value) && value > 0;
const validText = (value) => typeof value === "string" && value.trim().length > 0;
const vector = (value) => Array.isArray(value) && value.length === 3 && value.every(Number.isFinite);
const pitchFields = [
  "league", "source", "pitch_id", "pitcher_id", "game_id", "game_date", "home_team", "away_team", "pitcher_team",
  "opponent_team", "pitcher_name", "batter_name", "pitch_type", "inning", "inning_topbot", "at_bat_number",
  "pitch_number", "description", "velocity_kmh", "balls", "strikes", "plate_x_cm", "plate_z_cm", "zone_top_cm", "zone_bottom_cm",
];
const arcFields = ["status", "model_version", "duration_s", "plane", "plane_y_m", "origin_m", "velocity_mps",
  "acceleration_mps2", "x_residual_m", "source_plate_z_m"];
const pick = (object, fields) => Object.fromEntries(fields.filter((field) => Object.hasOwn(object, field))
  .map((field) => [field, object[field]]));

function validReplay({ pitch, trajectory } = {}) {
  if (!pitch || !trajectory || !["KBO", "MLB"].includes(pitch.league)
    || ![pitch.pitch_id, pitch.pitcher_id, pitch.game_id, pitch.at_bat_number, pitch.pitch_number].every(validId)
    || typeof pitch.game_date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(pitch.game_date)
    || ![pitch.source, pitch.home_team, pitch.away_team, pitch.pitcher_team].every(validText)
    || ![pitch.home_team, pitch.away_team].includes(pitch.pitcher_team)) return false;
  const textFields = ["pitcher_name", "batter_name", "opponent_team", "pitch_type", "inning_topbot", "description"];
  if (textFields.some((field) => pitch[field] != null && typeof pitch[field] !== "string")) return false;
  const measures = ["inning", "velocity_kmh", "balls", "strikes", "plate_x_cm", "plate_z_cm", "zone_top_cm", "zone_bottom_cm"];
  if (measures.some((field) => pitch[field] != null && !Number.isFinite(pitch[field]))) return false;
  if (trajectory.status === "unavailable") return validText(trajectory.reason);
  const { points, duration_s: duration } = trajectory;
  return trajectory.status === "ready" && validText(trajectory.model_version)
    && ["front", "middle"].includes(trajectory.plane) && Number.isFinite(trajectory.plane_y_m)
    && [trajectory.origin_m, trajectory.velocity_mps, trajectory.acceleration_mps2].every(vector)
    && [trajectory.x_residual_m, trajectory.source_plate_z_m].every((value) => value == null || Number.isFinite(value))
    && Number.isFinite(duration) && duration > 0 && duration <= 5
    && Array.isArray(points) && points.length >= 2 && points.length <= 1500
    && points.every((p, i) => p && [p.x_m, p.y_m, p.z_m, p.speed_mps, p.time_s].every(Number.isFinite)
      && (!i || p.time_s > points[i - 1].time_s))
    && points[0].time_s === 0 && Math.abs(points.at(-1).time_s - duration) < 0.00001;
}

export function validatePublicReplay(config) {
  if (!config || config.version !== 1) throw new Error("공개 리플레이 설정 버전이 올바르지 않습니다.");
  if (config.mode === "disabled") return { version: 1, mode: "disabled" };
  if (!validText(config.approval)) throw new Error("공개 이용 승인 근거가 필요합니다.");
  if (config.mode === "college") return { version: 1, mode: "college", approval: config.approval };
  if (config.mode === "api") {
    const url = new URL(config.baseUrl);
    if (url.protocol !== "https:" || url.username || url.password || url.search || url.hash
      || !url.pathname.replace(/\/$/, "").endsWith("/api/v1")) {
      throw new Error("공개 API 주소는 /api/v1로 끝나는 HTTPS 주소여야 합니다.");
    }
    return { version: 1, mode: "api", approval: config.approval, baseUrl: url.href.replace(/\/$/, "") };
  }
  if (config.mode !== "snapshot" || !Array.isArray(config.entries) || !config.entries.length || config.entries.length > 200
    || config.entries.some((entry) => !entry || !validReplay(entry))) throw new Error("공개 투구 스냅샷이 올바르지 않습니다.");
  const keys = config.entries.map(({ pitch }) => `${pitch.league}:${pitch.pitch_id}`);
  if (new Set(keys).size !== keys.length) throw new Error("공개 투구 스냅샷에 중복된 투구 ID가 있습니다.");
  const entries = config.entries.map(({ pitch, trajectory }) => ({
    pitch: pick(pitch, pitchFields),
    trajectory: trajectory.status === "ready" ? {
      ...pick(trajectory, arcFields),
      points: trajectory.points.map((point) => pick(point, ["x_m", "y_m", "z_m", "time_s", "speed_mps"])),
    } : pick(trajectory, ["status", "reason"]),
  }));
  return { version: 1, mode: "snapshot", approval: config.approval, entries };
}

function group(rows, key, makeRow) {
  const groups = new Map();
  for (const row of rows) {
    const id = key(row);
    if (!groups.has(id)) groups.set(id, makeRow(row));
    groups.get(id).pitch_count++;
  }
  return [...groups.values()];
}

function snapshotApi(entries) {
  const rows = entries.map(({ pitch, trajectory }) => ({ ...pitch, replay_candidate: trajectory.status === "ready" }))
    .sort((a, b) => b.game_date.localeCompare(a.game_date) || a.game_id - b.game_id
      || a.at_bat_number - b.at_bat_number || a.pitch_number - b.pitch_number);
  const replies = new Map(entries.map((entry) => [`${entry.pitch.league}:${entry.pitch.pitch_id}`, entry]));
  const scope = (f) => rows.filter((p) => p.league === f.league
    && (!f.season || p.game_date.startsWith(`${f.season}-`))
    && (!f.start || p.game_date >= f.start) && (!f.end || p.game_date <= f.end)
    && (!f.game_date || p.game_date === f.game_date)
    && (!f.pitcher_id || p.pitcher_id === Number(f.pitcher_id))
    && (!f.game_id || p.game_id === Number(f.game_id))
    && (!f.pitch_type || p.pitch_type === f.pitch_type));
  const fieldingTeam = (f) => scope(f).filter((p) => !f.team || p.pitcher_team === f.team);
  const page = (items, f) => ({ items: items.slice(f.offset ?? 0, (f.offset ?? 0) + (f.limit ?? 50)) });
  return {
    async catalog(f) {
      return { items: group(scope(f), (p) => p.game_date.slice(0, 4), (p) => ({
        season: Number(p.game_date.slice(0, 4)), latest_date: p.game_date, pitch_count: 0,
      })) };
    },
    async teams(f) {
      return { items: group(scope(f), (p) => p.pitcher_team, (p) => ({ team: p.pitcher_team, pitch_count: 0 })) };
    },
    async pitchers(f) {
      return page(group(fieldingTeam(f), (p) => p.pitcher_id, (p) => ({
        player_id: p.pitcher_id, player_name: p.pitcher_name, external_id: p.pitcher_id, pitch_count: 0,
      })), f);
    },
    async games(f) {
      const matches = scope(f).filter((p) => !f.team || (f.pitcher_id
        ? p.pitcher_team === f.team : p.home_team === f.team || p.away_team === f.team));
      return page(group(matches, (p) => p.game_id, (p) => ({
        game_id: p.game_id, game_date: p.game_date, home_team: p.home_team, away_team: p.away_team, pitch_count: 0,
      })), f);
    },
    async pitchSummary(id, f) {
      return { items: group(scope({ ...f, pitcher_id: id }), (p) => p.pitch_type, (p) => ({
        pitch_type: p.pitch_type, pitch_count: 0,
      })) };
    },
    async pitchList(f) { return page(fieldingTeam(f), f); },
    async trajectory(id, f) {
      const reply = replies.get(`${f.league}:${id}`);
      if (!reply) throw new Error("공개 표본에 해당 투구가 없습니다.");
      return reply;
    },
  };
}

export async function loadPublicReplay(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}public-replay.json`, { signal });
  if (!response.ok) throw new Error(`공개 리플레이 설정 HTTP ${response.status}`);
  const config = validatePublicReplay(await response.json());
  const source = config.mode === "api" ? createReplayApi(config.baseUrl)
    : config.mode === "snapshot" ? snapshotApi(config.entries) : null;
  return { ...config, source };
}
