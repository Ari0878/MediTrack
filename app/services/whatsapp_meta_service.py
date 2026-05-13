"""
Envío opcional por Meta WhatsApp Cloud API (HTTPS, sin Twilio).
Configuración: WA_PHONE_NUMBER_ID, WA_ACCESS_TOKEN en entorno.
"""
from __future__ import annotations

import json
import logging
from typing import Optional
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

logger = logging.getLogger(__name__)


def enviar_whatsapp_cloud(
    phone_number_id: str,
    access_token: str,
    destino_digitos: str,
    texto: str,
    timeout_sec: float = 20.0,
) -> bool:
    """
    Envía un mensaje de texto. ``destino_digitos`` debe ser E.164 sin '+' (ej: 521234567890).
    """
    base = "https://graph.facebook.com/v19.0"
    url = f"{base}/{phone_number_id}/messages"
    body = json.dumps(
        {
            "messaging_product": "whatsapp",
            "recipient_type": "individual",
            "to": destino_digitos,
            "type": "text",
            "text": {"preview_url": False, "body": texto[:4096]},
        }
    ).encode("utf-8")
    req = Request(
        url,
        data=body,
        method="POST",
        headers={
            "Authorization": f"Bearer {access_token}",
            "Content-Type": "application/json",
        },
    )
    try:
        with urlopen(req, timeout=timeout_sec) as resp:
            raw = resp.read().decode()
            logger.info("WhatsApp Cloud API respuesta OK: %s", raw[:300])
            return True
    except HTTPError as e:
        detail = ""
        try:
            detail = e.read().decode()
        except Exception:
            pass
        logger.warning("WhatsApp Cloud API HTTP %s: %s", e.code, detail)
        return False
    except URLError as e:
        logger.warning("WhatsApp Cloud API red: %s", e.reason)
        return False


def normalizar_digitos_mexico(raw: Optional[str]) -> Optional[str]:
    """Convierte un teléfono ingresado a dígitos E.164 sin signos (prioriza México +52)."""
    if not raw:
        return None
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) < 10:
        return None
    if digits.startswith("52"):
        return digits
    if len(digits) == 10:
        return "52" + digits
    return digits
