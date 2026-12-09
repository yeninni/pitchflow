import { useEffect, useState } from "react";
import { api } from "./api/client.js";

const TABS = ["Overview", "Players", "Games", "Pipeline"];

export default function App() {
  const [tab, setTab] = useState("Overview");
  const [health, setHealth] = useState(null);
  const [overview, setOverview] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.health().then(setHealth).catch((e) => setError(e.message));
    api.overview().then(setOverview).catch(() => {});
  }, []);

  return (
    <div style={{ fontFamily: "system-ui, sans-serif", background: "#0b1a33", color: "#fff", minHeight: "100vh" }}>
      <header style={{ padding: "18px 24px", borderBottom: "1px solid #1e3557" }}>
        <strong>BEARS DATA LAB</strong>
        <span style={{ marginLeft: 12, fontSize: 12, color: "#8fa8c8" }}>
          개인 포트폴리오 · 두산베어스 공식 서비스 아님
        </span>
      </header>
      <nav style={{ display: "flex", gap: 8, padding: "12px 24px" }}>
        {TABS.map((t) => (
          <button key={t} onClick={() => setTab(t)}
            style={{ padding: "8px 14px", borderRadius: 8, border: "1px solid #1e3557",
              background: tab === t ? "#1f4f9c" : "transparent", color: "#fff", cursor: "pointer" }}>
            {t}
          </button>
        ))}
      </nav>
      <main style={{ padding: "8px 24px 48px" }}>
        {error && <p style={{ color: "#ff8a8a" }}>API 연결 실패: {error}</p>}
        {tab === "Overview" && (
          <section>
            <p>DB 상태: {health ? (health.database.connected ? "연결됨" : "끊김") : "확인 중"}</p>
            {overview ? (
              <ul>
                <li>적재 투구 수: {overview.pitch_count.toLocaleString()}</li>
                <li>선수 수: {overview.player_count.toLocaleString()}</li>
              </ul>
            ) : (
              <p style={{ color: "#8fa8c8" }}>적재된 데이터가 없습니다.</p>
            )}
          </section>
        )}
        {tab !== "Overview" && <p style={{ color: "#8fa8c8" }}>{tab} 화면은 구현 예정입니다.</p>}
      </main>
    </div>
  );
}
