"""Estadísticas para gráficas (cumplimiento, regresión, incremental)."""
from flask import Blueprint, request
from flask_jwt_extended import jwt_required, get_jwt_identity, get_jwt
from bson import ObjectId
from bson.errors import InvalidId

from app.services.stats_service import StatsService
from app.services.user_service import UserService
from app.utils.responses import success, error, forbidden

stats_bp = Blueprint("stats", __name__, url_prefix="/api/v1/stats")
statistics = StatsService()


@stats_bp.get("/cumplimiento")
@jwt_required()
def serie_cumplimiento():
    """
    Query: dias (default 14), adulto_id (opcional; si omites eres paciente mirando tus datos).
    """
    claims = get_jwt()
    rol = claims.get("rol")
    viewer_id = get_jwt_identity()

    dias_raw = request.args.get("dias") or request.args.get("days") or 14
    try:
        dias = max(7, min(90, int(dias_raw)))
    except ValueError:
        dias = 14

    requested = request.args.get("adulto_id")

    if not requested:
        if rol != "adulto":
            return error("Indica adulto_id", 400)
        adulto_id = viewer_id
    else:
        adulto_id = requested

    try:
        ObjectId(adulto_id)
    except InvalidId:
        return error("adulto_id inválido", 400)

    if rol != "admin":
        if rol == "adulto":
            if adulto_id != viewer_id:
                return forbidden()
        else:
            u = UserService().get_user(adulto_id)
            if not u:
                return error("Paciente no encontrado", 404)
            if rol == "medico":
                if str(u.get("medico_asignado") or "") != viewer_id:
                    return forbidden()
            elif rol == "familiar":
                fv = [str(x) for x in (u.get("familiares_vinculados") or [])]
                if viewer_id not in fv:
                    return forbidden()
            else:
                return forbidden()

    data = statistics.adherence_series_for_adulto(adulto_id, dias=dias)
    return success(data)


@stats_bp.get("/globales")
@jwt_required()
def globales():
    claims = get_jwt()
    if claims.get("rol") != "admin":
        return forbidden()

    dias_raw = request.args.get("dias") or request.args.get("days") or 30
    try:
        dias = max(7, min(365, int(dias_raw)))
    except ValueError:
        dias = 30
    return success(statistics.global_adherence_aggregate(dias=dias))
