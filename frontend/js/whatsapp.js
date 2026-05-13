/**
 * MediTrack — integración cliente para recordatorios tipo WhatsApp sin Twilio.
 * Genera enlaces wa.me y sms: con el número del perfil para abrir la app del dispositivo.
 */
const MeditrackWhatsApp = {
    /**
     * Solo dígitos; asume México +52 si viene de 10 dígitos locales.
     */
    normalizeDigits(phone) {
        if (!phone) return null;
        const d = phone.replace(/\D/g, '');
        if (d.length < 10) return null;
        if (d.startsWith('52')) return d;
        if (d.length === 10) return '52' + d;
        return d;
    },

    buildWaUrl(phone, text) {
        const digits = this.normalizeDigits(phone);
        if (!digits || text == null) return null;
        const t = encodeURIComponent(String(text).slice(0, 1800));
        return `https://wa.me/${digits}?text=${t}`;
    },

    buildSmsUrl(phone, text) {
        const digits = this.normalizeDigits(phone);
        if (!digits || text == null) return null;
        const b = encodeURIComponent(String(text).slice(0, 300));
        return `sms:${digits}?body=${b}`;
    },

    /**
     * Texto ejemplo según objetivos del proyecto.
     */
    reminderMessagePaciente(firstName, medName, dose, timeStr) {
        const suf = dose ? ` ${dose}` : '';
        const n = firstName || 'Paciente';
        return `Hola ${n}, es hora de tomar tu medicamento ${medName}${suf} a las ${timeStr}.`;
    },

    shortSms(reminderText) {
        const body = reminderText.length > 140 ? reminderText.slice(0, 120) + '…' : reminderText;
        return `Recordatorio MediTrack: ${body}`;
    },
};

window.MeditrackWhatsApp = MeditrackWhatsApp;
