"""
Respaldos full / incremental / diferencial exportables a JSON, SQL, Excel y PDF.
Restauración desde JSON (fusión por _id). Sin Twilio.
"""
from __future__ import annotations

import io
import json
import logging
import re
import uuid
from datetime import datetime, timezone
from pathlib import Path

from bson import ObjectId
from flask import current_app

from app.repository.base_repository import get_db

logger = logging.getLogger(__name__)

SKIP_COLLECTIONS = {"backup_state"}

EPOCH = datetime(1970, 1, 1, tzinfo=timezone.utc)


def _mongo_now() -> datetime:
    return datetime.now(timezone.utc)


def serialize_doc(doc: dict) -> dict:
    def conv(v):
        if isinstance(v, ObjectId):
            return {"$oid": str(v)}
        if isinstance(v, datetime):
            return {"$date": v.replace(tzinfo=v.tzinfo or timezone.utc).isoformat()}
        if isinstance(v, dict):
            return {k: conv(x) for k, x in v.items()}
        if isinstance(v, list):
            return [conv(x) for x in v]
        return v

    return conv(doc)


def deserialize_doc(raw: dict) -> dict:
    def conv(v):
        if isinstance(v, dict):
            if set(v.keys()) == {"$oid"}:
                try:
                    return ObjectId(v["$oid"])
                except Exception:
                    return v
            if set(v.keys()) == {"$date"}:
                ts = datetime.fromisoformat(str(v["$date"]).replace("Z", "+00:00"))
                if ts.tzinfo is None:
                    ts = ts.replace(tzinfo=timezone.utc)
                return ts
            return {k: conv(x) for k, x in v.items()}
        if isinstance(v, list):
            return [conv(x) for x in v]
        return v

    return conv(raw)


def _doc_watermark(doc: dict) -> datetime:
    ts = doc.get("actualizado_en") or doc.get("creado_en") or doc.get("creado_at")
    if isinstance(ts, datetime):
        return ts.replace(tzinfo=ts.tzinfo or timezone.utc)
    hp = doc.get("hora_programada")
    if isinstance(hp, datetime):
        return hp.replace(tzinfo=hp.tzinfo or timezone.utc)
    return EPOCH


def backup_dir() -> Path:
    p = Path(current_app.config.get("BACKUP_DIR") or "backups").resolve()
    p.mkdir(parents=True, exist_ok=True)
    return p


