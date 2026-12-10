import { useMemo, useState } from "react";
import { FlightPlayer } from "./PitchFlight.jsx";
import PlayerSilhouette from "./PlayerSilhouette.jsx";
import { simulatedPitches } from "./simulatedPitches.js";

export default function SimulationDemo() {
  const [selected, setSelected] = useState(["FF", "SL", "CU"]);
  const tracks = useMemo(() => simulatedPitches.filter(({ id }) => selected.includes(id)), [selected]);

  function toggle(id) {
    setSelected((old) => old.includes(id) ? old.filter((value) => value !== id) : [...old, id]);
  }

  return <section className="simulation-layout" aria-label="시뮬레이션 투구 비교">
    <div className="panel simulation-stage">
      <div className="panel-head">
        <div><h2>시뮬레이션 투구장</h2><p>가상 기준 투수의 구종별 궤적입니다. 실제 선수나 경기 데이터와 연결되지 않습니다.</p></div>
      </div>
      <FlightPlayer {...{ tracks }} simulation />
    </div>
    <aside className="panel simulation-arsenal">
      <div className="simulation-profile">
        <PlayerSilhouette size={56} />
        <div><h2>구종 비교</h2><p>가상 기준 투수</p></div>
      </div>
      <div className="simulation-choices" role="group" aria-label="시뮬레이션 구종">
        {simulatedPitches.map(({ id, name, color }) => <button key={id} type="button"
          aria-pressed={selected.includes(id)} disabled={selected.length === 1 && selected.includes(id)}
          onClick={() => toggle(id)}>
          <span className="simulation-swatch" style={{ background: color }} aria-hidden="true" />
          <span>{name}</span><small>{id}</small>
        </button>)}
      </div>
      <p className="footnote">구종을 선택해 한 화면에서 비교하세요. 스트라이크존은 고정 참고 영역입니다.</p>
    </aside>
  </section>;
}
