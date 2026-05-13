"""
app/controllers/notification_controller.py
Gestión de notificaciones del usuario autenticado.

CAMBIOS:
- El endpoint de prueba de recordatorio ahora trabaja con los medicamentos
  EXISTENTES del adulto. En lugar de escribir nombre/dosis manualmente,
  el frontend puede:
    1. Obtener la lista de medicamentos con GET /api/v1/medications/?adulto_id=...
    2. Pasar el medicamento_id en el body de la prueba.
  Si se pasa medicamento_id, se usan automáticamente nombre, dosis y horarios
  del medicamento real. Si no se pasa, sigue funcionando como antes con
  nombre/dosis opcionales (compatibilidad hacia atrás).

- Nuevo endpoint GET /prueba-recordatorio/medicamentos
  Devuelve los medicamentos activos del adulto para que el frontend
  pueda presentar un selector en lugar de un campo de texto.
"""
import re
from datetime import datetime, timezone

from flask import Blueprint, request
from flask_jwt_extended import jwt_required, get_jwt_identity, get_jwt

from app.services.notification_service import NotificationService
from app.repository.user_repository import UserRepository
from app.repository.medication_repository import MedicationRepository
from app.models.medication import MedicationModel
from app.utils.responses import success, error, paginated, forbidden

notif_bp = Blueprint("notifications", __name__, url_prefix="/api/v1/notifications")
notif_service = NotificationService()


def _normalize_hhmm(value) -> str:
    if not value:
        return datetime.now(timezone.utc).strftime("%H:%M")
    raw = str(value).strip()
    if re.match(r"^\d{1,2}:\d{2}$", raw):
        h, _, m = raw.partition(":")
        try:
            hi, mi = int(h), int(m)
            if 0 <= hi <= 23 and 0 <= mi <= 59:
                return f"{hi:02d}:{mi:02d}"
        except ValueError:
            pass
    return datetime.now(timezone.utc).strftime("%H:%M")


def _authorize_adulto_prueba(
    adulto_id_req, viewer_id: str, rol: str
) -> tuple:
    repo = UserRepository()
    if rol == "adulto":
        u = repo.find_by_id(viewer_id)
        if not u or u.get("rol") != "adulto":
            return None, ("Solo disponible como paciente", 403)
        return viewer_id, None

    if not adulto_id_req:
        return None, ("Indica paciente (adulto_id)", 400)

    pac = repo.find_by_id(adulto_id_req)
    if not pac or pac.get("rol") != "adulto":
        return None, ("Paciente no válido", 400)

    if rol == "admin":
        return adulto_id_req, None

    if rol == "medico":
        if str(pac.get("medico_asignado") or "") != str(viewer_id):
            return None, ("No eres médico asignado de este paciente", 403)
        return adulto_id_req, None

    if rol == "familiar":
        fv = [str(x) for x in (pac.get("familiares_vinculados") or [])]
        if viewer_id not in fv:
            return None, ("No estás vinculado como familiar de este paciente", 403)
        return adulto_id_req, None

    return None, ("Rol sin permiso para esta prueba", 403)


# ------------------------------------------------------------------
# NUEVO: Obtener medicamentos disponibles para el selector de prueba
# ------------------------------------------------------------------

@notif_bp.get("/prueba-recordatorio/medicamentos")
@jwt_required()
def medicamentos_para_prueba():
    """
    GET /api/v1/notifications/prueba-recordatorio/medicamentos?adulto_id=<id>

    Devuelve la lista de medicamentos activos del adulto para que el frontend
    muestre un selector en lugar de un campo de texto libre.

    El adulto puede omitir adulto_id (usa su propio ID).
    Familiares, médico y admin deben pasar adulto_id.
    """
    claims = get_jwt()
    rol = claims.get("rol", "")
    viewer_id = get_jwt_identity()
    adulto_id_req = request.args.get("adulto_id")

    adulto_id, rej = _authorize_adulto_prueba(adulto_id_req, viewer_id, rol)
    if rej:
        msg, code = rej
        return error(msg, code)

    med_repo = MedicationRepository()
    meds_raw = med_repo.find_by_adulto(adulto_id, solo_activos=True)

    meds = []
    for m in meds_raw:
        meds.append({
            "id": str(m["_id"]),
            "nombre": m.get("nombre", ""),
            "dosis": m.get("dosis", ""),
            "forma": m.get("forma", ""),
            "horarios": m.get("horarios", []),
            "frecuencia": m.get("frecuencia", ""),
        })

    return success(
        {"medicamentos": meds, "total": len(meds), "adulto_id": adulto_id}
    )


# ------------------------------------------------------------------
# Enviar recordatorio de prueba
# ------------------------------------------------------------------

