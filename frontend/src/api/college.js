export const COLLEGE = "COLLEGE";
export const collegeTeam = (team) => team ? `팀 ${team.replace("T_", "")}` : "—";
export const playerName = (id) => `선수 ID ${id}`;

export const pitchNames = {
  FB: "패스트볼", SL: "슬라이더", CH: "체인지업", CU: "커브", FC: "커터",
  SI: "싱커", KN: "너클볼", FS: "스플리터",
};
const calls = {
  BallCalled: "볼", BallinDirt: "바운드 볼", StrikeCalled: "루킹 스트라이크",
  StrikeSwinging: "헛스윙", FoulBall: "파울", InPlay: "인플레이", HitByPitch: "몸에 맞는 공",
};
export const callName = (call) => calls[call] ?? call;
export const halfLabel = (half) => half ? "말" : "초";
export const gameLabel = (game) => `${game.date} · ${game.teams.map(collegeTeam).join(" vs ")} · #${game.id}`;
export const isReady = (p) => Array.isArray(p.arc) && p.arc[4] <= 2;
export const scopeOf = (data, season) => data.pitches.filter((p) => data.gameIndex.get(p.game).date.startsWith(String(season)));
export const groupBy = (rows, getKey) => {
  const groups = new Map();
  for (const row of rows) {
    const key = getKey(row);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(row);
  }
  return groups;
};

export function velocityStats(pitches) {
  const measured = pitches.map((row) => row.velocity).filter(Number.isFinite);
  return {
    samples: measured.length,
    average: measured.length ? measured.reduce((sum, speed) => sum + speed, 0) / measured.length : null,
    max: measured.length ? Math.max(...measured) : null,
  };
}

export async function loadCollege(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}college-scrimmages.json`, { signal });
  if (!response.ok) throw new Error(`공개 계측 자료 HTTP ${response.status}`);
  const data = await response.json();
  if (data.version !== 1 || data.pitches.length !== data.quality.rows || data.games.length !== data.quality.games) {
    throw new Error("공개 계측 자료의 형식을 확인할 수 없습니다.");
  }
  data.gameIndex = new Map(data.games.map((game) => [game.id, game]));
  return data;
}

function toPitch(p, games) {
  const game = games.get(p.game);
  return {
    league: COLLEGE, source: "trackman-college", pitch_id: p.id, game_id: p.game, game_date: game.date,
    pitcher_id: Number(p.pitcher), pitcher_name: playerName(p.pitcher), batter_name: playerName(p.batter),
    pitcher_team: p.team, opponent_team: p.opponent, pitch_type: p.type,
    pitch_number: p.ordinal, inning: p.inning, inning_topbot: p.half ? "Bot" : "Top",
    balls: p.balls, strikes: p.strikes, description: callName(p.call), velocity_kmh: p.velocity,
    plate_x_cm: p.plate[0], plate_z_cm: p.plate[1], replay_candidate: isReady(p),
  };
}

function trajectoryFor(p, data) {
  if (!isReady(p)) return { status: "unavailable", reason: "원본 운동 벡터 결측 또는 교차점 오차 기준 초과" };
  const [origin, velocity, acceleration, duration, residual] = p.arc;
  const points = Array.from({ length: 41 }, (_, i) => {
    const time = duration * i / 40;
    const [x_m, y_m, z_m] = origin.map((v, j) => v + time * velocity[j] + 0.5 * time * time * acceleration[j]);
    return { x_m, y_m, z_m, time_s: time,
      speed_mps: Math.hypot(...velocity.map((v, j) => v + time * acceleration[j])) };
  });
  return { status: "ready", model_version: "trackman-v3-polynomial-v1", plane: "front", plane_y_m: data.plane_m,
    origin_m: origin, velocity_mps: velocity, acceleration_mps2: acceleration, duration_s: duration,
    reference_zone_cm: [46, 107],
    crossing_residual_cm: residual, source_plate_z_m: p.plate[1] / 100, points };
}

export function collegeReplay(data) {
  const { pitches, gameIndex } = data;
  const pitchIndex = new Map(pitches.map((p) => [String(p.id), p]));
  const scope = (f) => pitches.filter((p) => {
    const date = gameIndex.get(p.game).date;
    return (!f.season || date.startsWith(String(f.season))) && (!f.start || date >= f.start) && (!f.end || date <= f.end)
      && (!f.game_date || date === f.game_date) && (!f.team || p.team === f.team)
      && (!f.pitcher_id || p.pitcher === String(f.pitcher_id)) && (!f.game_id || p.game === Number(f.game_id))
      && (!f.pitch_type || p.type === f.pitch_type);
  });
  const paged = (items, { offset = 0, limit = 50 }) => ({ items: items.slice(offset, offset + limit) });
  return {
    async teams(filters) {
      return { items: [...groupBy(scope(filters), (p) => p.team)].map(([team]) => ({ team })) };
    },
    async pitchers(filters) {
      return paged([...groupBy(scope(filters), (p) => p.pitcher)].map(([id, rows]) => ({
        player_id: Number(id), player_name: playerName(id), pitch_count: rows.length,
      })).sort((a, b) => b.pitch_count - a.pitch_count), filters);
    },
    async games(filters) {
      const matches = new Set(scope(filters).map((p) => p.game));
      return paged(data.games.filter((g) => matches.has(g.id)).map((g) => ({
        game_id: g.id, game_date: g.date, home_team: g.teams[0], away_team: g.teams.slice(1).join(" / "),
      })), filters);
    },
    async pitchTypes(filters) {
      return { items: [...groupBy(scope(filters), (p) => p.type)].map(([type]) => ({ pitch_type: type })) };
    },
    async pitchSummary(pitcher, filters) {
      return { items: [...groupBy(scope({ ...filters, pitcher_id: pitcher }), (p) => p.type)].map(([type]) => ({ pitch_type: type })) };
    },
    async pitchList(filters) {
      return paged(scope(filters).map((row) => toPitch(row, gameIndex)), filters);
    },
    async trajectory(id) {
      const row = pitchIndex.get(String(id));
      if (!row) throw new Error("공개 표본의 투구 번호가 아닙니다.");
      return { pitch: toPitch(row, gameIndex), trajectory: trajectoryFor(row, data) };
    },
  };
}
