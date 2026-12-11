import { n, pitchColor, teamLabel } from "./shared.jsx";

const value = (text) => typeof text === "string" && text.trim() ? text : "N/A";
const quantity = (number, unit) => Number.isFinite(number) ? `${n(number)} ${unit}` : "N/A";
const side = { Top: "초", Bot: "말" };

export const recordedCount = ({ balls, strikes }) =>
  Number.isInteger(balls) && Number.isInteger(strikes) ? `${balls}B · ${strikes}S` : "N/A";
export const inningLabel = ({ inning, inning_topbot }) => Number.isInteger(inning)
  ? `${inning}회${side[inning_topbot] ? ` ${side[inning_topbot]}` : ""}` : "N/A";
export const pitchLabel = (pitch) => `${pitch.pitch_type ?? "구종 N/A"} · #${pitch.pitch_id}`;

export default function ReplayDetails({ entries, onRemove }) {
  const [first] = entries;
  return <div className="replay-details">{entries.map(({ pitch, trajectory }) => {
    const ready = trajectory.status === "ready";
    const fields = [
      ["선수", value(pitch.pitcher_name)], ["구단", teamLabel(pitch.league, pitch.pitcher_team)],
      ["경기 날짜", value(pitch.game_date)], ["상대팀", teamLabel(pitch.league, pitch.opponent_team)],
      ["구종", value(pitch.pitch_type)], ["구속", quantity(pitch.velocity_kmh, "km/h")],
      ["볼카운트", recordedCount(pitch)], ["이닝", inningLabel(pitch)],
      ["타자", value(pitch.batter_name)], ["투구 결과", value(pitch.description)],
    ];
    return <article className="pitch-detail" key={pitch.pitch_id}>
      <div className="pitch-detail-header">
        <h3><i style={{ background: pitchColor(pitch.pitch_type) }} />{pitchLabel(pitch)}</h3>
        {onRemove && <button aria-label={`투구 ${pitch.pitch_id} 선택 해제`} onClick={() => onRemove(pitch.pitch_id)}>해제</button>}
      </div>
      <details open={pitch === first.pitch}>
        <summary>투구 정보</summary>
        <dl>{fields.map(([label, text]) => <div key={label}><dt>{label}</dt><dd>{text}</dd></div>)}</dl>
      </details>
      {ready ? <details>
        <summary>궤적 기준과 벡터</summary>
        <dl>
          <div><dt>시작 위치 (m)</dt><dd>{trajectory.origin_m?.map(n).join(" / ") ?? "N/A"}</dd></div>
          <div><dt>초기 속도 (m/s)</dt><dd>{trajectory.velocity_mps.map(n).join(" / ")}</dd></div>
          <div><dt>가속도 (m/s²)</dt><dd>{trajectory.acceleration_mps2.map(n).join(" / ")}</dd></div>
          <div><dt>기준면 · 시간</dt><dd>{({ front: "앞면", middle: "중앙면" })[trajectory.plane] ?? "N/A"} · {quantity(trajectory.duration_s * 1000, "ms")}</dd></div>
          <div><dt>가로 교차점 오차</dt><dd>{quantity(Number.isFinite(trajectory.x_residual_m) ? trajectory.x_residual_m * 1000 : null, "mm")}</dd></div>
          {Number.isFinite(trajectory.crossing_residual_cm) && <div><dt>원본 교차점 오차</dt><dd>{quantity(trajectory.crossing_residual_cm, "cm")}</dd></div>}
          <div><dt>{pitch.league === "COLLEGE" ? "계측 플레이트 높이" : "원본 계산 높이"}</dt><dd>{quantity(trajectory.source_plate_z_m, "m")}</dd></div>
          <div><dt>재구성 버전</dt><dd>{value(trajectory.model_version)}</dd></div>
        </dl>
      </details> : <>
        <p className="missing">3D 미지원 · {trajectory.reason}</p>
        <p className="footnote">원본 위치 x / z · {quantity(pitch.plate_x_cm, "cm")} / {quantity(pitch.plate_z_cm, "cm")}</p>
      </>}
    </article>;
  })}</div>;
}
