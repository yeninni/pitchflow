export const outcomeNames = { ball: "볼", called: "루킹 스트라이크", swinging: "헛스윙", foul: "파울", inplay: "인플레이", hbp: "몸에 맞는 공", other: "기타" };
export const outcomeColors = { ball: "#a9cdf7", called: "#1f62d0", foul: "#ffc531", swinging: "#e8322c", inplay: "#37a84f", hbp: "#8b7768", other: "#c9d3e0" };
export const metricNames = [
  ["release_distance_cm", "릴리스 거리", "cm", "두 투구가 손을 떠난 위치의 차이"],
  ["tunnel_distance_cm", "터널 거리", "cm", "기준 거리에서 두 공의 간격"],
  ["plate_distance_cm", "플레이트 거리", "cm", "플레이트 기준면에서 두 공의 간격"],
  ["separation_cm", "분리량", "cm", "플레이트 거리에서 터널 거리를 뺀 값"],
  ["velocity_difference_kmh", "구속 차이", "km/h", "비교 투구의 구속에서 기준 투구의 구속을 뺀 값"],
  ["flight_time_difference_ms", "비행 시간 차이", "ms", "릴리스부터 플레이트까지 걸린 시간의 차이"],
];
export const signed = (value, digits = 1) => value == null ? "N/A" : `${value > 0 ? "+" : ""}${value.toFixed(digits)}`;
export const fixed = (value, digits = 1) => value == null ? "N/A" : value.toFixed(digits);
