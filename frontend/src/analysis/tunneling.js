// Browser port of backend/app/services/tunneling.py. tests/tunneling.test.mjs checks both agree.
// Axes: x lateral from the catcher (right positive), y depth from the back tip of the plate, z height. Metres, seconds.
export const FEET_TO_M = 0.3048;
export const DEFAULT_DEPTH_FT = 23.8;
export const GRID_STEPS = 48;

const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = sorted.length >> 1;
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export function timeAtDepth(arc, depth, extend = false) {
  const distance = arc.origin[1] - depth;
  const [, vy] = arc.velocity;
  if ((distance < -1e-9 && !extend) || vy >= 0) return null;
  const discriminant = vy * vy - 2 * arc.acceleration[1] * distance;
  if (discriminant <= 0) return null;
  const time = 2 * distance / (-vy + Math.sqrt(discriminant));
  return extend ? time : Math.max(0, time);
}

export const position = (arc, t) => arc.origin.map((o, i) => o + arc.velocity[i] * t + 0.5 * arc.acceleration[i] * t * t);

export function atDepth(arc, depth, extend = false) {
  const t = timeAtDepth(arc, depth, extend);
  if (t == null) return null;
  const [x, , z] = position(arc, t);
  return { x, z, t };
}

export function representative(arcs, plane, steps = GRID_STEPS) {
  if (!arcs.length) return null;
  const start = median(arcs.map((arc) => arc.origin[1]));
  const points = Array.from({ length: steps + 1 }, (_, i) => {
    const y = start + (plane - start) * i / steps;
    const states = arcs.map((arc) => atDepth(arc, y, true)).filter(Boolean);
    return { y, x: median(states.map((s) => s.x)), z: median(states.map((s) => s.z)), t: median(states.map((s) => s.t)) };
  });
  const first = points[0].t;
  for (const p of points) p.t -= first;
  return { sample_count: arcs.length, start_depth_m: start, points };
}

export function pathAt(path, depth) {
  const { points } = path;
  if (depth > points[0].y + 1e-9 || depth < points.at(-1).y - 1e-9) return null;
  for (let i = 1; i < points.length; i++) {
    const before = points[i - 1], after = points[i];
    if (after.y <= depth + 1e-12) {
      const share = (before.y - depth) / (before.y - after.y);
      return Object.fromEntries(["x", "z", "t"].map((key) => [key, before[key] + share * (after[key] - before[key])]));
    }
  }
  return points.at(-1);
}

// An item is one pitch ({ arc }) or one representative path ({ path }).
export const stateAt = (item, depth) => item.path ? pathAt(item.path, depth) : atDepth(item.arc, depth);
export const startOf = (item) => item.path ? item.path.points[0] : { x: item.arc.origin[0], z: item.arc.origin[2] };
export const startDepth = (item) => item.path ? item.path.points[0].y : item.arc.origin[1];
export const gapCm = (a, b) => a && b ? 100 * Math.hypot(a.x - b.x, a.z - b.z) : null;

export function compare(first, second, plane, depth) {
  const tunnel = gapCm(stateAt(first, depth), stateAt(second, depth));
  const ends = [stateAt(first, plane), stateAt(second, plane)];
  const plate = gapCm(...ends);
  return {
    release_distance_cm: gapCm(startOf(first), startOf(second)),
    tunnel_distance_cm: tunnel, plate_distance_cm: plate,
    separation_cm: tunnel == null || plate == null ? null : plate - tunnel,
    velocity_difference_kmh: first.velocity == null || second.velocity == null ? null : second.velocity - first.velocity,
    flight_time_difference_ms: ends.every(Boolean) ? 1000 * (ends[1].t - ends[0].t) : null,
  };
}

export function separationCurve(first, second, plane, steps = 60) {
  const start = Math.min(startDepth(first), startDepth(second));
  return Array.from({ length: steps + 1 }, (_, i) => {
    const depth = start + (plane - start) * i / steps;
    return { depth, gap: gapCm(stateAt(first, depth), stateAt(second, depth)) };
  });
}

// Track shape used by FlightPlayer.
export function toTrack(item, plane, samples = 40) {
  const zone = item.zone ?? [0.46, 1.07];
  if (item.path) {
    return { ...item, plane, zone, duration: item.path.points.at(-1).t, velocity: null, acceleration: null,
      points: item.path.points.map((p) => ({ time_s: p.t, x_m: p.x, y_m: p.y, z_m: p.z })) };
  }
  const duration = timeAtDepth(item.arc, plane);
  return { ...item, plane, zone, duration, velocity: item.arc.velocity, acceleration: item.arc.acceleration,
    points: Array.from({ length: samples + 1 }, (_, i) => {
      const time = duration * i / samples;
      const [x, y, z] = position(item.arc, time);
      return { time_s: time, x_m: x, y_m: y, z_m: z };
    }) };
}
