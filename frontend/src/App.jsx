import { lazy, Suspense, useEffect, useState } from "react";

import { api } from "./api/client.js";
import { Result, useRequest } from "./components/shared.jsx";
import { COLLEGE } from "./api/college.js";
import PublicDemo from "./pages/PublicDemo.jsx";
import PublicSnapshot from "./pages/PublicSnapshot.jsx";
import Overview from "./pages/Overview.jsx";
import PlayerLab from "./pages/PlayerLab.jsx";
import Tracking from "./pages/Tracking.jsx";
import Matchup from "./pages/Matchup.jsx";
import Games from "./pages/Games.jsx";
import DataEngineering from "./pages/DataEngineering.jsx";
import "./styles.css";

const pages = [
  ["/", "Overview", "▦", Overview],
  ["/players", "Player Lab", "◎", PlayerLab],
  ["/tracking", "Pitch Tracking", "∿", Tracking],
  ["/matchup", "Matchup", "⇄", Matchup],
  ["/games", "Game Analysis", "◷", Games],
  ["/data", "Data Engineering", "▤", DataEngineering],
];
const PublicKboDirectory = lazy(() => import("./pages/PublicKboDirectory.jsx"));
const PublicKboPlayers = lazy(() => import("./pages/PublicKboPlayers.jsx"));
const CollegePortfolio = lazy(() => import("./pages/CollegePortfolio.jsx"));
const isSnapshot = import.meta.env.VITE_DATA_MODE === "snapshot";

async function getSnapshot(signal) {
  const response = await fetch(`${import.meta.env.BASE_URL}summary.json`, { signal });
  if (!response.ok) throw new Error(`스냅샷 HTTP ${response.status}`);
  const snapshot = await response.json();
  if (snapshot.version !== 1) throw new Error("스냅샷 형식을 지원하지 않습니다.");
  return snapshot;
}

const readRoute = () => {
  const [path, search = ""] = (window.location.hash.slice(1) || "/").split("?");
  return { path, params: new URLSearchParams(search) };
};

function href(path, params = {}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value != null && value !== "") query.set(key, value);
  }
  return `#${path}${query.size ? `?${query}` : ""}`;
}

export default function App() {
  const [route, setRoute] = useState(readRoute);
  const [menuOpen, setMenuOpen] = useState(false);
  const publicScopes = ["KBO", "MLB", COLLEGE];
  const scopes = isSnapshot ? publicScopes : ["KBO", "MLB"];
  const requestedLeague = route.params.get("league");
  const league = scopes.includes(requestedLeague) ? requestedLeague : scopes[0];
  const college = league === COLLEGE;
  const selected = pages.find(([path]) => path === route.path) ?? pages[0];
  const Page = selected[3];
  const catalog = useRequest(isSnapshot ? null : league, (signal) => api.catalog({ league }, signal));
  const snapshot = useRequest(isSnapshot && (selected[0] === "/" || selected[0] === "/data") ? "snapshot" : null, getSnapshot);
  useEffect(() => {
    const onHash = () => {
      setRoute(readRoute());
      setMenuOpen(false);
    };
    window.addEventListener("hashchange", onHash);
    return () => window.removeEventListener("hashchange", onHash);
  }, []);
  const [path] = selected;
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  const link = (next, params = {}) => href(next, { league, ...params });
  const trackingTab = isSnapshot && path === "/tracking" ? route.params.get("tab") : null;
  const setFilters = (values) => {
    window.location.hash = link(path, { ...Object.fromEntries(route.params), ...values });
  };
  return (
    <div className="workspace">
      <header className="topbar">
        <button className="mobile-menu" aria-expanded={menuOpen} aria-controls="page-navigation"
          onClick={() => setMenuOpen(!menuOpen)}>☰ 메뉴</button>
        <a href={link("/")} className="brand"><span className="brand-mark">◈</span>PITCHFLOW</a>
        <div className="league-switch" role="group" aria-label="리그">
          {scopes.map((item) => <a key={item} href={link(path, { league: item, tab: trackingTab })}
            aria-current={item === league ? "true" : undefined}>{item === COLLEGE ? "대학 야구 데모" : item}</a>)}
        </div>
      </header>
      <aside className={`sidebar ${menuOpen ? "expanded" : ""}`}>
        <nav aria-label="주 메뉴" id="page-navigation">{pages.map(([item, label, icon]) => (
          <a href={link(item, { season: route.params.get("season") })} key={item}
            aria-current={path === item ? "page" : undefined}><span aria-hidden="true">{icon}</span>{label}</a>
        ))}</nav>
        <div className="sidebar-footer"><span className="status-dot" />{college ? "대학 야구" : league} · {isSnapshot ? "공개 스냅샷" : "실제 트래킹 데이터"}
          <p>독립 야구 데이터 분석 프로젝트</p>
        </div>
      </aside>
      <main key={`${league}:${path}`} id="main-content">
        {isSnapshot && league === "KBO" && path === "/players" ?
          <Suspense fallback={<p className="state">KBO 선수 정보를 불러오는 중…</p>}>
            <PublicKboDirectory params={route.params} setFilters={setFilters}>
              {import.meta.env.VITE_KBO_AGGREGATES === "1" &&
                <PublicKboPlayers params={route.params} setFilters={setFilters} />}
            </PublicKboDirectory>
          </Suspense> : college ? <Suspense fallback={<p className="state" role="status">공개 계측 자료를 불러오는 중…</p>}>
          <CollegePortfolio {...{ path, params: route.params, setFilters, link, snapshot }} title={selected[1]} />
        </Suspense> : isSnapshot && path !== "/" && path !== "/data"
          ? <PublicDemo {...{ path, league, setFilters, link }} title={selected[1]} params={route.params} />
          : isSnapshot ? <Result request={snapshot}>{(data) => {
          const seasons = data.seasons.filter((row) => row.league === league);
          const requested = route.params.get("season");
          const season = seasons.some((row) => String(row.season) === requested) ? requested : String(seasons.at(-1)?.season);
          return <PublicSnapshot {...{ path, league, season, setFilters, link }} title={selected[1]} snapshot={data} />;
        }}</Result> : <Result request={catalog}>{({ items }) => {
          if (!items.length) return <p className="state">{league}에 적재된 경기 데이터가 없습니다.</p>;
          const requested = route.params.get("season");
          const season = items.some((row) => String(row.season) === requested) ? requested : String(items[0].season);
          return <Page {...{ league, season, setFilters, link }} catalog={items} params={route.params} />;
        }}</Result>}
      </main>
    </div>
  );
}
