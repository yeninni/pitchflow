"""Rule-based scouting report from normalized pitch rows.

Every number carries its numerator and denominator. Metrics whose inputs are not in
the source are returned as null with a reason; nothing is estimated.
"""

from collections import Counter, defaultdict
from math import sqrt
from statistics import mean, quantiles, stdev

FASTBALLS = {"FB", "FF", "FA"}
SWINGS = {"swinging", "foul", "inplay"}
STRIKES = {"called", "swinging", "foul", "inplay"}
HITS = {"single", "double", "triple", "homerun"}
AT_BATS = HITS | {"out", "strikeout", "error", "fielders_choice"}
PLATE_ENDS = AT_BATS | {"walk", "hbp", "sacrifice"}
HALF_PLATE_CM = 21.59
REFERENCE_ZONE_CM = (46.0, 107.0)
BUCKETS = ((1, 15), (16, 30), (31, 45), (46, 60), (61, 75), (76, 90), (91, 105), (106, None))
COUNTS = [(b, s) for b in range(4) for s in range(3)]
MIN_TYPE, MIN_SPLIT, MIN_REPORT, MIN_CELL = 20, 20, 60, 10
NAMES = {
    "FB": "패스트볼", "FF": "직구", "FA": "직구", "SL": "슬라이더", "CH": "체인지업", "CU": "커브", "KC": "너클커브",
    "FC": "커터", "SI": "싱커", "FT": "투심", "FS": "스플리터", "FO": "포크볼", "ST": "스위퍼", "SV": "슬러브",
    "KN": "너클볼", "CS": "슬로커브", "EP": "이퓨스", "SC": "스크루볼",
}
name = lambda code: NAMES.get(code, code or "미분류")  # noqa: E731


def ratio(part, whole, digits=1):
    return round(100 * part / whole, digits) if whole else None


def average(values, digits=1):
    values = [v for v in values if v is not None]
    return round(mean(values), digits) if values else None


def zone_of(row):
    return row.get("zone") or REFERENCE_ZONE_CM


def in_zone(row):
    if not row.get("plate"):
        return None
    low, high = zone_of(row)
    x, z = row["plate"]
    return abs(x) <= HALF_PLATE_CM and low <= z <= high


def tally(rows):
    outcomes = Counter(r["outcome"] for r in rows)
    swings = sum(outcomes[o] for o in SWINGS)
    located = [z for z in map(in_zone, rows) if z is not None]
    return {
        "pitches": len(rows), "swings": swings, "whiffs": outcomes["swinging"],
        "strikes": sum(outcomes[o] for o in STRIKES), "located": len(located), "in_zone": sum(located),
        "whiff_pct": ratio(outcomes["swinging"], swings),
        "strike_pct": ratio(sum(outcomes[o] for o in STRIKES), len(rows)),
        "zone_pct": ratio(sum(located), len(located)),
    }


def baseline(rows):
    """Same-source, same-season reference used only for differences."""
    fast = [r["velocity"] for r in rows if r["type"] in FASTBALLS and r["velocity"] is not None]
    counted = tally(rows)
    return {"pitches": len(rows), "pitchers": len({r["pitcher"] for r in rows}),
            "mix": {k: ratio(v, len(rows)) for k, v in Counter(r["type"] for r in rows).items()},
            "fastball_avg": round(mean(fast), 1) if fast else None,
            **{key: counted[key] for key in ("whiff_pct", "strike_pct", "zone_pct")}}


def kpi(key, label, value, unit, formula, numerator=None, denominator=None, note=None):
    return {"key": key, "label": label, "value": value, "unit": unit, "formula": formula,
            "numerator": numerator, "denominator": denominator, "note": note}


