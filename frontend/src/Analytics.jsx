import { useEffect, useState } from "react";
import { api } from "./api/client.js";

const fmt = (value) => value == null ? "N/A" : value.toLocaleString("ko-KR", { maximumFractionDigits: 2 });
const triplet = (...values) => values.every((value) => value != null) ? values.map(fmt).join(" / ") : "N/A";

export default function Analytics({ league, onSwitch }) {
  const [seasons, setSeasons] = useState(null);
  const [season, setSeason] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const request = new AbortController();
    api.seasons({ league }, request.signal).then(({ items }) => {
      setSeasons(items);
      setSeason(items[0]?.season ?? null);
    }).catch((error) => {
      if (!request.signal.aborted) setError(error.message);
    });
    return () => request.abort();
  }, [league]);

  return (
    <section>
      <h1>{league} 투구 분석</h1>
      {error && <p role="alert">시즌 목록을 불러오지 못했습니다 ({error}).</p>}
      {!error && !seasons && <p role="status">시즌 데이터를 불러오는 중입니다.</p>}
      {seasons?.length === 0 && (
        <>
          <p>{league === "KBO" ? "KBO 실데이터 미확보 또는 미적재 상태입니다." : "적재된 레코드가 없습니다."}</p>
          {league === "KBO" && <button onClick={onSwitch}>MLB 데이터 보기</button>}
        </>
      )}
      {season !== null && (
        <>
          <label>시즌 <select value={season} onChange={(event) => setSeason(Number(event.target.value))}>
            {[...new Set(seasons.map((row) => row.season))].map((year) => <option key={year}>{year}</option>)}
          </select></label>
          <ul className="source">
            {seasons.filter((row) => row.season === season).map((row) => (
              <li key={row.source}>{row.source} · {fmt(row.game_count)}경기 · {fmt(row.pitch_count)}구</li>
            ))}
          </ul>
          <SeasonBreakdown key={season} league={league} season={season} />
        </>
      )}
    </section>
  );
}

async function fetchSeasonPitchers(filters, signal) {
  const limit = 200;
  const rows = [];
  for (let offset = 0; ; offset += limit) {
    const { items } = await api.pitchers({ ...filters, limit, offset }, signal);
    rows.push(...items);
    if (items.length < limit) return rows;
  }
}

function SeasonBreakdown({ league, season }) {
  const [teams, setTeams] = useState([]);
  const [team, setTeam] = useState("");
  const [player, setPlayer] = useState("");
  const [pitchers, setPitchers] = useState(null);
  const [vectors, setVectors] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    const request = new AbortController();
    api.teams({ league, season }, request.signal).then(({ items }) => setTeams(items)).catch((error) => {
      if (!request.signal.aborted) setError(error.message);
    });
    return () => request.abort();
  }, [league, season]);

  useEffect(() => {
    const request = new AbortController();
    fetchSeasonPitchers({ league, season, team }, request.signal).then(setPitchers).catch((error) => {
      if (!request.signal.aborted) setError(error.message);
    });
    return () => request.abort();
  }, [league, season, team]);

  useEffect(() => {
    const request = new AbortController();
    api.vectors({ league, season, team, player_id: player }, request.signal).then(({ items }) => {
      if (!request.signal.aborted) setVectors(items);
    }).catch((error) => {
      if (!request.signal.aborted) setError(error.message);
    });
    return () => request.abort();
  }, [league, season, team, player]);

  const selectedPitcher = pitchers?.find((row) => String(row.player_id) === player);
  const selected = teams.filter((row) => !team || row.team === team);
  return (
    <>
      <div className="controls">
        <label>구단 <select value={team} onChange={(event) => {
          setTeam(event.target.value);
          setPlayer("");
          setPitchers(null);
          setVectors(null);
          setError(null);
        }}>
          <option value="">전체</option>
          {[...new Set(teams.map((row) => row.team))].filter(Boolean).sort().map((code) => <option key={code}>{code}</option>)}
        </select></label>
        <label>투수 <select value={player} onChange={(event) => {
          setPlayer(event.target.value);
          setVectors(null);
          setError(null);
        }}>
          <option value="">전체</option>
          {pitchers?.map((item) => (
            <option key={item.player_id} value={item.player_id}>{item.player_name ?? item.external_id} · {fmt(item.pitch_count)}구</option>
          ))}
        </select></label>
      </div>
      {error ? <p role="alert">분석 데이터를 불러오지 못했습니다 ({error}).</p>
        : !vectors || !pitchers ? <p role="status">분석 데이터를 불러오는 중입니다.</p> : (
          <>
            <div className="table-scroll"><table>
              <caption>구단별 투구 요약</caption>
              <thead><tr><th>구단</th><th>출처</th><th>경기</th><th>투구</th><th>평균 구속 (km/h)</th><th>구속 표본</th></tr></thead>
              <tbody>{selected.map((row) => <tr key={row.team + row.source}>
                <th scope="row">{row.team ?? "N/A"}</th><td>{row.source}</td><td>{fmt(row.game_count)}</td>
                <td>{fmt(row.pitch_count)}</td><td>{fmt(row.avg_velocity_kmh)}</td><td>{fmt(row.velocity_sample_count)}</td>
              </tr>)}</tbody>
            </table></div>
            {selectedPitcher && <p className="source">
              {selectedPitcher.player_name ?? selectedPitcher.external_id} · {fmt(selectedPitcher.game_count)}경기
              {" · "}{fmt(selectedPitcher.pitch_count)}구 · 평균 {fmt(selectedPitcher.avg_velocity_kmh)}km/h
              {" · "}구속 표본 {fmt(selectedPitcher.velocity_sample_count)}구
            </p>}
            <div className="table-scroll"><table>
              <caption>구종별 트래킹 평균</caption>
              <thead><tr><th>구종 / 출처</th><th>투구</th><th>플레이트 x/z (cm)</th>
                <th>위치 표본</th><th>추적 위치 x/y/z (cm)</th><th>속도 벡터 (m/s)</th>
                <th>가속도 벡터 (m/s²)</th><th>벡터 표본</th></tr></thead>
              <tbody>{vectors.map((row) => (
                <tr key={JSON.stringify([row.source, row.source_schema_version, row.pitch_type, row.plate_reference, row.tracking_reference_y_cm])}>
                  <th scope="row">{row.pitch_type ?? "N/A"} <small>{row.source}{row.tracking_reference_y_cm !== null && ` · y ${fmt(row.tracking_reference_y_cm)} cm`}</small></th><td>{fmt(row.pitch_count)}</td>
                  <td>{triplet(row.avg_plate_x_cm, row.avg_plate_z_cm)}<small>{row.plate_reference ?? "N/A"}
                    {row.plate_z_method && " · z 궤적 계산"}</small></td>
                  <td>{fmt(row.plate_count)}</td>
                  <td>{triplet(row.avg_release_x_cm, row.avg_release_y_cm, row.avg_release_z_cm)}</td>
                  <td>{triplet(row.avg_vx_mps, row.avg_vy_mps, row.avg_vz_mps)}</td>
                  <td>{triplet(row.avg_ax_mps2, row.avg_ay_mps2, row.avg_az_mps2)}</td>
                  <td>{fmt(row.velocity_vector_count)} / {fmt(row.acceleration_vector_count)}</td>
                </tr>
              ))}</tbody>
            </table></div>
            {vectors.length === 0 && <p>선택한 범위에 투구 데이터가 없습니다.</p>}
          </>
        )}
    </>
  );
}
