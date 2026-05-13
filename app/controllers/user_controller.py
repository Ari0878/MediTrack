"""
app/controllers/user_controller.py
CRUD de usuarios, vínculos entre roles.

CAMBIOS:
- Nuevo endpoint POST /<adulto_id>/contactos-familiares
  Para que el adulto agregue un teléfono de familiar con nombre, SIN que ese
  familiar necesite una cuenta en el sistema. Se guarda en adulto.contactos_familiares.
- Nuevo endpoint GET /<adulto_id>/contactos-familiares
  Lista los contactos directos del adulto.
- Nuevo endpoint DELETE /<adulto_id>/contactos-familiares/<index>
  Elimina un contacto directo por su índice en la lista.
"""
from flask import Blueprint, request
from flask_jwt_extended import jwt_required, get_jwt_identity, get_jwt

from app.services.user_service import UserService
from app.middleware.auth import roles_required
from app.utils.responses import success, error, not_found, paginated, forbidden
from app.repository.user_repository import UserRepository

user_bp = Blueprint("users", __name__, url_prefix="/api/v1/usuarios")
user_service = UserService()


@user_bp.get("/")
@jwt_required()
@roles_required("admin")
def listar_usuarios():
    """GET /api/v1/usuarios/?rol=adulto&page=1&page_size=20"""
    rol = request.args.get("rol")
    page = int(request.args.get("page", 1))
    page_size = int(request.args.get("page_size", 20))
    result = user_service.list_users(rol=rol, page=page, page_size=page_size)
    return paginated(result["items"], result)


@user_bp.get("/me")
@jwt_required()
def mi_perfil():
    """GET /api/v1/usuarios/me"""
    user_id = get_jwt_identity()
    user = user_service.get_user(user_id)
    if not user:
        return not_found("Usuario")
    return success(user)


@user_bp.put("/me")
@jwt_required()
def actualizar_mi_perfil():
    """PUT /api/v1/usuarios/me"""
    user_id = get_jwt_identity()
    data = request.get_json(silent=True) or {}
    user, err = user_service.update_profile(user_id, data)
    if err:
        return error(err)
    return success(user, "Perfil actualizado")

@user_bp.put("/<user_id>")
@jwt_required()
@roles_required("admin")
def actualizar_usuario(user_id):
    """PUT /api/v1/usuarios/<id> — Solo admin puede actualizar cualquier usuario"""
    data = request.get_json(silent=True) or {}
    
    if not data:
        return error("No se proporcionaron datos para actualizar", 400)
    
    user, err = user_service.update_user(user_id, data)
    if err:
        return error(err, 400)
    
    if not user:
        return not_found("Usuario")
    
    return success(user, "Usuario actualizado correctamente")

@user_bp.get("/<user_id>")
@jwt_required()
def get_usuario(user_id):
    """GET /api/v1/usuarios/<id> — Admin o el propio usuario"""
    claims = get_jwt()
    current_id = get_jwt_identity()
    if claims.get("rol") != "admin" and current_id != user_id:
        return forbidden()
    user = user_service.get_user(user_id)
    if not user:
        return not_found("Usuario")
    return success(user)


@user_bp.delete("/<user_id>")
@jwt_required()
@roles_required("admin")
def desactivar_usuario(user_id):
    """DELETE /api/v1/usuarios/<id> — Solo admin"""
    ok = user_service.deactivate_user(user_id)
    if not ok:
        return not_found("Usuario")
    return success(message="Usuario desactivado")


@user_bp.post("/<user_id>/activar")
@jwt_required()
@roles_required("admin")
def activar_usuario(user_id):
    ok = user_service.activate_user(user_id)
    return success(message="Usuario activado") if ok else not_found("Usuario")


# ------------------------------------------------------------------
# Vínculos
# ------------------------------------------------------------------
@user_bp.post("/<adulto_id>/vincular-familiar/<familiar_id>")
@jwt_required()
@roles_required("admin", "adulto", "familiar")
def vincular_familiar(adulto_id, familiar_id):
    ok, err = user_service.vincular_familiar(adulto_id, familiar_id)
    if err:
        return error(err)
    return success(message="Familiar vinculado correctamente")


@user_bp.delete("/<adulto_id>/vincular-familiar/<familiar_id>")
@jwt_required()
@roles_required("admin", "adulto", "familiar")
def desvincular_familiar(adulto_id, familiar_id):
    user_service.desvincular_familiar(adulto_id, familiar_id)
    return success(message="Familiar desvinculado")


@user_bp.post("/<adulto_id>/asignar-medico/<medico_id>")
@jwt_required()
@roles_required("admin", "medico")
def asignar_medico(adulto_id, medico_id):
    ok, err = user_service.asignar_medico(adulto_id, medico_id)
    if err:
        return error(err)
    return success(message="Médico asignado correctamente")


@user_bp.get("/<adulto_id>/familiares")
@jwt_required()
def get_familiares(adulto_id):
    claims = get_jwt()
    rol = claims.get("rol")
    current_id = get_jwt_identity()
    if rol not in ("admin", "medico") and current_id != adulto_id:
        return forbidden()
    familiares = user_service.get_familiares(adulto_id)
    return success(familiares)