def kpis(rows):
    speeds = [r["velocity"] for r in rows if r["velocity"] is not None]
    fast = [r["velocity"] for r in rows if r["type"] in FASTBALLS and r["velocity"] is not None]
    t = tally(rows)
    openers = [r for r in rows if r["ordinal"] == 1]
    first_strikes = sum(r["outcome"] in STRIKES for r in openers)
    events = Counter(r["event"] for r in rows if r["event"])
    batters, at_bats = sum(events[e] for e in PLATE_ENDS), sum(events[e] for e in AT_BATS)
    hits = sum(events[e] for e in HITS)
    return [
        kpi("avg_velocity", "평균 구속", average(speeds), "km/h", "구속 합계 ÷ 구속 측정 투구", None, len(speeds), "구속 결측 투구 제외"),
        kpi("max_velocity", "최고 구속", round(max(speeds), 1) if speeds else None, "km/h", "측정 구속의 최댓값", None, len(speeds)),
        kpi("fastball_velocity", "직구 평균 구속", average(fast), "km/h", "직구 구속 합계 ÷ 직구 구속 측정 투구", None, len(fast),
            "포심과 패스트볼 분류만 포함. 투심, 싱커, 커터 제외"),
        kpi("strike_pct", "스트라이크 비율", t["strike_pct"], "%", "(루킹 + 헛스윙 + 파울 + 인플레이) ÷ 전체 투구", t["strikes"], t["pitches"]),
        kpi("whiff_pct", "헛스윙률", t["whiff_pct"], "%", "헛스윙 ÷ 스윙", t["whiffs"], t["swings"], "스윙은 헛스윙, 파울, 인플레이의 합"),
        kpi("swstr_pct", "투구당 헛스윙", ratio(t["whiffs"], t["pitches"]), "%", "헛스윙 ÷ 전체 투구", t["whiffs"], t["pitches"], "헛스윙률과 분모가 다름"),
        kpi("zone_pct", "존 투구율", t["zone_pct"], "%", "존 안 투구 ÷ 위치 측정 투구", t["in_zone"], t["located"],
            "타자별 존이 없으면 좌우 ±21.6cm, 높이 46~107cm 고정 참고 존 사용"),
        kpi("first_strike_pct", "초구 스트라이크", ratio(first_strikes, len(openers)), "%", "초구 스트라이크 ÷ 타석 초구", first_strikes, len(openers)),
        kpi("pitch_types", "구종 수", len({r["type"] for r in rows if r["type"]}), "종", "분류된 구종의 개수", None, len(rows)),
        kpi("batting_avg", "피안타율", round(hits / at_bats, 3) if at_bats else None, "", "안타 ÷ 타수", hits, at_bats,
            "볼넷, 몸에 맞는 공, 희생타 제외"),
        kpi("strikeout_pct", "탈삼진 비율", ratio(events["strikeout"], batters), "%", "탈삼진 ÷ 결과가 기록된 타석", events["strikeout"], batters),
    ]


def pitch_types(rows):
    output = []
    for code, count in Counter(r["type"] for r in rows).most_common():
        group = [r for r in rows if r["type"] == code]
        speeds = [r["velocity"] for r in group if r["velocity"] is not None]
        moves = [r["movement"] for r in group if r.get("movement")]
        t = tally(group)
        output.append({
            "type": code, "name": name(code), "count": count, "usage_pct": ratio(count, len(rows)),
            "avg_velocity": average(speeds), "max_velocity": round(max(speeds), 1) if speeds else None,
            "sd_velocity": round(stdev(speeds), 2) if len(speeds) > 1 else None,
            "box": [round(v, 1) for v in (min(speeds), *quantiles(speeds, n=4, method="inclusive"), max(speeds))] if len(speeds) >= 4 else None,
            "strike_pct": t["strike_pct"], "whiff_pct": t["whiff_pct"], "swings": t["swings"], "whiffs": t["whiffs"],
            "zone_pct": t["zone_pct"],
            "movement_x": average([m[0] for m in moves]), "movement_z": average([m[1] for m in moves]), "movement_count": len(moves),
            "outcomes": dict(Counter(r["outcome"] for r in group)), "low_sample": count < MIN_TYPE,
        })
    return output


def cell(value, low, high):
    """Index 0 outside-low, 1-3 thirds of the zone, 4 outside-high."""
    return 0 if value < low else 4 if value > high else min(3, 1 + int(3 * (value - low) / (high - low)))


