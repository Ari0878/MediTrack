"""Respaldos y restauración (solo administrador)."""
from flask import Blueprint, request, send_file
from flask_jwt_extended import jwt_required
from werkzeug.utils import secure_filename

from app.middleware.auth import roles_required
from app.services.backup_service import BackupService
from app.utils.responses import success, error

backup_bp = Blueprint("backups", __name__, url_prefix="/api/v1/backups")
svc = BackupService()


@backup_bp.post("/generar")
@jwt_required()
@roles_required("admin")
def generar_backup():
    data = request.get_json(silent=True) or {}
    mode = data.get("modo") or data.get("mode") or "full"
    fmt = data.get("formato") or data.get("format") or "json"
    try:
        meta = svc.create_backup(mode, fmt)
        return success(meta, message="Respaldo generado")
    except ValueError as e:
        return error(str(e))


@backup_bp.get("/lista")
@jwt_required()
@roles_required("admin")
def listar():
    return success(svc.list_backups())


@backup_bp.get("/estado")
@jwt_required()
@roles_required("admin")
def estado():
    return success(svc.get_state())


@backup_bp.get("/descargar/<path:filename>")
@jwt_required()
@roles_required("admin")
def descargar(filename):
    safe = secure_filename(filename)
    path = svc.file_path_safe(safe)
    if not path or not path.exists():
        return error("Archivo no encontrado", 404)
    return send_file(
        path,
        as_attachment=True,
        download_name=safe,
    )


@backup_bp.post("/restaurar")
@jwt_required()
@roles_required("admin")
def restaurar():
    if "file" not in request.files:
        return error("Falta el archivo multipart 'file'", 400)
    fp = request.files["file"]
    replace = (
        request.form.get("reemplazar", "false").lower() == "true"
        or request.args.get("reemplazar", "false").lower() == "true"
    )
    if not fp or not fp.filename or not fp.filename.lower().endswith(".json"):
        return error("Sube un archivo .json exportado desde MediTrack", 400)

    try:
        res = svc.restore_from_json_upload(fp.stream, replace=replace)
        return success(res, message="Restauración completada")
    except ValueError as e:
        return error(str(e))
