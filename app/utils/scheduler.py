"""
app/utils/scheduler.py
Scheduler de tareas periódicas con APScheduler.
Actualmente: recordatorios de medicamentos y detección de omisiones.

CAMBIOS:
- El scheduler ahora envía WhatsApp automáticamente cuando la hora exacta coincide
  con el horario del medicamento. Ya no hace falta que el usuario abra el enlace.
- Si WA_PHONE_NUMBER_ID y WA_ACCESS_TOKEN están configurados, usa Meta Cloud API.
- Si no, construye el wa.me link y lo guarda en la notificación como antes.
"""
import logging
from datetime import datetime, timezone, timedelta

logger = logging.getLogger(__name__)

try:
    from apscheduler.schedulers.background import BackgroundScheduler
    from apscheduler.triggers.cron import CronTrigger
    scheduler = BackgroundScheduler(timezone="UTC")
    SCHEDULER_AVAILABLE = True
except ImportError as e:
    BackgroundScheduler = None
    CronTrigger = None
    scheduler = None
    SCHEDULER_AVAILABLE = False
    logger.warning(
        "APScheduler no está instalado. Las tareas programadas no se ejecutarán. "
        "Para habilitarlas, instala APScheduler en tu entorno."
    )


def _enviar_whatsapp_automatico(app, adulto, texto_wa: str) -> bool:
    """
    Intenta enviar WhatsApp al adulto de forma completamente automática.
    1. Primero intenta Meta Cloud API (si hay credenciales configuradas).
    2. Si no hay credenciales, registra el intento y devuelve False.
    Devuelve True si se envió exitosamente.
    """
    with app.app_context():
        from app.services.whatsapp_meta_service import (
            enviar_whatsapp_cloud,
            normalizar_digitos_mexico,
        )

        telefono = adulto.get("telefono") or ""
        digits = normalizar_digitos_mexico(telefono)
        if not digits:
            logger.debug(
                "WhatsApp automático: adulto %s no tiene teléfono válido.",
                adulto.get("_id"),
            )
            return False

        prefs = adulto.get("notificaciones") or {}
        if not prefs.get("whatsapp", True):
            return False

        phone_number_id = app.config.get("WA_PHONE_NUMBER_ID") or ""
        token = app.config.get("WA_ACCESS_TOKEN") or ""

        if not phone_number_id or not token:
            logger.debug(
                "WhatsApp automático: credenciales Meta no configuradas. "
                "El mensaje se guarda en la notificación in-app con enlace wa.me."
            )
            return False

        ok = enviar_whatsapp_cloud(phone_number_id, token, digits, texto_wa[:4090])
        if ok:
            logger.info(
                "WhatsApp automático enviado a %s (adulto %s).",
                digits,
                adulto.get("_id"),
            )
        else:
            logger.warning(
                "WhatsApp automático falló para adulto %s.",
                adulto.get("_id"),
            )
        return ok


def _enviar_whatsapp_familiar_automatico(app, familiar, texto_wa: str) -> bool:
    """
    Igual que la función anterior pero para familiares vinculados al adulto.
    """
    with app.app_context():
        from app.services.whatsapp_meta_service import (
            enviar_whatsapp_cloud,
            normalizar_digitos_mexico,
        )

        # Los familiares pueden tener su teléfono en 'telefono' o en
        # 'telefono_familiar' (campo agregado por la nueva funcionalidad)
        telefono = familiar.get("telefono") or familiar.get("telefono_familiar") or ""
        digits = normalizar_digitos_mexico(telefono)
        if not digits:
            return False

        prefs = familiar.get("notificaciones") or {}
        if not prefs.get("whatsapp", True):
            return False

        phone_number_id = app.config.get("WA_PHONE_NUMBER_ID") or ""
        token = app.config.get("WA_ACCESS_TOKEN") or ""

        if not phone_number_id or not token:
            return False

        return enviar_whatsapp_cloud(phone_number_id, token, digits, texto_wa[:4090])


