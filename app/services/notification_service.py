"""
app/services/notification_service.py
Gestión de notificaciones: in-app, email y opciones cliente (WhatsApp Web / SMS vía enlaces JS).
Opcional: WhatsApp Cloud API de Meta si hay credenciales (sin Twilio).
"""
from datetime import datetime, timezone
from urllib.parse import quote
from bson import ObjectId
from flask import current_app

from app.repository.notification_repository import NotificationRepository
from app.repository.user_repository import UserRepository
from app.models.notification import NotificationModel
from app.services.whatsapp_meta_service import (
    enviar_whatsapp_cloud,
    normalizar_digitos_mexico,
)


class NotificationService:
    def __init__(self):
        self.notif_repo = NotificationRepository()
        self.user_repo = UserRepository()

    # ------------------------------------------------------------------
    # Crear y enviar notificación
    # ------------------------------------------------------------------
    def crear_notificacion(
        self,
        destinatario_id: str,
        tipo: str,
        titulo: str,
        mensaje: str,
        canal: str = "in_app",
        referencia_id: str = None,
        referencia_tipo: str = "",
        extras: dict = None,
    ) -> dict:
        doc = NotificationModel.schema(
            destinatario_id=ObjectId(destinatario_id),
            tipo=tipo,
            titulo=titulo,
            mensaje=mensaje,
            canal=canal,
            referencia_id=ObjectId(referencia_id) if referencia_id else None,
            referencia_tipo=referencia_tipo,
            extras=extras,
        )
        created = self.notif_repo.create(doc)

        enviada = False
        if canal == "email":
            self._enviar_email(destinatario_id, titulo, mensaje)
            enviada = True
        elif canal == "whatsapp":
            enviada = self._enviar_whatsapp_generico(
                destinatario_id,
                titulo,
                mensaje,
            )

        if enviada:
            self.notif_repo.update_by_id(
                str(created["_id"]),
                {"enviada": True, "enviado_en": datetime.now(timezone.utc)},
            )
        return NotificationModel.to_response(created)

    # ------------------------------------------------------------------
    # Helpers de notificación automática
    # ------------------------------------------------------------------
    def _enlaces_moviles(self, usuario: dict, texto_whatsapp: str) -> dict:
        """Enlaces usados desde el cliente JavaScript (wa.me / sms:). Sin Twilio."""
        out = {}
        tel = usuario.get("telefono") or ""
        prefs = usuario.get("notificaciones") or {}
        digits = normalizar_digitos_mexico(tel)
        allow_wa = prefs.get("whatsapp", True)
        allow_sms = prefs.get("sms", True)
        if allow_wa and digits and texto_whatsapp:
            out["whatsapp_url"] = (
                "https://wa.me/" + digits + "?text=" + quote(texto_whatsapp[:1800])
            )
            out["whatsapp_text"] = texto_whatsapp
        if allow_sms and digits and texto_whatsapp:
            out["sms_url"] = "sms:" + digits + "?body=" + quote(texto_whatsapp[:320])
            out["sms_preview"] = texto_whatsapp[:120]
        return out

    def notificar_omision(self, adulto_id: str, nombre_med: str):
        """Notifica a paciente y familiares en la app cuando se omite una toma."""
        adulto = self.user_repo.find_by_id(adulto_id)
        if not adulto:
            return

        nombre_adulto = f"{adulto.get('nombre', '')} {adulto.get('apellido', '')}".strip()
        hora_actual = datetime.now(timezone.utc).strftime("%H:%M")
        familiares = self.user_repo.get_familiares_of_adulto(adulto_id)

        texto_paciente = (
            f"Recordatorio MediTrack: no registraste tu toma de {nombre_med}. "
            f"¿La tomaste más tarde? Regístrala en la app."
        )

        enlaces = self._enlaces_moviles(adulto, texto_paciente)

        self.crear_notificacion(
            destinatario_id=adulto_id,
            tipo="toma_omitida",
            titulo=f"Toma omitida: {nombre_med}",
            mensaje=f"No tomaste {nombre_med} a las {hora_actual}. Regístralo en la app si lo tomas después.",
            canal="in_app",
            referencia_id=adulto_id,
            referencia_tipo="usuario",
            extras=enlaces if enlaces else None,
        )

        for familiar in familiares:
            msg_familiar = (
                f"MediTrack: {nombre_adulto} omitió {nombre_med} (aviso por familiar)."
            )
            fam_extras = self._enlaces_moviles(
                {**familiar, "notificaciones": familiar.get("notificaciones") or {}},
                msg_familiar,
            )
            self.crear_notificacion(
                destinatario_id=str(familiar["_id"]),
                tipo="toma_omitida",
                titulo=f"Toma omitida: {nombre_med}",
                mensaje=f"{nombre_adulto} omitió tomar {nombre_med} a las {hora_actual}.",
                canal="in_app",
                referencia_id=adulto_id,
                referencia_tipo="usuario",
                extras=fam_extras if fam_extras else None,
            )

            if familiar.get("notificaciones", {}).get("email"):
                self.crear_notificacion(
                    destinatario_id=str(familiar["_id"]),
                    tipo="toma_omitida",
                    titulo=f"Toma omitida: {nombre_med}",
                    mensaje=f"{nombre_adulto} omitió tomar {nombre_med}.",
                    canal="email",
                    extras=fam_extras if fam_extras else None,
                )

    def notificar_recordatorio(
        self,
        adulto_id: str,
        nombre_med: str,
        horario: str,
        dosis: str = "",
    ):
        """Recordatorio de toma — in-app y metadatos para WhatsApp/Web desde JS."""
        adulto = self.user_repo.find_by_id(adulto_id)
        if not adulto:
            return

        nombre = adulto.get("nombre", "")
        nombre_adulto = f"{nombre} {adulto.get('apellido', '')}".strip()
        sufijo_dosis = f" {dosis}".strip()

        texto_wa = (
            f"Hola {nombre.strip() or nombre_adulto}, es hora de tomar tu medicamento "
            f"{nombre_med}{sufijo_dosis} a las {horario}."
        )
        paciente_enlaces = self._enlaces_moviles(adulto, texto_wa)

        self.crear_notificacion(
            destinatario_id=adulto_id,
            tipo="recordatorio_medicamento",
            titulo=f"Hora de tomar {nombre_med}",
            mensaje=f"Es hora de tu medicamento: {nombre_med}{sufijo_dosis} ({horario}).",
            canal="in_app",
            extras=paciente_enlaces if paciente_enlaces else None,
        )

        familiares = self.user_repo.get_familiares_of_adulto(adulto_id)
        for familiar in familiares:
            msg_sim = (
                f"MediTrack: {nombre_adulto} debe tomar {nombre_med}{sufijo_dosis}. "
                f"Horario: {horario}."
            )
            fam_links = self._enlaces_moviles(
                {**familiar, "notificaciones": familiar.get("notificaciones") or {}},
                msg_sim,
            )
            self.crear_notificacion(
                destinatario_id=str(familiar["_id"]),
                tipo="recordatorio_medicamento",
                titulo=f"Recordatorio de {nombre_adulto}",
                mensaje=f"{nombre_adulto} debe tomar {nombre_med} a las {horario}.",
                canal="in_app",
                referencia_id=adulto_id,
                referencia_tipo="usuario",
                extras=fam_links if fam_links else None,
            )
            if familiar.get("notificaciones", {}).get("email"):
                self.crear_notificacion(
                    destinatario_id=str(familiar["_id"]),
                    tipo="recordatorio_medicamento",
                    titulo=f"Recordatorio de {nombre_adulto}",
                    mensaje=f"{nombre_adulto} debe tomar {nombre_med} a las {horario}.",
                    canal="email",
                )

        # Meta WhatsApp opcional para el paciente
        prefs_a = adulto.get("notificaciones") or {}
        if prefs_a.get("whatsapp", True):
            self._enviar_whatsapp_generico(
                adulto_id,
                f"Hora de tomar {nombre_med}",
                texto_wa,
                log_context="recordatorio_paciente",
            )

    def notificar_alerta_iot(self, adulto_id: str, tipo_sensor: str, valores: dict):
        """Alerta IoT — notifica adulto, familiares y médico."""
        adulto = self.user_repo.find_by_id(adulto_id)
        if not adulto:
            return
        nombre_adulto = f"{adulto.get('nombre', '')} {adulto.get('apellido', '')}".strip()
        valores_str = ", ".join(f"{k}: {v}" for k, v in valores.items())
        mensaje = f"Alerta de {tipo_sensor}: {valores_str} para {nombre_adulto}."

        self.crear_notificacion(
            destinatario_id=adulto_id,
            tipo="alerta_iot",
            titulo=f"Alerta: {tipo_sensor}",
            mensaje=mensaje,
            canal="in_app",
            extras=self._enlaces_moviles(adulto, mensaje) or None,
        )

        familiares = self.user_repo.get_familiares_of_adulto(adulto_id)
        for persona in familiares:
            self.crear_notificacion(
                destinatario_id=str(persona["_id"]),
                tipo="alerta_iot",
                titulo=f"Alerta IoT: {tipo_sensor}",
                mensaje=mensaje,
                canal="in_app",
            )
            if persona.get("notificaciones", {}).get("email"):
                self.crear_notificacion(
                    destinatario_id=str(persona["_id"]),
                    tipo="alerta_iot",
                    titulo=f"Alerta IoT: {tipo_sensor}",
                    mensaje=mensaje,
                    canal="email",
                )

        if adulto.get("medico_asignado"):
            medico = self.user_repo.find_by_id(str(adulto["medico_asignado"]))
            if medico:
                self.crear_notificacion(
                    destinatario_id=str(medico["_id"]),
                    tipo="alerta_iot",
                    titulo=f"Alerta paciente: {tipo_sensor}",
                    mensaje=mensaje,
                    canal="in_app",
                )

    # ------------------------------------------------------------------
    # Lectura
    # ------------------------------------------------------------------
    def mis_notificaciones(self, usuario_id: str, solo_no_leidas: bool = False,
                           page: int = 1, page_size: int = 20) -> dict:
        result = self.notif_repo.find_by_usuario(usuario_id, solo_no_leidas, page, page_size)
        result["items"] = [NotificationModel.to_response(n) for n in result["items"]]
        return result

    def marcar_leida(self, notif_id: str) -> bool:
        return self.notif_repo.marcar_leida(notif_id)

    def marcar_todas_leidas(self, usuario_id: str) -> int:
        return self.notif_repo.marcar_todas_leidas(usuario_id)

    def no_leidas_count(self, usuario_id: str) -> int:
        return self.notif_repo.no_leidas_count(usuario_id)

    def eliminar_si_propietario(self, notif_id: str, usuario_id: str) -> bool:
        doc = self.notif_repo.find_by_id(notif_id)
        if not doc or str(doc.get("destinatario_id")) != str(usuario_id):
            return False
        return self.notif_repo.hard_delete(notif_id)

    # ------------------------------------------------------------------
    # Canales de envío
    # ------------------------------------------------------------------
    def _enviar_email(self, destinatario_id: str, asunto: str, cuerpo: str):
        try:
            from flask_mail import Message
            from app import mail

            user = self.user_repo.find_by_id(destinatario_id)
            if not user or not user.get("email"):
                return
            if current_app.config.get("TESTING"):
                current_app.logger.info(f"[EMAIL TEST] → {user['email']}: {asunto}")
                return

            msg = Message(subject=asunto, recipients=[user["email"]], body=cuerpo)
            mail.send(msg)
        except Exception as e:
            current_app.logger.error(f"Error enviando email: {e}")

    def _enviar_whatsapp_generico(
        self,
        destinatario_id: str,
        titulo: str,
        mensaje: str,
        *,
        log_context: str = "",
    ) -> bool:
        """Si hay WA_PHONE_NUMBER_ID y WA_ACCESS_TOKEN, envía vía Meta Cloud API (sin Twilio)."""
        user = self.user_repo.find_by_id(destinatario_id)
        if not user or user.get("rol") == "medico":
            return False

        prefs = user.get("notificaciones") or {}
        if not prefs.get("whatsapp", True):
            return False

        digits = normalizar_digitos_mexico(user.get("telefono") or "")
        if not digits:
            return False

        phone_number_id = current_app.config.get("WA_PHONE_NUMBER_ID") or ""
        token = current_app.config.get("WA_ACCESS_TOKEN") or ""
        texto = f"*{titulo}*\n\n{mensaje}"[:4090]

        if not phone_number_id or not token:
            current_app.logger.debug(
                "WhatsApp servidor no configurado; use enlaces extras/wa.me en el cliente (%s)",
                log_context or "general",
            )
            return False

        ok = enviar_whatsapp_cloud(phone_number_id, token, digits, texto)
        if ok:
            return True
        current_app.logger.warning(
            "WhatsApp Meta falló (%s usuario %s)",
            log_context or "general",
            destinatario_id,
        )
        return False
