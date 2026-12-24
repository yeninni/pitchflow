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

const Icon = ({ children }) => <svg className="nav-icon" viewBox="0 0 20 20" fill="none"
  stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{children}</svg>;
const icons = {
  overview: <Icon><rect x="3" y="3" width="5.6" height="5.6" rx="1.4" /><rect x="11.4" y="3" width="5.6" height="5.6" rx="1.4" /><rect x="3" y="11.4" width="5.6" height="5.6" rx="1.4" /><rect x="11.4" y="11.4" width="5.6" height="5.6" rx="1.4" /></Icon>,
  players: <Icon><circle cx="10" cy="6.8" r="3.1" /><path d="M4 16.4c.9-2.7 3.2-4.2 6-4.2s5.1 1.5 6 4.2" /></Icon>,
  tracking: <Icon><path d="M3 14.5c2.4 0 3.4-6.8 6.3-6.8 2.8 0 2.8 5.2 5.2 5.2 1.2 0 1.9-1.6 2.5-3.4" /><circle cx="9.3" cy="7.8" r="1.1" fill="currentColor" stroke="none" /></Icon>,
  matchup: <Icon><path d="M4 7h11M12 3.8 15.2 7 12 10.2M16 13H5M8 9.8 4.8 13 8 16.2" /></Icon>,
  games: <Icon><circle cx="10" cy="10" r="6.8" /><path d="M10 6.4V10l2.5 1.6" /></Icon>,
  data: <Icon><ellipse cx="10" cy="5" rx="5.8" ry="2.4" /><path d="M4.2 5v5c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4V5M4.2 10v5c0 1.3 2.6 2.4 5.8 2.4s5.8-1.1 5.8-2.4v-5" /></Icon>,
};

const pages = [
  ["/", "Overview", "overview", Overview],
  ["/players", "Player Lab", "players", PlayerLab],
  ["/tracking", "Pitch Tracking", "tracking", Tracking],
  ["/matchup", "Matchup", "matchup", Matchup],
  ["/games", "Game Analysis", "games", Games],
  ["/data", "Data Engineering", "data", DataEngineering],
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
  const scopeLabel = college ? "대학 야구 공개 계측" : `${league} · ${isSnapshot ? "공개 스냅샷" : "실제 트래킹 데이터"}`;
  return (
    <div className="workspace">
      <header className="topbar">
        <button className="mobile-menu" aria-label="☰ 메뉴" aria-expanded={menuOpen} aria-controls="page-navigation"
          onClick={() => setMenuOpen(!menuOpen)}><svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" aria-hidden="true"><path d="M2.5 4h11M2.5 8h11M2.5 12h11" /></svg>메뉴</button>
        <a href={link("/")} className="brand">
          <span className="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#0c2340" /><circle cx="16" cy="16" r="8.4" fill="none" stroke="#7db6f2" strokeWidth="1.3" /><path d="M9.9 13.1c3.4 1.3 6 3.9 7.2 7.6M22.1 18.9c-3.4-1.3-6-3.9-7.2-7.6" fill="none" stroke="#ffffff" strokeWidth="1.5" strokeLinecap="round" /><circle cx="16" cy="16" r="1.6" fill="#ffffff" /></svg></span>
          <span className="brand-name">PITCHFLOW</span>
          <span className="brand-tag" aria-hidden="true">BASEBALL<br />TRACKING</span>
        </a>
        <div className="league-switch" role="group" aria-label="리그">
          {scopes.map((item) => <a key={item} href={link(path, { league: item, tab: trackingTab })}
            aria-current={item === league ? "true" : undefined}>{item === COLLEGE ? "대학 야구 데모" : item}</a>)}
        </div>
      </header>
      <aside className={`sidebar ${menuOpen ? "expanded" : ""}`}>
        <nav aria-label="주 메뉴" id="page-navigation">
          <p className="nav-label">Analytics</p>
          {pages.map(([item, label, icon]) => (
            <a href={link(item, { season: route.params.get("season") })} key={item}
              aria-current={path === item ? "page" : undefined}>{icons[icon]}<span>{label}</span></a>
          ))}
        </nav>
        <div className="sidebar-footer">
          <span className="scope-pill"><span className="status-dot" />{scopeLabel}</span>
          <p>독립 야구 데이터 분석 프로젝트</p>
          <a className="sidebar-link" href="https://github.com/yeninni/pitchflow" target="_blank" rel="noreferrer">소스와 산출물 · GitHub ↗</a>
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