@user_bp.get("/me/pacientes")
@jwt_required()
@roles_required("familiar", "medico", "admin")
def mis_pacientes():
    """GET /api/v1/usuarios/me/pacientes"""
    user_id = get_jwt_identity()
    pacientes = user_service.get_mis_pacientes(user_id)
    return success(pacientes)


# ------------------------------------------------------------------
# NUEVO: Contactos familiares directos (sin cuenta en el sistema)
# ------------------------------------------------------------------

@user_bp.post("/<adulto_id>/contactos-familiares")
@jwt_required()
def agregar_contacto_familiar(adulto_id):
    """
    POST /api/v1/usuarios/<adulto_id>/contactos-familiares

    Permite al adulto (o admin) agregar un teléfono de familiar con nombre,
    sin que ese familiar necesite tener cuenta en el sistema.
    El scheduler usará estos contactos para enviar WhatsApp automático.

    Body JSON:
    {
        "nombre": "Mamá",          // requerido
        "telefono": "5512345678"   // requerido, 10 dígitos México o con lada
    }

    El teléfono se normaliza automáticamente al formato E.164 de México.
    """
    claims = get_jwt()
    rol = claims.get("rol", "")
    current_id = get_jwt_identity()

    # Solo el propio adulto o admin puede agregar contactos
    if rol not in ("admin",) and current_id != adulto_id:
        return forbidden()

    # Verificar que adulto existe
    repo = UserRepository()
    adulto = repo.find_by_id(adulto_id)
    if not adulto or adulto.get("rol") != "adulto":
        return not_found("Adulto")

    data = request.get_json(silent=True) or {}
    nombre = (data.get("nombre") or "").strip()
    telefono_raw = (data.get("telefono") or "").strip()

    if not nombre:
        return error("El nombre del familiar es requerido", 400)
    if not telefono_raw:
        return error("El teléfono del familiar es requerido", 400)

    # Normalizar teléfono
    from app.services.whatsapp_meta_service import normalizar_digitos_mexico
    digits = normalizar_digitos_mexico(telefono_raw)
    if not digits:
        return error(
            "Teléfono inválido. Ingresa 10 dígitos mexicanos (ej: 5512345678) "
            "o con lada internacional (ej: 525512345678).",
            400,
        )

    # Obtener lista actual
    contactos = list(adulto.get("contactos_familiares") or [])

    # Verificar que no esté duplicado
    for c in contactos:
        if c.get("telefono_normalizado") == digits:
            return error(
                f"El teléfono {telefono_raw} ya está registrado como '{c['nombre']}'.",
                409,
            )

    nuevo_contacto = {
        "nombre": nombre,
        "telefono": telefono_raw,           # guardamos el original para mostrar
        "telefono_normalizado": digits,      # guardamos normalizado para enviar WA
    }
    contactos.append(nuevo_contacto)

    repo.update_by_id(adulto_id, {"contactos_familiares": contactos})

    return success(
        {"contactos_familiares": contactos},
        message=f"Contacto '{nombre}' agregado correctamente.",
        status_code=201,
    )


@user_bp.get("/<adulto_id>/contactos-familiares")
@jwt_required()
def listar_contactos_familiares(adulto_id):
    """
    GET /api/v1/usuarios/<adulto_id>/contactos-familiares

    Lista los teléfonos de familiares directos del adulto.
    """
    claims = get_jwt()
    rol = claims.get("rol", "")
    current_id = get_jwt_identity()

    if rol not in ("admin", "medico") and current_id != adulto_id:
        return forbidden()

    repo = UserRepository()
    adulto = repo.find_by_id(adulto_id)
    if not adulto or adulto.get("rol") != "adulto":
        return not_found("Adulto")

    contactos = adulto.get("contactos_familiares") or []
    return success({"contactos_familiares": contactos, "total": len(contactos)})


@user_bp.delete("/<adulto_id>/contactos-familiares/<int:indice>")
@jwt_required()
def eliminar_contacto_familiar(adulto_id, indice):
    """
    DELETE /api/v1/usuarios/<adulto_id>/contactos-familiares/<indice>

    Elimina un contacto familiar directo por su índice en la lista (0-based).
    """
    claims = get_jwt()
    rol = claims.get("rol", "")
    current_id = get_jwt_identity()

    if rol not in ("admin",) and current_id != adulto_id:
        return forbidden()

    repo = UserRepository()
    adulto = repo.find_by_id(adulto_id)
    if not adulto or adulto.get("rol") != "adulto":
        return not_found("Adulto")

    contactos = list(adulto.get("contactos_familiares") or [])
    if indice < 0 or indice >= len(contactos):
        return error(f"Índice {indice} fuera de rango. El adulto tiene {len(contactos)} contactos.", 400)

    eliminado = contactos.pop(indice)
    repo.update_by_id(adulto_id, {"contactos_familiares": contactos})

    return success(
        {"contactos_familiares": contactos},
        message=f"Contacto '{eliminado['nombre']}' eliminado.",
    )