def location_grid(rows):
    grid = defaultdict(lambda: [0, 0, 0, 0, 0])
    for r in rows:
        if not r.get("plate"):
            continue
        low, high = zone_of(r)
        g = grid[cell(r["plate"][0], -HALF_PLATE_CM, HALF_PLATE_CM), cell(r["plate"][1], low, high)]
        g[0] += 1
        g[1] += r["outcome"] in SWINGS
        g[2] += r["outcome"] == "swinging"
        g[3] += r["outcome"] == "inplay"
        g[4] += r["event"] in HITS
    return [{"col": c, "row": r, "pitches": v[0], "swings": v[1], "whiffs": v[2], "in_play": v[3], "hits": v[4]}
            for (c, r), v in sorted(grid.items())]


def locations(rows):
    points = lambda chosen: [[round(r["plate"][0], 1), round(r["plate"][1], 1), r["type"]] for r in chosen if r.get("plate")]  # noqa: E731
    two = [r for r in rows if r["strikes"] == 2]
    sides = {s: [r for r in rows if r.get("batter_side") == s] for s in "LR"}
    known = any(sides.values())
    return {
        "view": "catcher", "reference_zone_cm": [-HALF_PLATE_CM, HALF_PLATE_CM, *REFERENCE_ZONE_CM],
        "min_cell": MIN_CELL,
        "grids": {"all": location_grid(rows), **{f"type:{t}": location_grid([r for r in rows if r["type"] == t])
                                                 for t in {r["type"] for r in rows}},
                  **({f"side:{s}": location_grid(g) for s, g in sides.items()} if known else {}),
                  "two_strikes": location_grid(two)},
        "whiffs": points([r for r in rows if r["outcome"] == "swinging"]),
        "hits": points([r for r in rows if r["event"] in HITS]),
        "putaways": points([r for r in rows if r["event"] == "strikeout"]),
        "batter_side_reason": None if known else "원천에 타자의 타석 방향이 없거나 공개 파일에 포함되지 않았습니다.",
    }


SITUATIONS = (
    ("first", "초구", lambda r: r["ordinal"] == 1),
    ("ahead", "투수 유리 카운트", lambda r: r["strikes"] > r["balls"]),
    ("behind", "타자 유리 카운트", lambda r: r["balls"] > r["strikes"] and (r["balls"], r["strikes"]) != (3, 2)),
    ("full", "풀카운트", lambda r: (r["balls"], r["strikes"]) == (3, 2)),
    ("two_strikes", "2스트라이크 이후", lambda r: r["strikes"] == 2),
)


def mix(rows):
    return {t: [c, ratio(c, len(rows))] for t, c in Counter(r["type"] for r in rows).most_common()}


def situations(rows):
    counted = [r for r in rows if r["balls"] is not None and r["strikes"] is not None]
    cases = [{"key": k, "label": label, "pitches": len(g), "mix": mix(g), "low_sample": len(g) < MIN_SPLIT}
             for k, label, rule in SITUATIONS for g in [[r for r in counted if rule(r)]]]
    for side, label in (("L", "좌타자 상대"), ("R", "우타자 상대")):
        group = [r for r in rows if r.get("batter_side") == side]
        cases.append({"key": f"side_{side}", "label": label, "pitches": len(group) or None, "mix": mix(group) if group else None,
                      "low_sample": len(group) < MIN_SPLIT, "reason": None if group else "타자 타석 방향 미제공"})
    for key, label in (("runners", "주자 유무"), ("scoring", "득점권 상황")):
        cases.append({"key": key, "label": label, "pitches": None, "mix": None, "low_sample": True, "reason": "적재 데이터에 주자 상황이 없음"})
    matrix = [{"count": f"{b}-{s}", "pitches": len(g), "mix": mix(g), "low_sample": len(g) < MIN_CELL}
              for b, s in COUNTS for g in [[r for r in counted if (r["balls"], r["strikes"]) == (b, s)]]]
    innings = [{"inning": i, "pitches": len(g), "mix": mix(g), "low_sample": len(g) < MIN_SPLIT}
               for i in sorted({r["inning"] for r in rows if r["inning"]}) for g in [[r for r in rows if r["inning"] == i]]]
    return {"cases": cases, "matrix": matrix, "innings": innings}