def init_scheduler(app):
    """Inicializa y arranca el scheduler dentro del contexto de la app."""
    if not SCHEDULER_AVAILABLE:
        logger.warning(
            "Scheduler omitido porque APScheduler no está disponible."
        )
        return

    def recordatorios_medicamentos():
        """
        Cada minuto revisa qué medicamentos toca tomar ahora.
        Si el horario del medicamento coincide con la hora actual (HH:MM),
        envía WhatsApp de forma AUTOMÁTICA sin que el usuario tenga que hacer nada.
        """
        with app.app_context():
            try:
                from app.repository.medication_repository import MedicationRepository
                from app.repository.user_repository import UserRepository
                from app.services.notification_service import NotificationService
                from app.services.whatsapp_meta_service import normalizar_digitos_mexico
                from urllib.parse import quote

                repo = MedicationRepository()
                user_repo = UserRepository()
                notif_service = NotificationService()
                ahora = datetime.now(timezone.utc)
                hora_actual = ahora.strftime("%H:%M")

                meds = repo.find_activos_con_horario()
                for med in meds:
                    if hora_actual not in med.get("horarios", []):
                        continue

                    adulto_id = str(med["adulto_id"])
                    nombre_med = med["nombre"]
                    dosis = med.get("dosis", "")
                    sufijo_dosis = f" {dosis}".strip() if dosis else ""

                    adulto = user_repo.find_by_id(adulto_id)
                    if not adulto:
                        continue

                    nombre = adulto.get("nombre", "")
                    nombre_adulto = f"{nombre} {adulto.get('apellido', '')}".strip()

                    texto_wa_adulto = (
                        f"Hola {nombre.strip() or nombre_adulto}, "
                        f"es hora de tomar tu medicamento "
                        f"{nombre_med}{sufijo_dosis} a las {hora_actual}. "
                        f"— MediTrack"
                    )

                    # ── ENVÍO AUTOMÁTICO AL ADULTO ──────────────────────────
                    wa_enviado = _enviar_whatsapp_automatico(app, adulto, texto_wa_adulto)

                    # Construir extras con enlace wa.me por si Meta no está configurado
                    extras_adulto = {}
                    if not wa_enviado:
                        digits = normalizar_digitos_mexico(adulto.get("telefono") or "")
                        prefs = adulto.get("notificaciones") or {}
                        if digits and prefs.get("whatsapp", True):
                            extras_adulto["whatsapp_url"] = (
                                "https://wa.me/" + digits + "?text=" + quote(texto_wa_adulto[:1800])
                            )
                            extras_adulto["whatsapp_text"] = texto_wa_adulto
                        if digits and prefs.get("sms", True):
                            extras_adulto["sms_url"] = "sms:" + digits + "?body=" + quote(texto_wa_adulto[:320])

                    # Notificación in-app siempre se crea
                    notif_service.crear_notificacion(
                        destinatario_id=adulto_id,
                        tipo="recordatorio_medicamento",
                        titulo=f"Hora de tomar {nombre_med}",
                        mensaje=f"Es hora de tu medicamento: {nombre_med}{sufijo_dosis} ({hora_actual}).",
                        canal="in_app",
                        extras=extras_adulto if extras_adulto else None,
                    )

                    # ── ENVÍO AUTOMÁTICO A FAMILIARES VINCULADOS ────────────
                    familiares = user_repo.get_familiares_of_adulto(adulto_id)

                    # También notificar a contactos_familiares (teléfonos directos sin cuenta)
                    contactos_directos = adulto.get("contactos_familiares") or []

                    for familiar in familiares:
                        texto_wa_fam = (
                            f"MediTrack: {nombre_adulto} debe tomar "
                            f"{nombre_med}{sufijo_dosis}. Horario: {hora_actual}."
                        )
                        wa_fam_enviado = _enviar_whatsapp_familiar_automatico(
                            app, familiar, texto_wa_fam
                        )

                        extras_fam = {}
                        if not wa_fam_enviado:
                            digits_fam = normalizar_digitos_mexico(
                                familiar.get("telefono") or familiar.get("telefono_familiar") or ""
                            )
                            prefs_fam = familiar.get("notificaciones") or {}
                            if digits_fam and prefs_fam.get("whatsapp", True):
                                extras_fam["whatsapp_url"] = (
                                    "https://wa.me/" + digits_fam + "?text=" + quote(texto_wa_fam[:1800])
                                )

                        notif_service.crear_notificacion(
                            destinatario_id=str(familiar["_id"]),
                            tipo="recordatorio_medicamento",
                            titulo=f"Recordatorio de {nombre_adulto}",
                            mensaje=f"{nombre_adulto} debe tomar {nombre_med} a las {hora_actual}.",
                            canal="in_app",
                            referencia_id=adulto_id,
                            referencia_tipo="usuario",
                            extras=extras_fam if extras_fam else None,
                        )

                        if familiar.get("notificaciones", {}).get("email"):
                            notif_service.crear_notificacion(
                                destinatario_id=str(familiar["_id"]),
                                tipo="recordatorio_medicamento",
                                titulo=f"Recordatorio de {nombre_adulto}",
                                mensaje=f"{nombre_adulto} debe tomar {nombre_med} a las {hora_actual}.",
                                canal="email",
                            )

                    # ── ENVÍO A CONTACTOS DIRECTOS (sin cuenta en el sistema) ──
                    # Son los familiares registrados directamente con nombre+teléfono
                    for contacto in contactos_directos:
                        nombre_contacto = contacto.get("nombre", "Familiar")
                        tel_contacto = contacto.get("telefono", "")
                        digits_contacto = normalizar_digitos_mexico(tel_contacto)
                        if not digits_contacto:
                            continue

                        texto_wa_contacto = (
                            f"Hola {nombre_contacto}, MediTrack avisa: "
                            f"{nombre_adulto} debe tomar {nombre_med}{sufijo_dosis} "
                            f"a las {hora_actual}."
                        )

                        phone_number_id = app.config.get("WA_PHONE_NUMBER_ID") or ""
                        token = app.config.get("WA_ACCESS_TOKEN") or ""

                        if phone_number_id and token:
                            from app.services.whatsapp_meta_service import enviar_whatsapp_cloud
                            enviado = enviar_whatsapp_cloud(
                                phone_number_id, token, digits_contacto, texto_wa_contacto[:4090]
                            )
                            if enviado:
                                logger.info(
                                    "WhatsApp automático a contacto directo %s (%s) para adulto %s.",
                                    nombre_contacto, digits_contacto, adulto_id,
                                )
                        else:
                            logger.debug(
                                "Contacto directo %s no notificado: Meta no configurado.",
                                nombre_contacto,
                            )

            except Exception as e:
                logger.error(f"Error en recordatorios_medicamentos: {e}", exc_info=True)

    def detectar_omisiones():
        """Cada hora busca tomas programadas sin registrar en las últimas 2 horas."""
        with app.app_context():
            try:
                from app.repository.medication_log_repository import MedicationLogRepository
                from app.repository.user_repository import UserRepository
                from app.services.notification_service import NotificationService

                log_repo = MedicationLogRepository()
                user_repo = UserRepository()
                notif_service = NotificationService()

                adultos = user_repo.find_by_rol("adulto")
                for adulto in adultos:
                    adulto_id = str(adulto["_id"])
                    omisiones = log_repo.omisiones_recientes(adulto_id, horas=2)
                    if omisiones:
                        for om in omisiones:
                            from app.repository.medication_repository import MedicationRepository
                            med = MedicationRepository().find_by_id(str(om["medicamento_id"]))
                            if med:
                                notif_service.notificar_omision(adulto_id, med["nombre"])
            except Exception as e:
                logger.error(f"Error en detectar_omisiones: {e}")

    # Registrar jobs
    scheduler.add_job(
        recordatorios_medicamentos,
        CronTrigger(minute="*"),          # cada minuto
        id="recordatorios",
        replace_existing=True,
        misfire_grace_time=30,
    )
    scheduler.add_job(
        detectar_omisiones,
        CronTrigger(minute="0"),          # al inicio de cada hora
        id="omisiones",
        replace_existing=True,
        misfire_grace_time=60,
    )

    if not scheduler.running:
        scheduler.start()
        logger.info("Scheduler iniciado: recordatorios con WhatsApp automático activos.")