@notif_bp.post("/prueba-recordatorio")
@jwt_required()
def enviar_recordatorio_prueba():
    """
    POST /api/v1/notifications/prueba-recordatorio

    Dispara las mismas notificaciones que el scheduler.

    MODO 1 — Por medicamento_id (RECOMENDADO, no hay que escribir nada):
    {
        "medicamento_id": "68...",   // ID del medicamento existente del adulto
        "horario": "09:00",          // opcional; si se omite usa el primer horario del med
        "adulto_id": "..."           // requerido para familiar/médico/admin
    }

    MODO 2 — Libre (compatibilidad con la versión anterior):
    {
        "nombre_medicamento": "Paracetamol de prueba",
        "dosis": "500mg",
        "horario": "09:09",
        "adulto_id": "..."
    }

    En ambos modos también se intentará enviar WhatsApp automáticamente si
    WA_PHONE_NUMBER_ID y WA_ACCESS_TOKEN están configurados, igual que el
    scheduler real.
    """
    data = request.get_json(silent=True) or {}
    claims = get_jwt()
    rol = claims.get("rol", "")
    viewer_id = get_jwt_identity()

    adulto_id, rej = _authorize_adulto_prueba(
        data.get("adulto_id"), viewer_id, rol
    )
    if rej:
        msg, code = rej
        return error(msg, code)

    # ── Resolver nombre, dosis y horario ─────────────────────────────
    medicamento_id = (data.get("medicamento_id") or "").strip()
    nombre = None
    dosis = ""
    horario = None
    medicamento_encontrado = None

    if medicamento_id:
        # MODO 1: buscar medicamento real
        med_repo = MedicationRepository()
        med = med_repo.find_by_id(medicamento_id)
        if not med:
            return error("Medicamento no encontrado", 404)
        if str(med.get("adulto_id", "")) != adulto_id:
            return error("Este medicamento no pertenece al paciente indicado", 403)
        if not med.get("activo", True):
            return error("El medicamento no está activo", 400)

        nombre = med["nombre"]
        dosis = med.get("dosis", "")
        horarios_med = med.get("horarios", [])

        # Usar el horario solicitado o el primero del medicamento o la hora actual
        horario_req = data.get("horario")
        if horario_req:
            horario = _normalize_hhmm(horario_req)
        elif horarios_med:
            horario = horarios_med[0]
        else:
            horario = datetime.now(timezone.utc).strftime("%H:%M")

        medicamento_encontrado = {
            "id": medicamento_id,
            "nombre": nombre,
            "dosis": dosis,
            "horario_usado": horario,
        }
    else:
        # MODO 2: nombre libre (compatibilidad hacia atrás)
        nombre = (data.get("nombre_medicamento") or "Medicamento de prueba").strip() or "Medicamento de prueba"
        dosis = (data.get("dosis") or "").strip()
        horario = _normalize_hhmm(data.get("horario"))

    # ── Enviar notificación (misma lógica que el scheduler) ──────────
    notif_service.notificar_recordatorio(adulto_id, nombre, horario, dosis=dosis)

    resp_data = {
        "adulto_id": adulto_id,
        "nombre_medicamento": nombre,
        "dosis": dosis,
        "horario": horario,
    }
    if medicamento_encontrado:
        resp_data["medicamento"] = medicamento_encontrado

    return success(resp_data, message="Recordatorio de prueba enviado")


# ------------------------------------------------------------------
# Lectura de notificaciones
# ------------------------------------------------------------------

@notif_bp.get("/")
@jwt_required()
def mis_notificaciones():
    """GET /api/v1/notifications/?no_leidas=false&page=1"""
    user_id = get_jwt_identity()
    solo_no_leidas = request.args.get("no_leidas", "false").lower() == "true"
    page = int(request.args.get("page", 1))
    page_size = int(request.args.get("page_size", 20))
    result = notif_service.mis_notificaciones(user_id, solo_no_leidas, page, page_size)
    return paginated(result["items"], result)


@notif_bp.get("/conteo")
@jwt_required()
def conteo_no_leidas():
    """GET /api/v1/notifications/conteo"""
    user_id = get_jwt_identity()
    count = notif_service.no_leidas_count(user_id)
    return success({"no_leidas": count})


@notif_bp.put("/<notif_id>/leida")
@jwt_required()
def marcar_leida(notif_id):
    ok = notif_service.marcar_leida(notif_id)
    if not ok:
        return error("No se pudo marcar como leída", 404)
    return success(message="Notificación marcada como leída")


@notif_bp.put("/todas-leidas")
@jwt_required()
def marcar_todas_leidas():
    user_id = get_jwt_identity()
    count = notif_service.marcar_todas_leidas(user_id)
    return success({"marcadas": count}, "Notificaciones marcadas como leídas")


@notif_bp.delete("/<notif_id>")
@jwt_required()
def eliminar_notificacion(notif_id):
    user_id = get_jwt_identity()
    if not notif_service.eliminar_si_propietario(notif_id, user_id):
        return error("Notificación no encontrada", 404)
    return success(message="Notificación eliminada")