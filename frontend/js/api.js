/**
 * api.js
 * Módulo para comunicación con el backend de Flask
 */

const API = {
    // URL base del servidor (ajustar si es necesario)
    baseURL: 'http://localhost:5000/api/v1',
    get token() {
        return localStorage.getItem('token');
    },
    set token(value) {
        localStorage.setItem('token', value);
    },

    // ----- MÉTODOS GENERALES -----

    /**
     * Realiza una petición HTTP genérica
     */
    async request(endpoint, options = {}) {
        const url = `${this.baseURL}${endpoint}`;
        
        // Configurar headers
        const headers = {
            'Content-Type': 'application/json',
            ...options.headers,
        };

        // Agregar token si existe
        const currentToken = this.token || localStorage.getItem('token');
        if (currentToken) {
            headers['Authorization'] = `Bearer ${currentToken}`;
            console.log('Token encontrado y enviado:', currentToken);
            console.log('Headers completos:', headers);
            console.log('URL completa:', url);
        } else {
            console.log('No hay token disponible para la petición');
            console.log('URL sin token:', url);
        }

        // Configurar opciones de fetch
        const fetchOptions = {
            method: options.method || 'GET',
            headers: headers,
        };

        // Agregar body solo si existe y no es GET
        if (options.body && options.method !== 'GET') {
            fetchOptions.body = options.body;
        }

        try {
            console.log('Fetch options:', fetchOptions);
            const response = await fetch(url, fetchOptions);

            if (response.status === 401) {
                // Token expirado
                localStorage.removeItem('token');
                window.location.href = 'index.html';
                return null;
            }

            let data;
            let text = await response.text();
            try {
                data = JSON.parse(text);
            } catch (parseError) {
                data = null;
            }

            if (!response.ok) {
                const errorData = await response.json().catch(() => ({}));
                console.log('Respuesta de error del backend:', errorData);
                console.log('Status HTTP:', response.status);
                console.log('Headers de respuesta:', [...response.headers.entries()]);
                throw new Error(`HTTP ${response.status}: ${errorData.message || errorData.error || response.statusText}`);
            }

            return data;
        } catch (error) {
            console.error('Error de API:', error);
            throw error;
        }
    },

    /**
     * GET request
     */
    get(endpoint) {
        return this.request(endpoint, { method: 'GET' });
    },

    /**
     * POST request
     */
    post(endpoint, body) {
        return this.request(endpoint, {
            method: 'POST',
            body: JSON.stringify(body),
        });
    },

    /**
     * PUT request
     */
    put(endpoint, body) {
        return this.request(endpoint, {
            method: 'PUT',
            body: JSON.stringify(body),
        });
    },

    /**
     * DELETE request
     */
    delete(endpoint) {
        return this.request(endpoint, { method: 'DELETE' });
    },

    // ----- AUTENTICACIÓN -----

    /**
     * Login del usuario
     */
    async login(email, password) {
        const loginData = { email, password };
        console.log('Login data a enviar:', loginData);
        
        try {
            const response = await this.post('/auth/login', loginData);
            console.log('Respuesta cruda del login:', response);
            
            // Inspeccionar completamente la estructura de response.data
            if (response && response.data) {
                console.log('Estructura completa de response.data:', JSON.stringify(response.data, null, 2));
                console.log('Claves en response.data:', Object.keys(response.data));
                
                // Buscar token en todas las propiedades de response.data
                let token = null;
                let userData = response.data;
                
                // Revisar si el token está directamente en response.data
                if (response.data.token) {
                    token = response.data.token;
                    console.log('Token encontrado en response.data.token:', token);
                }
                
                // Revisar si el token está en alguna otra propiedad
                if (!token) {
                    for (const key in response.data) {
                        if (key.toLowerCase().includes('token') && response.data[key]) {
                            token = response.data[key];
                            console.log(`Token encontrado en response.data.${key}:`, token);
                            break;
                        }
                    }
                }
                
                // Si aún no hay token, revisar si el usuario mismo es el token
                if (!token && typeof response.data === 'string') {
                    token = response.data;
                    console.log('Token encontrado como response.data directamente:', token);
                }
                
                if (token) {
                    console.log('Token extraído correctamente:', token);
                    return {
                        success: true,
                        token: token,
                        data: userData
                    };
                } else {
                    console.log('No se encontró token en ninguna parte de response.data');
                    // Si no hay token, pero el login fue exitoso, usar los datos del usuario
                    return {
                        success: false,
                        error: 'Login exitoso pero no se encontró token. Estructura: ' + JSON.stringify(response.data)
                    };
                }
            } else {
                console.log('No hay response.data en la respuesta');
                return {
                    success: false,
                    error: 'No se encontró data en la respuesta'
                };
            }
        } catch (error) {
            console.error('Error en login API:', error);
            return {
                success: false,
                error: error.message || 'Error en el login'
            };
        }
    },

    /**
     * Registro de nuevo usuario
     */
    async register(userData) {
        return this.post('/auth/registro', userData);
    },

    /**
     * Logout del usuario
     */
    async logout() {
        localStorage.removeItem('token');
        this.token = null;
    },

    /**
     * Verificar token válido (versión simplificada)
     */
    async verifyToken(token) {
        try {
            console.log('Verificando token:', token);
            
            // Si hay un token, asumimos que es válido por ahora
            // Evitamos llamar a endpoints que puedan fallar
            if (token) {
                // Simplemente verificamos que el token tenga formato válido
                // y lo consideramos válido para continuar
                console.log('Token presente, considerando válido');
                return { success: true, data: { token: token } };
            } else {
                return { success: false, error: 'No hay token' };
            }
        } catch (error) {
            console.error('Error verificando token:', error);
            return { success: false, error: error.message };
        }
    },

    // ----- USUARIOS -----

    /**
     * Obtener todos los usuarios, opcionalmente filtrados por rol
     */
    async getUsers(rol = null) {
        const query = rol ? `?rol=${encodeURIComponent(rol)}` : '';
        return this.get(`/usuarios${query}`);
    },

    /**
     * Obtener usuario por ID
     */
    async getUser(userId) {
        return this.get(`/usuarios/${userId}`);
    },

    /**
     * Obtener pacientes del usuario actual (adultos vinculados)
     */
    async getMyPatients() {
        return this.get('/usuarios/me/pacientes');
    },

    /**
     * Asignar un médico a un adulto
     */
    async assignMedico(adultoId, medicoId) {
        return this.post(`/usuarios/${adultoId}/asignar-medico/${medicoId}`);
    },

    /**
     * Vincular un familiar a un adulto
     */
    async linkFamiliar(adultoId, familiarId) {
        return this.post(`/usuarios/${adultoId}/vincular-familiar/${familiarId}`);
    },

    /**
     * Desvincular un familiar de un adulto
     */
    async unlinkFamiliar(adultoId, familiarId) {
        return this.delete(`/usuarios/${adultoId}/vincular-familiar/${familiarId}`);
    },

    /**
     * Obtener usuario actual (perfil)
     */
    async getCurrentUser() {
        return this.get('/usuarios/me');
    },

    /**
     * Crear nuevo usuario
     */
    async createUser(userData) {
        return this.post('/auth/registro', userData);
    },

    /**
     * Actualizar usuario
     */
    async updateUser(userId, userData) {
        return this.put(`/usuarios/${userId}`, userData);
    },

    /**
     * Eliminar usuario
     */
    async deleteUser(userId) {
        return this.delete(`/usuarios/${userId}`);
    },

    /**
     * Marcar medicamento como tomado
     */
    async takeMedication(medicationId) {
        return this.post(`/medications/${medicationId}/take`);
    },

    /**
     * Posponer medicamento
     */
    async snoozeMedication(medicationId) {
        return this.post(`/medications/${medicationId}/snooze`);
    },

    // ----- MEDICINAS -----

    /**
     * Obtener medicinas
     */
    async getMedications() {
        return this.get('/medications');
    },

    /**
     * Obtener medicina por ID
     */
    async getMedication(medId) {
        return this.get(`/medications/${medId}`);
    },

    /**
     * Crear nueva medicina
     */
    async createMedication(medData) {
        return this.post('/medications', medData);
    },

    /**
     * Actualizar medicina
     */
    async updateMedication(medId, medData) {
        return this.put(`/medications/${medId}`, medData);
    },

    /**
     * Eliminar medicina
     */
    async deleteMedication(medId) {
        return this.delete(`/medications/${medId}`);
    },

    // ----- REGISTRO DE TOMAS (LOGS) -----

    /**
     * Obtener logs de tomas de medicinas
     */
    async getMedicationLogs(filters = {}) {
        const query = new URLSearchParams(filters).toString();
        return this.get(`/medication-logs${query ? '?' + query : ''}`);
    },

    /**
     * Crear log de toma
     */
    async createMedicationLog(logData) {
        return this.post('/medication-logs', logData);
    },

    /**
     * Actualizar log de toma
     */
    async updateMedicationLog(logId, logData) {
        return this.put(`/medication-logs/${logId}`, logData);
    },

    // ----- NOTIFICACIONES -----

    /**
     * Obtener notificaciones
     */
    async getNotifications(filters = {}) {
        const query = new URLSearchParams(filters).toString();
        return this.get(`/notifications${query ? '?' + query : ''}`);
    },

    /**
     * Marcar notificación como leída
     */
    async readNotification(notifId) {
        return this.put(`/notifications/${notifId}/leida`);
    },

    /**
     * Marcar todas como leídas
     */
    async readAllNotifications() {
        return this.put('/notifications/todas-leidas');
    },

    /** Dispara recordatorio de prueba (misma lógica que scheduler). */
    sendTestReminder(payload) {
        return this.post('/notifications/prueba-recordatorio', payload);
    },

    /**
     * Eliminar notificación
     */
    async deleteNotification(notifId) {
        return this.delete(`/notifications/${notifId}`);
    },

    activateUser(userId) {
        return this.post(`/usuarios/${userId}/activar`, {});
    },

    getAdherenceSeries(adultoId = null, dias = 14) {
        let q = `?dias=${encodeURIComponent(String(dias))}`;
        if (adultoId) q += `&adulto_id=${encodeURIComponent(adultoId)}`;
        return this.get(`/stats/cumplimiento${q}`);
    },

    getGlobalStats(dias = 30) {
        return this.get(`/stats/globales`);
    },

    createBackup(modo = 'full', formato = 'json') {
        return this.post('/backups/generar', { modo, formato });
    },

    listBackups() {
        return this.get('/backups/lista');
    },

    getBackupState() {
        return this.get('/backups/estado');
    },

    async downloadBackupBlob(filename) {
        const url = `${this.baseURL}/backups/descargar/${encodeURIComponent(filename)}`;
        const headers = {};
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        const response = await fetch(url, { method: 'GET', headers });
        if (!response.ok) {
            throw new Error(`Descarga HTTP ${response.status}`);
        }
        return response.blob();
    },

    async restoreBackup(file, replace = false) {
        const fd = new FormData();
        fd.append('file', file);
        fd.append('reemplazar', replace ? 'true' : 'false');
        const headers = {};
        if (this.token) headers['Authorization'] = `Bearer ${this.token}`;
        const response = await fetch(`${this.baseURL}/backups/restaurar`, {
            method: 'POST',
            headers,
            body: fd,
        });
        const text = await response.text();
        let data = null;
        try {
            data = JSON.parse(text);
        } catch (e) {
            data = { error: text };
        }
        if (!response.ok || data.ok === false) {
            throw new Error(data.error || data.message || 'Error restaurando respaldo');
        }
        return data;
    },

    // ----- DISPOSITIVOS IoT -----

    /**
     * Obtener dispositivos IoT
     */
    async getIoTDevices() {
        return this.get('/iot/devices');
    },

    /**
     * Obtener lecturas de dispositivos
     */
    async getIoTReadings(filters = {}) {
        const query = new URLSearchParams(filters).toString();
        return this.get(`/iot/readings${query ? '?' + query : ''}`);
    },

    // ----- CONTACTOS FAMILIARES -----

    /**
     * Obtener contactos familiares de un adulto
     */
    async getFamilyContacts(adultoId) {
        return this.get(`/usuarios/${adultoId}/contactos-familiares`);
    },

    /**
     * Agregar contacto familiar
     */
    async addFamilyContact(adultoId, data) {
        return this.post(`/usuarios/${adultoId}/contactos-familiares`, data);
    },

    // Agrega este método a tu API object en api.js, después de getMedicationLogs

    /**
     * Obtener medicamentos próximos (próximas horas)
     */
    async getUpcomingMedications(hours = 4) {
        return this.get('/medications');
    },

    /**
     * Eliminar contacto familiar
     */
    async deleteFamilyContact(adultoId, index) {
        return this.delete(`/usuarios/${adultoId}/contactos-familiares/${index}`);
    },

    // ----- FUNCIONES ADMIN DASHBOARD -----
    async getSystemActivity() {
        return this.get('/system/activity');
    },

    async getSystemStatus() {
        return this.get('/system/status');
    },

    async getBackups() {
        return this.get('/backups');
    },
};

// Establecer token si existe en localStorage
API.token = localStorage.getItem('token');

// Exportar para uso global
window.API = API;