class BackupService:
    def _state_coll(self):
        return get_db()["backup_state"]

    def get_state(self) -> dict:
        doc = self._state_coll().find_one({"_id": "global"}) or {}
        return {
            "last_full_at": doc.get("last_full_at"),
            "last_incremental_at": doc.get("last_incremental_at"),
            "last_differential_at": doc.get("last_differential_at"),
            "last_any_at": doc.get("last_any_at"),
        }

    def _coll_names(self):
        db = get_db()
        names = [
            n for n in db.list_collection_names()
            if n not in SKIP_COLLECTIONS and not n.startswith("system.")
        ]
        return sorted(names)

    def _gather_docs(self, mode: str, since: datetime | None) -> dict[str, list]:
        db = get_db()
        out: dict[str, list] = {}
        if mode == "full":
            for name in self._coll_names():
                out[name] = list(db[name].find({}))
            return out

        watermark_floor = since or EPOCH
        if watermark_floor.tzinfo is None:
            watermark_floor = watermark_floor.replace(tzinfo=timezone.utc)

        for name in self._coll_names():
            selected = []
            for doc in db[name].find({}):
                wm = _doc_watermark(doc)
                if wm >= watermark_floor:
                    selected.append(doc)
            out[name] = selected

        logger.info(
            "Backup %s desde %s: %s",
            mode,
            watermark_floor.isoformat(),
            {k: len(v) for k, v in out.items() if v},
        )
        return out

    def create_backup(
        self,
        mode: str,
        format_: str,
    ) -> dict:
        """Genera archivo y metadatos. ``format_`` ∈ json | sql | xlsx | pdf."""
        mode = (mode or "full").lower()
        fmt = (format_ or "json").lower()
        if mode not in ("full", "incremental", "differential"):
            raise ValueError("Modo inválido")
        if fmt not in ("json", "sql", "xlsx", "pdf"):
            raise ValueError("Formato inválido")

        st = self.get_state()
        last_full = st.get("last_full_at") or EPOCH
        last_incr = st.get("last_incremental_at") or last_full
        if not isinstance(last_full, datetime):
            last_full = EPOCH
        if not isinstance(last_incr, datetime):
            last_incr = last_full

        if mode == "differential":
            since = last_full
        elif mode == "incremental":
            since = last_incr
        else:
            since = None

        data = self._gather_docs(mode, since)

        ts = datetime.now(timezone.utc).strftime("%Y%m%d_%H%M%S")
        backup_id = f"{ts}_{uuid.uuid4().hex[:8]}"
        fname = f"meditrack_{backup_id}_{mode}.{fmt}"
        dest = backup_dir() / fname

        serial = {
            meta: [serialize_doc(d) for d in docs]
            for meta, docs in data.items()
        }
        counts = {k: len(v) for k, v in serial.items()}
        envelope = {
            "schema_version": 1,
            "app": "MediTrack",
            "backup_id": backup_id,
            "mode": mode,
            "format": fmt,
            "created_at": _mongo_now().isoformat(),
            "counts": counts,
            "collections": serial,
        }

        if fmt == "json":
            dest.write_text(
                json.dumps(envelope, ensure_ascii=False, indent=2),
                encoding="utf-8",
            )
        elif fmt == "sql":
            dest.write_text(self._render_sql(envelope), encoding="utf-8")
        elif fmt == "xlsx":
            self._render_xlsx(envelope, dest)
        else:
            self._render_pdf(envelope, dest)

        patch = {}
        patch["last_any_at"] = _mongo_now()
        if mode == "full":
            patch["last_full_at"] = patch["last_any_at"]
            patch["last_incremental_at"] = patch["last_any_at"]
        elif mode == "incremental":
            patch["last_incremental_at"] = patch["last_any_at"]
        else:
            patch["last_differential_at"] = patch["last_any_at"]

        self._state_coll().update_one(
            {"_id": "global"},
            {"$set": patch},
            upsert=True,
        )

        return {
            "backup_id": backup_id,
            "path": str(dest),
            "mode": mode,
            "format": fmt,
            "counts": counts,
            "download_name": fname,
        }

    def list_backups(self) -> list:
        rows = []
        for p in sorted(backup_dir().glob("meditrack_*"), reverse=True):
            if not p.is_file():
                continue
            rows.append(
                {
                    "filename": p.name,
                    "size_bytes": p.stat().st_size,
                    "modified": datetime.fromtimestamp(
                        p.stat().st_mtime, tz=timezone.utc
                    ).isoformat(),
                }
            )
        return rows[:200]

    def file_path_safe(self, name: str) -> Path | None:
        base = backup_dir().resolve()
        cand = (base / Path(name).name).resolve()
        try:
            cand.relative_to(base)
        except ValueError:
            return None
        if not cand.is_file():
            return None
        return cand

    # ------------------------------------------------------------------
    # Formatos auxiliares
    # ------------------------------------------------------------------
    def _render_sql(self, envelope: dict) -> str:
        lines = [
            "-- MediTrack snapshot",
            f"-- Backup {envelope['backup_id']} modo {envelope['mode']} @ {envelope['created_at']}",
            "BEGIN TRANSACTION;",
            "",
        ]
        for coll, rows in envelope["collections"].items():
            tbl = re.sub(r"\W+", "_", coll).lower() or "doc"
            for row in rows:
                payload = json.dumps(row, ensure_ascii=False).replace("'", "''")
                oid = ""
                try:
                    o = row.get("_id") if isinstance(row, dict) else None
                    if isinstance(o, dict) and "$oid" in o:
                        oid = o["$oid"]
                except Exception:
                    oid = ""
                lines.append(
                    f"INSERT INTO `{tbl}` (`_id_export`, `collection`, `payload_json`) "
                    f"VALUES ('{oid}', '{coll}', '{payload}');"
                )
        lines.append("COMMIT;")
        return "\n".join(lines)

    def _render_xlsx(self, envelope: dict, dest: Path):
        import re as _re

        from openpyxl import Workbook
        from openpyxl.styles import Font

        wb = Workbook()
        first_done = False
        used_titles = set()

        def sheet_title(coll_name: str) -> str:
            t = _re.sub(r"[^\w]+", "_", coll_name).strip("_") or "coleccion"
            t = t[:31]
            if t not in used_titles:
                used_titles.add(t)
                return t
            base = t[:26]
            n = 1
            while f"{base}_{n}" in used_titles:
                n += 1
            out = f"{base}_{n}"[:31]
            used_titles.add(out)
            return out

        for coll, rows in envelope["collections"].items():
            title = sheet_title(coll)
            if not first_done:
                ws = wb.active
                ws.title = title
                first_done = True
            else:
                ws = wb.create_sheet(title=title)
            ws.append(["_id", "json_documento"])
            for c in ws[1]:
                c.font = Font(bold=True)
            for row in rows:
                oid = ""
                if isinstance(row, dict) and row.get("_id"):
                    oid_val = row["_id"]
                    if isinstance(oid_val, dict):
                        oid = oid_val.get("$oid", "")
                    else:
                        oid = str(oid_val)
                ws.append([oid, json.dumps(row, ensure_ascii=False)])
        wb.save(dest)

    def _render_pdf(self, envelope: dict, dest: Path):
        from fpdf import FPDF

        class PDF(FPDF):
            def header(self):
                self.set_font("Helvetica", "B", 12)
                self.cell(0, 8, "MediTrack - Resumen de respaldo")
                self.ln(10)

        pdf = PDF()
        pdf.add_page()
        pdf.set_font("Helvetica", "", 11)
        pdf.multi_cell(
            0,
            6,
            (
                f"ID: {envelope['backup_id']}\n"
                f"Modo: {envelope['mode']}\n"
                f"Creado: {envelope['created_at']}\n\n"
                f"Cuentas por colección:\n"
                + "\n".join(
                    f"  - {k}: {v}" for k, v in envelope["counts"].items()
                )
            ),
        )
        pdf.output(str(dest))

    # ------------------------------------------------------------------
    # Restaurar
    # ------------------------------------------------------------------
    def restore_from_json_upload(self, fp: io.BufferedReader, *, replace: bool) -> dict:
        raw = fp.read()
        parsed = json.loads(raw.decode("utf-8"))

        cols = parsed.get("collections") or parsed
        if isinstance(cols, dict) and "collections" in parsed:
            cols = parsed["collections"]

        if not isinstance(cols, dict):
            raise ValueError("JSON sin estructura de colecciones")

        restored = {}

        db = get_db()
        for name, rows in cols.items():
            if name in SKIP_COLLECTIONS:
                continue
            if replace:
                db[name].delete_many({})
            col = db[name]
            inserted = 0
            updated = 0
            if not isinstance(rows, list):
                continue
            for row_ser in rows:
                doc = deserialize_doc(row_ser)
                oid = doc.get("_id")
                if oid and isinstance(oid, ObjectId):
                    existing = col.find_one({"_id": oid})
                    if existing:
                        col.replace_one({"_id": oid}, doc)
                        updated += 1
                    else:
                        col.insert_one(doc)
                        inserted += 1
                else:
                    col.insert_one(doc)
                    inserted += 1
            restored[name] = {"inserted": inserted, "updated": updated}
        return restored