def pitch_order(rows):
    """Number pitches from 1 inside each pitcher-game."""
    seen = Counter()
    for r in sorted(rows, key=lambda r: (r["date"], str(r["game"]), r["sequence"])):
        seen[r["pitcher"], r["game"]] += 1
        r["order"] = seen[r["pitcher"], r["game"]]
    return rows


def release_spread(rows):
    points = [r["release"] for r in rows if r["type"] in FASTBALLS and r.get("release")]
    if len(points) < MIN_CELL:
        return None
    cx, cz = (mean(p[i] for p in points) for i in (0, 1))
    return round(sqrt(mean((x - cx) ** 2 + (z - cz) ** 2 for x, z in points)), 1)


def performance(rows):
    output = []
    for low, high in BUCKETS:
        group = [r for r in rows if r["order"] >= low and (high is None or r["order"] <= high)]
        fast = [r["velocity"] for r in group if r["type"] in FASTBALLS and r["velocity"] is not None]
        t = tally(group)
        output.append({"label": f"{low}~{high}구" if high else f"{low}구 이상", "from": low, "pitches": len(group),
                       "games": len({r["game"] for r in group}), "fastball_velocity": average(fast), "fastballs": len(fast),
                       "strike_pct": t["strike_pct"], "zone_pct": t["zone_pct"], "release_spread_cm": release_spread(group),
                       "mix": mix(group), "low_sample": len(group) < MIN_SPLIT})
    return output


def signed(value, unit):
    return f"{abs(value):.1f}{unit} {'높습니다' if value > 0 else '낮습니다'}" if abs(value) >= 0.05 else "같습니다"


def comments(rows, types, league):
    """Sentences are assembled from computed values; small samples are held back."""
    notes = []
    add = lambda category, text, n, **evidence: notes.append({"category": category, "text": text, "sample": n, "evidence": evidence})  # noqa: E731
    hold = lambda category, reason, n: notes.append({"category": category, "text": reason, "sample": n, "held": True})  # noqa: E731
    total = len(rows)
    if total < MIN_REPORT:
        hold("표본", f"분석 투구가 {total}구로 기준 {MIN_REPORT}구보다 적어 비교 해석을 보류합니다.", total)
        return notes
    main = types[0]
    reference = league["mix"].get(main["type"])
    text = f"가장 많이 던진 구종은 {main['name']}이며 구사율은 {main['usage_pct']}%입니다."
    if reference is not None and league["pitchers"] > 1:
        text += f" 같은 자료의 시즌 전체 투구 평균 {reference}%보다 {signed(main['usage_pct'] - reference, '%p')}."
    add("주요 구종", text, total, value=main["usage_pct"], reference=reference)

    two = [r for r in rows if r["strikes"] == 2]
    if len(two) >= MIN_SPLIT:
        share = {t: v[1] for t, v in mix(two).items()}
        overall = {t["type"]: t["usage_pct"] for t in types}
        code = max(share, key=lambda t: share[t] - overall[t])
        gain = round(share[code] - overall[code], 1)
        if gain >= 3:
            add("결정구 패턴", f"2스트라이크 이후 {name(code)} 구사율은 {share[code]}%로 전체 상황보다 {gain}%p 높습니다.", len(two), value=share[code], reference=overall[code])
        else:
            add("결정구 패턴", "2스트라이크 이후에도 구종 비율이 전체 상황과 3%p 이상 달라지지 않았습니다.", len(two), value=share[code], reference=overall[code])
    else:
        hold("결정구 패턴", f"2스트라이크 이후 투구가 {len(two)}구로 {MIN_SPLIT}구보다 적습니다.", len(two))

    sides = {s: [r for r in rows if r.get("batter_side") == s] for s in "LR"}
    if min(map(len, sides.values())) >= MIN_SPLIT:
        shares = {s: {t: v[1] for t, v in mix(g).items()} for s, g in sides.items()}
        code = max({r["type"] for r in rows}, key=lambda t: abs(shares["L"].get(t, 0) - shares["R"].get(t, 0)))
        left, right = shares["L"].get(code, 0.0), shares["R"].get(code, 0.0)
        add("상대 타자 유형", f"{name(code)} 구사율은 좌타자 상대 {left}%, 우타자 상대 {right}%입니다.", len(rows), left=left, right=right)
    else:
        hold("상대 타자 유형", "타자의 타석 방향이 없거나 표본이 부족해 좌우 비교를 하지 않습니다.", 0)

    early = [r["velocity"] for r in rows if r["type"] in FASTBALLS and r["order"] <= 30 and r["velocity"] is not None]
    late_from = 76 if sum(r["order"] >= 76 for r in rows) >= MIN_SPLIT else 31
    late = [r["velocity"] for r in rows if r["type"] in FASTBALLS and r["order"] >= late_from and r["velocity"] is not None]
    if min(len(early), len(late)) >= MIN_CELL:
        change = round(mean(late) - mean(early), 1)
        add("구속 변화", f"경기당 {late_from}구 이후 직구 평균 구속은 초반 30구와 비교해 {change:+.1f}km/h입니다. 이 차이만으로 피로나 부상을 판단할 수 없습니다.",
            len(early) + len(late), early=round(mean(early), 1), late=round(mean(late), 1))
    else:
        hold("구속 변화", f"초반 30구 또는 {late_from}구 이후 직구가 {MIN_CELL}구보다 적습니다.", min(len(early), len(late)))

    t = tally(rows)
    if t["located"] >= MIN_REPORT:
        text = f"존 투구율은 {t['zone_pct']}%입니다."
        if league["zone_pct"] is not None and league["pitchers"] > 1:
            text += f" 시즌 전체 투구 평균 {league['zone_pct']}%보다 {signed(t['zone_pct'] - league['zone_pct'], '%p')}."
        add("제구 분포", text, t["located"], value=t["zone_pct"], reference=league["zone_pct"])
    if t["swings"] >= MIN_SPLIT and league["whiff_pct"] is not None and league["pitchers"] > 1:
        add("시즌 평균 대비", f"헛스윙률은 {t['whiff_pct']}%로 시즌 전체 투구 평균 {league['whiff_pct']}%보다 {signed(t['whiff_pct'] - league['whiff_pct'], '%p')}.",
            t["swings"], value=t["whiff_pct"], reference=league["whiff_pct"])
    rare = [f"{x['name']} {x['count']}구" for x in types if x["low_sample"]]
    if rare:
        hold("추가 확인", f"{', '.join(rare)}는 {MIN_TYPE}구보다 적어 구종별 수치를 참고용으로만 보세요.", sum(x["count"] for x in types if x["low_sample"]))
    return notes


