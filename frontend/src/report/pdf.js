// Four A4 pages drawn as vectors, so charts stay sharp at any print size.
import { jsPDF } from "jspdf";
import regular from "../assets/fonts/SUIT-Regular.ttf?url";
import bold from "../assets/fonts/SUIT-Bold.ttf?url";
import { zoneCells, zoneShade } from "../components/ZoneMap.jsx";
import { pitchColor, teamLabel } from "../components/shared.jsx";

const W = 210, H = 297, M = 14, INNER = W - 2 * M;
const ink = "#1d2b45", muted = "#51617c", navy = "#173f8f", blue = "#1f62d0", red = "#dc2f28", line = "#d3e4f6", soft = "#f2f8ff", yellow = "#ffc531";
const num = (value, digits = 1, unit = "") => value == null ? "N/A" : `${Number(value).toFixed(digits)}${unit}`;
const ascii = (text) => String(text).replace(/[–−—]/g, "-");
const tick = (value) => Number.isInteger(value) ? String(value) : value.toFixed(1);
const LOW = "표본 부족";

async function base64(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`글꼴 HTTP ${response.status}`);
  const bytes = new Uint8Array(await response.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

export const fileName = (report) => `PITCHFLOW_${report.player.name.replace(/[\\/:*?"<>|\s]+/g, "-")}_${report.season}_Scouting_Report.pdf`;

export async function buildReport(report, created = new Date()) {
  const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true, putOnlyUsedFonts: true });
  for (const [name, url, style] of [["SUIT-Regular.ttf", regular, "normal"], ["SUIT-Bold.ttf", bold, "bold"]]) {
    pdf.addFileToVFS(name, await base64(url));
    pdf.addFont(name, "SUIT", style);
  }
  const { player, types, league } = report;
  const scope = player.league;
  const text = (value, x, y, { size = 9, color = ink, style = "normal", align = "left", width } = {}) => {
    pdf.setFont("SUIT", style).setFontSize(size).setTextColor(color);
    const lines = width ? pdf.splitTextToSize(ascii(value), width) : ascii(value);
    pdf.text(lines, x, y, { align, lineHeightFactor: 1.45 });
    return Array.isArray(lines) ? lines.length * size * 0.3528 * 1.45 : size * 0.3528 * 1.45;
  };
  const box = (x, y, w, h, fill, stroke) => { if (fill) pdf.setFillColor(fill); if (stroke) pdf.setDrawColor(stroke).setLineWidth(0.25); pdf.roundedRect(x, y, w, h, 1.6, 1.6, fill && stroke ? "FD" : fill ? "F" : "S"); };
  const title = (value, y, x = M, width = INNER) => { text(value, x, y, { size: 12, style: "bold", color: navy }); pdf.setDrawColor(yellow).setLineWidth(0.8).line(x, y + 2, x + Math.min(width, 16), y + 2); };
  const dot = (type, x, y, r = 1.2) => { pdf.setFillColor(pitchColor(type)); pdf.circle(x, y, r, "F"); };
  const generated = created.toLocaleString("ko-KR", { timeZone: "Asia/Seoul", dateStyle: "medium", timeStyle: "short" });

  const header = (page, name) => {
    pdf.setFillColor("#2368cf").rect(0, 0, W, 13, "F");
    pdf.setFillColor(yellow).rect(0, 13, W, 1.4, "F");
    text("PITCHFLOW", M, 8.6, { size: 12, style: "bold", color: "#ffffff" });
    text(`${player.name} · ${report.season} 시즌 · ${name}`, W - M, 8.4, { size: 8.5, color: "#ffffff", align: "right" });
    pdf.setDrawColor(line).setLineWidth(0.25).line(M, H - 14, W - M, H - 14);
    text(`출처: ${report.source}`, M, H - 9.5, { size: 7, color: muted });
    text(`분석 기간 ${player.period.join(" ~ ")} · 생성 ${generated}`, M, H - 6, { size: 7, color: muted });
    text(`${page} / 4`, W - M, H - 7.5, { size: 8, color: muted, align: "right" });
  };
  const table = (y, widths, head, rows, { size = 7.6, height = 6 } = {}) => {
    const place = (cells, top, style, color) => { let x = M; cells.forEach((cell, i) => {
      const item = cell && typeof cell === "object" ? cell : { value: cell };
      if (item.fill) { pdf.setFillColor(item.fill).rect(x + .3, top + .3, widths[i] - .6, height - .6, "F"); }
      if (item.type) dot(item.type, x + 2.4, top + height / 2);
      text(item.value ?? "", i ? x + widths[i] - 1.8 : x + (item.type ? 4.8 : 1.6), top + height * .67, { size, style, color: item.color ?? color, align: i ? "right" : "left" });
      x += widths[i]; }); };
    pdf.setFillColor("#e6f0ff").rect(M, y, INNER, height, "F");
    place(head, y, "bold", navy);
    rows.forEach((row, r) => { const top = y + height * (r + 1); place(row, top, "normal", ink); pdf.setDrawColor(line).setLineWidth(.2).line(M, top + height, W - M, top + height); });
    return y + height * (rows.length + 1);
  };
  const frame = (x, y, w, h, [x0, x1], [y0, y1], xLabel, yLabel, xTicks = 4) => {
    const px = (v) => x + (v - x0) / (x1 - x0) * w, py = (v) => y + h - (v - y0) / (y1 - y0) * h;
    pdf.setLineWidth(.2);
    for (let i = 0; i <= 4; i++) { const v = y0 + (y1 - y0) * i / 4; pdf.setDrawColor(line).line(x, py(v), x + w, py(v)); text(tick(v), x - 1.5, py(v) + 1, { size: 6.5, color: muted, align: "right" }); }
    if (xTicks) for (let i = 0; i <= xTicks; i++) { const v = x0 + (x1 - x0) * i / xTicks; text(tick(v), px(v), y + h + 3.6, { size: 6.5, color: muted, align: "center" }); }
    text(xLabel, x + w, y + h + 7.4, { size: 7, color: muted, align: "right" }); text(yLabel, x, y - 1.8, { size: 7, color: muted });
    return [px, py];
  };

  // 1: profile, key figures, summary
  header(1, "핵심 요약");
  text("SCOUTING REPORT", M, 26, { size: 10, style: "bold", color: red });
  text(player.name, M, 36, { size: 22, style: "bold", color: navy });
  const hand = { R: "우", L: "좌", S: "양" };
  text([player.team.map((t) => teamLabel(scope, t)).join(", "), player.throws && `${hand[player.throws]}투`, player.bats && `${hand[player.bats]}타`, `${report.season} 시즌`, `${player.games}경기`, `${player.pitches}구`].filter(Boolean).join("  ·  "), M, 43, { size: 9.5, color: muted });
  text(`구속, 위치, 구종이 모두 기록된 투구 ${num(player.analyzable_pct, 1, "%")}`, M, 48.5, { size: 8.5, color: muted });
  title("주요 지표", 59);
  report.kpis.forEach((k, i) => {
    const w = (INNER - 9) / 4, x = M + (i % 4) * (w + 3), y = 65 + Math.floor(i / 4) * 24;
    box(x, y, w, 21, soft, line);
    text(k.label, x + 3, y + 5.6, { size: 8, color: muted, style: "bold" });
    const value = k.value == null ? "N/A" : k.key === "batting_avg" ? k.value.toFixed(3) : k.key === "pitch_types" ? String(k.value) : k.value.toFixed(1);
    text(`${value}${k.value != null && k.unit ? ` ${k.unit}` : ""}`, x + 3, y + 12.8, { size: 13.5, style: "bold", color: navy });
    text(k.numerator != null ? `${k.numerator} / ${k.denominator}` : `표본 ${k.denominator}`, x + 3, y + 17.8, { size: 7, color: muted });
  });
  title("분석 요약", 146);
  let y = 154;
  for (const note of report.comments) {
    const lines = pdf.setFont("SUIT", "normal").setFontSize(9).splitTextToSize(ascii(note.text), INNER - 34);
    const h = Math.max(8.5, lines.length * 4.6 + 4);
    box(M, y, INNER, h, note.held ? "#f7f7f7" : soft);
    text(note.category, M + 3, y + 5.6, { size: 8.5, style: "bold", color: note.held ? muted : navy });
    text(note.text, M + 31, y + 5.6, { size: 9, width: INNER - 34, color: note.held ? muted : ink });
    y += h + 1.8;
  }
  text("문장은 계산값을 정해진 규칙으로 옮긴 것입니다. 회색 항목은 표본이나 입력이 부족해 해석을 보류했습니다.", M, y + 3.5, { size: 7.5, color: muted });

  // 2: pitch types
  pdf.addPage(); header(2, "구종별 분석");
  title("구종 구성과 성과", 24);
  y = table(30, [30, 15, 17, 20, 20, 18, 20, 22, 20], ["구종", "투구", "구사율", "평균 km/h", "최고 km/h", "표준편차", "스트라이크", "헛스윙률", "존 투구율"],
    types.map((t) => [{ value: `${t.name}${t.low_sample ? " *" : ""}`, type: t.type }, t.count, num(t.usage_pct, 1, "%"), num(t.avg_velocity), num(t.max_velocity), num(t.sd_velocity, 2), num(t.strike_pct, 1, t.strike_pct == null ? "" : "%"), t.whiff_pct == null ? "N/A" : `${t.whiff_pct.toFixed(1)}% (${t.whiffs}/${t.swings})`, num(t.zone_pct, 1, t.zone_pct == null ? "" : "%")]));
  text(`* ${report.thresholds.type}구 미만으로 표본 부족`, M, y + 5, { size: 7.5, color: muted });
  y += 14; title("구사율", y); y += 6;
  let left = M;
  for (const t of types) { const w = INNER * t.count / player.pitches; pdf.setFillColor(pitchColor(t.type)).rect(left, y, Math.max(.4, w - .5), 9, "F"); left += w; }
  left = M;
  for (const t of types) { dot(t.type, left + 1.2, y + 13.6); const label = `${t.name} ${num(t.usage_pct, 1, "%")}`; text(label, left + 3.6, y + 14.6, { size: 8 }); left += pdf.getTextWidth(label) + 9; }
  y += 26;
  const speeds = types.filter((t) => t.box);
  title("구속 분포", y, M, 86); title("무브먼트", y, M + 98, 84);
  if (speeds.length) {
    const lo = Math.floor(Math.min(...speeds.map((t) => t.box[0])) / 5) * 5, hi = Math.ceil(Math.max(...speeds.map((t) => t.box[4])) / 5) * 5;
    const top = y + 10, h = 68, px = (v) => M + 20 + (v - lo) / (hi - lo) * 64;
    for (let i = 0; i <= 4; i++) { const v = lo + (hi - lo) * i / 4; pdf.setDrawColor(line).setLineWidth(.2).line(px(v), top, px(v), top + h); text(tick(v), px(v), top + h + 3.8, { size: 6.5, color: muted, align: "center" }); }
    speeds.forEach((t, i) => { const cy = top + h * (i + .5) / speeds.length, b = t.box;
      text(t.name, M, cy + 1, { size: 8 }); pdf.setDrawColor(muted).setLineWidth(.4).line(px(b[0]), cy, px(b[4]), cy);
      pdf.setFillColor(pitchColor(t.type)).rect(px(b[1]), cy - 3, Math.max(.6, px(b[3]) - px(b[1])), 6, "F"); pdf.setDrawColor("#ffffff").setLineWidth(.8).line(px(b[2]), cy - 3, px(b[2]), cy + 3); });
    text("km/h · 상자는 가운데 50%, 흰 선은 중앙값", M, top + h + 9, { size: 7, color: muted });
  }
  if (report.movement.length) {
    const span = Math.ceil(Math.max(20, ...report.movement.flatMap((m) => [Math.abs(m[0]), Math.abs(m[1])])) / 10) * 10;
    const [px, py] = frame(M + 106, y + 12, 70, 66, [-span, span], [-span, span], "좌우 cm (포수가 본 방향)", "상하 cm");
    pdf.setDrawColor("#a6c4e6").setLineWidth(.3).line(px(0), py(-span), px(0), py(span)).line(px(-span), py(0), px(span), py(0));
    pdf.setDrawColor("#ffffff").setLineWidth(.15);
    for (const m of report.movement) { pdf.setFillColor(pitchColor(m[2])); pdf.circle(px(m[0]), py(m[1]), .95, "FD"); }
  } else text("운동 벡터가 없어 계산하지 않음", M + 98, y + 14, { size: 8.5, color: muted });
  y += 96; title("투구 결과", y);
  const names = { ball: "볼", called: "루킹", swinging: "헛스윙", foul: "파울", inplay: "인플레이", hbp: "사구" };
  table(y + 6, [38, 24, 24, 24, 24, 24, 24], ["구종", ...Object.values(names)], types.map((t) => [{ value: t.name, type: t.type }, ...Object.keys(names).map((k) => t.outcomes[k] ?? 0)]), { height: 5.6 });

  // 3: location and situations
  pdf.addPage(); header(3, "투구 위치와 상황");
  title("투구 위치 (포수가 본 방향)", 24);
  const maps = [["전체 투구 빈도", "all", "pitches"], ["헛스윙률", "all", "whiff"], ["2스트라이크 이후 빈도", "two_strikes", "pitches"], ...types.slice(0, 3).map((t) => [`${t.name} 빈도`, `type:${t.type}`, "pitches"])];
  maps.forEach(([label, key, mode], i) => {
    const size = 48, x = M + (i % 3) * 62 + 4, top = 34 + Math.floor(i / 3) * 62, unit = size / 5;
    const { total, cells, max } = zoneCells(report.locations.grids[key] ?? [], mode, report.locations.min_cell);
    text(`${label} · ${total}구`, x, top - 2, { size: 8, style: "bold" });
    for (let k = 0; k < 25; k++) {
      const col = k % 5, row = Math.floor(k / 5), c = cells.find((item) => item.col === col && item.row === row), share = c && !c.low && c.value != null ? c.value / max : null;
      const cx = x + col * unit, cy = top + (4 - row) * unit;
      if (share == null) pdf.setFillColor("#f0f3f8"); else pdf.setFillColor(...zoneShade(share));
      pdf.rect(cx + .25, cy + .25, unit - .5, unit - .5, "F");
      if (c?.whole) text(c.low ? "-" : `${Math.round(100 * c.value)}%`, cx + unit / 2, cy + unit / 2 + 1, { size: 7, align: "center", color: share > .45 ? "#ffffff" : ink });
    }
    pdf.setDrawColor(red).setLineWidth(.6).rect(x + unit, top + unit, unit * 3, unit * 3, "S");
  });
  text(`빨간 상자는 참고 스트라이크존. 비율은 분모가 ${report.locations.min_cell}개보다 적은 칸을 -로 표시. ${report.locations.batter_side_reason ? "좌타자와 우타자 구분은 자료에 없음." : ""}`, M, 151, { size: 7.5, color: muted });
  title("볼카운트별 구종 선택", 161);
  const cols = types.slice(0, 6), first = 34, rest = (INNER - first - 18 - 20) / cols.length;
  const mixRow = (label, r) => [label, r.pitches ?? "N/A", ...cols.map((t) => { const share = r.mix?.[t.type]?.[1] ?? 0; const strength = Math.min(.55, share / 150);
    return { value: r.pitches ? `${share.toFixed(0)}%` : "-", fill: r.pitches && !r.low_sample ? `#${[31, 98, 208].map((v) => Math.round(255 + (v - 255) * strength).toString(16).padStart(2, "0")).join("")}` : null }; }), r.pitches == null ? "자료 없음" : r.low_sample ? LOW : "충분"];
  const widths = [first, 18, ...cols.map(() => rest), 20];
  y = table(167, widths, ["카운트", "투구", ...cols.map((t) => t.name), "표본"], report.situations.matrix.map((r) => mixRow(r.count, r)), { height: 4.5, size: 7 });
  title("주요 상황", y + 9);
  table(y + 13.5, widths, ["상황", "투구", ...cols.map((t) => t.name), "표본"], report.situations.cases.filter((c) => c.pitches != null).map((r) => mixRow(r.label, r)), { height: 4.9, size: 7 });

  // 4: workload, notes, definitions
  pdf.addPage(); header(4, "투구 수별 변화와 기준");
  title("투구 수별 변화", 24);
  const buckets = report.performance.filter((b) => b.pitches);
  [["직구 평균 구속 (km/h)", "fastball_velocity", M + 8], ["스트라이크 비율 (%)", "strike_pct", M + 104]].forEach(([label, key, x]) => {
    const points = buckets.map((b, i) => ({ i, value: b[key], low: b.low_sample, label: b.label })).filter((p) => p.value != null);
    if (points.length < 2) { text(`${label}: 두 구간 이상의 기록이 없어 그래프를 그리지 않음`, x - 8, 40, { size: 8.5, color: muted, width: 78 }); return; }
    const values = points.map((p) => p.value), pad = Math.max(1, (Math.max(...values) - Math.min(...values)) * .3);
    const [px, py] = frame(x, 36, 72, 44, [-.4, buckets.length - .6], [Math.min(...values) - pad, Math.max(...values) + pad], "경기 내 투구 수", label, 0);
    points.forEach((p, i) => { if (i) pdf.setDrawColor(blue).setLineWidth(.7).line(px(points[i - 1].i), py(points[i - 1].value), px(p.i), py(p.value)); });
    for (const [i, p] of points.entries()) { pdf.setFillColor(p.low ? "#ffffff" : blue).setDrawColor(blue).setLineWidth(.5).circle(px(p.i), py(p.value), 1.3, "FD"); const near = [points[i - 1], points[i + 1]].filter(Boolean); text(num(p.value), px(p.i), py(p.value) + (near.every((q) => q.value > p.value) ? 4.4 : -2.6), { size: 7, align: "center" }); text(p.label.replace(" 이상", "+"), px(p.i), 83.8, { size: 6, align: "center", color: muted }); }
  });
  y = table(97, [34, 20, 20, 28, 26, 26, 28], ["구간", "투구", "경기", "직구 km/h", "스트라이크", "존 투구율", "표본"], report.performance.map((b) => [b.label, b.pitches, b.games, num(b.fastball_velocity), num(b.strike_pct, 1, b.strike_pct == null ? "" : "%"), num(b.zone_pct, 1, b.zone_pct == null ? "" : "%"), !b.pitches ? "투구 없음" : b.low_sample ? LOW : "충분"]), { height: 5.4 });
  text("경기마다 1구부터 다시 셉니다. 빈 원은 20구 미만입니다. 구간마다 포함된 경기가 달라 이 수치만으로 피로나 부상을 판단할 수 없습니다.", M, y + 5, { size: 7.5, color: muted });
  y += 16; title("주요 관찰 결과", y); y += 7;
  for (const note of report.comments.filter((c) => !c.held)) y += text(`• ${note.category}: ${note.text} (${note.sample}구)`, M, y, { size: 8.5, width: INNER }) + 1;
  y += 7; title("지표 정의", y); y += 7;
  for (const k of report.kpis.filter((item) => !["avg_velocity", "max_velocity", "pitch_types"].includes(item.key))) y += text(`${k.label}: ${k.formula}${k.note ? `. ${k.note}` : ""}`, M, y, { size: 7.5, width: INNER, color: muted }) + .4;
  y += 6; title("데이터 출처와 한계", y); y += 7;
  text([`${report.source}. 비교 기준은 같은 자료의 ${report.season} 시즌 전체 투구 ${league.pitches}구, 투수 ${league.pitchers}명입니다.`, "표본이 적은 항목은 경향으로 해석하지 마세요. 무브먼트는 기록된 가속도에서 중력을 제외해 계산한 값이며 장비 제공사의 값과 다를 수 있습니다.", ...report.situations.cases.filter((c) => c.pitches == null).map((c) => `${c.label}: ${c.reason}.`)].join(" "), M, y, { size: 7.5, width: INNER, color: muted });
  pdf.setProperties({ title: `${player.name} ${report.season} Scouting Report`, creator: "PITCHFLOW", author: "PITCHFLOW" });
  return pdf;
}

export async function downloadReport(report) {
  const pdf = await buildReport(report);
  const name = fileName(report);
  // Safari ignores the download attribute on some blob URLs; jsPDF falls back to opening the file.
  await pdf.save(name, { returnPromise: true });
  return name;
}
