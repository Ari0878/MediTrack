"""
Estadísticas de cumplimiento diario, regresión lineal simple e incrementales (delta día a día).
"""
from __future__ import annotations

from datetime import datetime, timedelta, timezone
from bson import ObjectId

from app.repository.base_repository import get_db


def _linreg(xs: list[float], ys: list[float]) -> tuple[float, float]:
    """Pendiente e intercepto (mínimos cuadrados)."""
    n = len(xs)
    if n < 2 or n != len(ys):
        return 0.0, sum(ys) / len(ys) if ys else 0.0
    sx = sum(xs)
    sy = sum(ys)
    sxx = sum(x * x for x in xs)
    sxy = sum(x * y for x, y in zip(xs, ys))
    denom = n * sxx - sx * sx
    if abs(denom) < 1e-12:
        return 0.0, sy / n if n else 0.0
    m = (n * sxy - sx * sy) / denom
    b = (sy - m * sx) / n
    return m, b


class StatsService:
    def adherence_series_for_adulto(self, adulto_id: str, dias: int = 14) -> dict:
        now = datetime.now(timezone.utc)
        dias = max(7, min(90, dias))
        start = now - timedelta(days=dias - 1)
        db = get_db()

        logs = db["medication_logs"].find({
            "adulto_id": ObjectId(adulto_id),
            "hora_programada": {"$gte": start},
            "estado": {"$nin": ["pendiente"]},
        })

        buckets: dict[str, dict[str, float]] = {}
        cur = start.replace(hour=0, minute=0, second=0, microsecond=0)
        for _ in range(dias):
            key = cur.date().isoformat()
            buckets[key] = {"tomado": 0, "omitido": 0, "retrasado": 0, "total": 0}
            cur += timedelta(days=1)

        for lg in logs:
            hp = lg.get("hora_programada")
            if not isinstance(hp, datetime):
                continue
            if hp.tzinfo is None:
                hp = hp.replace(tzinfo=timezone.utc)
            key = hp.date().isoformat()
            if key not in buckets:
                continue
            est = lg.get("estado", "")
            if est not in ("tomado", "omitido", "retrasado"):
                continue
            buckets[key][est] += 1
            buckets[key]["total"] += 1

        series = []
        for i, (day, agg) in enumerate(sorted(buckets.items())):
            tot = agg["total"]
            rate = round((agg["tomado"] / tot) * 100, 2) if tot else None
            series.append({
                "day": day,
                "x_index": float(i),
                "tomado": agg["tomado"],
                "omitido": agg["omitido"],
                "retrasado": agg["retrasado"],
                "total": tot,
                "cumplimiento_pct": rate,
            })

        ys = [(s["cumplimiento_pct"] if s["cumplimiento_pct"] is not None else 0.0) for s in series]
        xs = [s["x_index"] for s in series]
        m, b = _linreg(xs, ys)

        incremental = []
        prev = None
        for s in series:
            cur_rate = s["cumplimiento_pct"]
            delta = None
            if prev is not None and cur_rate is not None and prev["cumplimiento_pct"] is not None:
                delta = round(cur_rate - prev["cumplimiento_pct"], 2)
            incremental.append({**s, "delta_pct_dia_previo": delta})
            prev = s

        line_pts = [{"x": s["x_index"], "y": round(max(0.0, min(100.0, m * s["x_index"] + b)), 3)} for s in series]

        return {
            "periodo_dias": dias,
            "regresion": {
                "pendiente_pct_por_dia": round(m, 4),
                "intercepto": round(b, 4),
                "linea_ajuste": line_pts,
            },
            "serie_incremental_diaria": incremental,
        }

    def global_adherence_aggregate(self, dias: int = 30) -> dict:
        now = datetime.now(timezone.utc)
        desde = now - timedelta(days=dias)

        pipe = [
            {"$match": {
                "hora_programada": {"$gte": desde},
                "estado": {"$nin": ["pendiente"]},
            }},
            {"$group": {
                "_id": "$estado",
                "n": {"$sum": 1},
            }},
        ]

        agg = list(get_db()["medication_logs"].aggregate(pipe))
        counts = {a["_id"]: a["n"] for a in agg}
        total = sum(counts.values())
        tom = counts.get("tomado", 0)
        return {
            "dias": dias,
            "total_eventos": total,
            "tomados": tom,
            "omitidos": counts.get("omitido", 0),
            "retrasados": counts.get("retrasado", 0),
            "porcentaje_cumplimiento": round((tom / total * 100) if total else 0, 2),
        }