def build_report(rows, season_rows, *, player, season, source):
    """rows: one pitcher in one season. season_rows: every pitcher from that source and season."""
    if not rows:
        return None
    pitch_order(rows)
    types, league = pitch_types(rows), baseline(season_rows)
    complete = sum(r["velocity"] is not None and bool(r.get("plate")) and bool(r["type"]) for r in rows)
    dates = sorted(r["date"] for r in rows)
    by_date = defaultdict(list)
    for r in rows:
        if r["type"] in FASTBALLS and r["velocity"] is not None:
            by_date[r["date"], r["game"]].append(r["velocity"])
    return {
        "version": 1, "source": source, "season": season,
        "player": player | {"team": sorted({r["team"] for r in rows if r["team"]}), "games": len({r["game"] for r in rows}),
                            "pitches": len(rows), "period": [dates[0], dates[-1]], "analyzable_pct": ratio(complete, len(rows))},
        "kpis": kpis(rows), "types": types, "locations": locations(rows), "situations": situations(rows),
        "performance": performance(rows),
        "velocity": {t["type"]: [r["velocity"] and round(r["velocity"], 1) for r in rows if r["type"] == t["type"] and r["velocity"] is not None] for t in types},
        "movement": [[round(r["movement"][0], 1), round(r["movement"][1], 1), r["type"]] for r in rows if r.get("movement")],
        "trend": [{"date": d, "game": g, "fastball_velocity": round(mean(v), 1), "count": len(v)} for (d, g), v in sorted(by_date.items(), key=lambda i: (i[0][0], str(i[0][1])))],
        "league": league, "comments": comments(rows, types, league),
        "thresholds": {"report": MIN_REPORT, "type": MIN_TYPE, "split": MIN_SPLIT, "cell": MIN_CELL},
    }


__all__ = ["build_report", "baseline"]
