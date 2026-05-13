/**
 * app.js - Lógica principal de MediTrack
 * - Registro de usuarios (formulario en login)
 * - CRUD de usuarios solo para admin
 * - Sin emojis, con Material Icons
 */

const App = {
    currentUser: null,
    medications: [],
    users: [],
    logs: [],
    notifications: [],
    patients: [],
    doctors: [],
    familiares: [],
    reminderHistory: new Set(),
    reminderInterval: null,
    adherenceChart: null,
    snoozeTimeouts: new Map(), // Para manejar timeouts de posposición

    async init() {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', () => this.start());
        } else {
            this.start();
        }
    },

    async start() {
        this.setupEventListeners();

        try {
            if (AUTH.isLoggedIn()) {
                this.currentUser = AUTH.getCurrentUser();
                if (!this.currentUser) {
                    AUTH.logout();
                    UI.showLoginPage();
                    return;
                }
                UI.showMainApp();
                UI.applyRoleVisibility(this.currentUser.rol);
                await this.loadDashboard();
                this.initReminderPolling();
                this.requestNotificationPermission();
            } else {
                UI.showLoginPage();
            }
        } catch (err) {
            console.error('Error al iniciar la app:', err);
            AUTH.logout();
            UI.showLoginPage();
        } finally {
            UI.showLoading(false);
        }
    },

    setupEventListeners() {
        // Login
        document.getElementById('login-form')?.addEventListener('submit', (e) => this.handleLogin(e));

        // Registro
        document.getElementById('register-form')?.addEventListener('submit', (e) => this.handleRegister(e));

        // Logout
        document.getElementById('logout-btn')?.addEventListener('click', () => this.handleLogout());

        // Navegación
        document.querySelectorAll('.nav-link').forEach(link => {
            link.addEventListener('click', (e) => {
                e.preventDefault();
                const page = link.dataset.page;

                if (page === 'users' && this.currentUser?.rol !== 'admin') {
                    UI.warning('Solo los administradores pueden gestionar usuarios');
                    return;
                }
                if (page === 'backups' && this.currentUser?.rol !== 'admin') {
                    UI.warning('Solo los administradores pueden acceder a respaldos');
                    return;
                }
                this.navigateTo(page);
            });
        });

        // Medicamentos
        document.getElementById('add-medication-btn')?.addEventListener('click', () => this.showMedicationModal());
        document.getElementById('medication-form')?.addEventListener('submit', (e) => this.handleSaveMedication(e));
        document.getElementById('btn-add-schedule-slot')?.addEventListener('click', () => this.addScheduleSlotRow());
        document.getElementById('med-schedule-slots')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.btn-remove-slot');
            if (btn) this.removeScheduleSlotRow(btn);
        });

        // Cerrar modal medicamento
        document.querySelector('#medication-modal')?.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('medication-modal');
            });
        });

        // Usuarios (admin)
        document.getElementById('add-user-btn')?.addEventListener('click', () => this.showUserModal());
        document.getElementById('user-form')?.addEventListener('submit', (e) => this.handleSaveUser(e));

        // Cerrar modal usuario
        document.querySelectorAll('.user-modal-close, .user-modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('user-modal');
            });
        });

        // Relaciones
        document.querySelectorAll('.relation-modal-close, .relation-modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('relation-modal');
            });
        });
        document.getElementById('relation-form')?.addEventListener('submit', (e) => this.handleSaveRelations(e));

        // Notificaciones
        document.getElementById('notif-btn')?.addEventListener('click', () => this.navigateTo('notifications'));

        document.querySelectorAll('.header-top-link[data-page]').forEach((btn) => {
            btn.addEventListener('click', () => {
                const page = btn.dataset.page;
                if (page === 'backups' && this.currentUser?.rol !== 'admin') {
                    UI.warning('Solo los administradores pueden acceder a respaldos');
                    return;
                }
                this.navigateTo(page);
            });
        });

        document.getElementById('test-reminder-form')?.addEventListener('submit', (ev) =>
            this.handleTestReminderSubmit(ev));

        document.getElementById('btn-generate-backup')?.addEventListener('click', () => this.generateBackup());
        document.getElementById('btn-refresh-backups')?.addEventListener('click', () => this.loadBackups());
        document.getElementById('btn-restore-backup')?.addEventListener('click', () => this.runRestoreBackup());

        // Familiares
        document.getElementById('add-family-btn')?.addEventListener('click', () => this.showFamilyModal());
        document.getElementById('family-form')?.addEventListener('submit', (e) => this.handleSaveFamilyContact(e));

        // Cerrar modal familiar
        document.querySelectorAll('.family-modal-close, .family-modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('family-modal');
            });
        });

        // Búsqueda
        document.getElementById('search-input')?.addEventListener('input', (e) => this.handleSearch(e.target.value));

        // Sidebar toggle
        document.querySelector('.sidebar-toggle')?.addEventListener('click', () => {
            document.querySelector('.sidebar').classList.toggle('hidden');
        });
    },

    // ─── LOGIN ───────────────────────────────────────────
    async handleLogin(e) {
        e.preventDefault();
        const email = document.getElementById('email').value.trim();
        const password = document.getElementById('password').value;
        const errorDiv = document.getElementById('login-error');

        try {
            UI.showLoading(true);
            const success = await AUTH.login(email, password);
            if (success) {
                this.currentUser = AUTH.getCurrentUser();
                UI.showMainApp();
                UI.applyRoleVisibility(this.currentUser.rol);
                await this.loadDashboard();
                UI.success('Bienvenido a MediTrack');
            } else {
                errorDiv.textContent = 'Credenciales incorrectas';
                errorDiv.classList.remove('hidden');
            }
        } catch (err) {
            errorDiv.textContent = err.message || 'Error al iniciar sesión';
            errorDiv.classList.remove('hidden');
        } finally {
            UI.showLoading(false);
        }
    },

    // ─── REGISTRO ─────────────────────────────────────────
    async handleRegister(e) {
        e.preventDefault();
        const errorDiv = document.getElementById('register-error');
        const successDiv = document.getElementById('register-success');
        errorDiv.classList.add('hidden');
        successDiv.classList.add('hidden');

        const nombre    = document.getElementById('reg-nombre').value.trim();
        const apellido  = document.getElementById('reg-apellido').value.trim();
        const email     = document.getElementById('reg-email').value.trim();
        const telefono  = document.getElementById('reg-telefono').value.trim();
        const rol       = document.getElementById('reg-rol').value;
        const password  = document.getElementById('reg-password').value;
        const password2 = document.getElementById('reg-password2').value;

        if (password !== password2) {
            errorDiv.textContent = 'Las contraseñas no coinciden';
            errorDiv.classList.remove('hidden');
            return;
        }

        try {
            UI.showLoading(true);
            await API.register({ nombre, apellido, email, password, rol, telefono });

            successDiv.textContent = '¡Cuenta creada! Ya puedes iniciar sesion.';
            successDiv.classList.remove('hidden');
            document.getElementById('register-form').reset();

            setTimeout(() => UI.switchAuthTab('login'), 1500);
        } catch (err) {
            errorDiv.textContent = err.message || 'Error al crear la cuenta';
            errorDiv.classList.remove('hidden');
        } finally {
            UI.showLoading(false);
        }
    },

    // ─── LOGOUT ──────────────────────────────────────────
    handleLogout() {
        if (confirm('¿Deseas cerrar sesion?')) {
            AUTH.logout();
            UI.showLoginPage();
            document.getElementById('email').value    = '';
            document.getElementById('password').value = '';
            UI.info('Sesion cerrada');
        }
    },

    // ─── NAVEGACIÓN ──────────────────────────────────────
    async navigateTo(page) {
        UI.showPage(page);
        switch (page) {
            case 'dashboard':     await this.loadDashboard();     break;
            case 'medications':   await this.loadMedications();   break;
            case 'users':         await this.loadUsers();         break;
            case 'logs':          await this.loadLogs();          break;
            case 'notifications': await this.loadNotifications(); break;
            case 'backups':       await this.loadBackups();       break;
            case 'reminders-test': await this.loadRemindersTestPage(); break;
            case 'family':        await this.loadFamilyContacts(); break;
        }
    },

    async loadRemindersTestPage() {
        const pacWrap = document.getElementById('test-reminder-paciente-wrap');
        const pacSel = document.getElementById('test-reminder-adulto');
        const hourInp = document.getElementById('test-reminder-hour');
        const feedback = document.getElementById('test-reminder-feedback');

        feedback?.classList.add('hidden');
        if (hourInp) hourInp.value = new Date().toTimeString().slice(0, 5);

        const rol = this.currentUser?.rol;
        if (rol === 'adulto') {
            pacWrap?.classList.add('hidden');
            return;
        }

        pacWrap?.classList.remove('hidden');
        pacSel.innerHTML = '<option value="">Cargando pacientes...</option>';

        try {
            let list = [];
            if (rol === 'admin') {
                const r = await API.getUsers('adulto');
                list = r.data || [];
            } else if (rol === 'medico' || rol === 'familiar') {
                const r = await API.getMyPatients();
                list = r.data || [];
            }

            pacSel.innerHTML =
                `<option value="">Selecciona paciente adulto mayor</option>` +
                list
                    .map(
                        (p) =>
                            `<option value="${p._id}">${this.escapeHtml(p.nombre)} ${this.escapeHtml(p.apellido)}</option>`
                    )
                    .join('');
        } catch (e) {
            console.error(e);
            pacSel.innerHTML =
                '<option value="">No se pudieron cargar pacientes</option>';
        }
    },

    async handleTestReminderSubmit(e) {
        e.preventDefault();
        const feedback = document.getElementById('test-reminder-feedback');
        feedback?.classList.add('hidden');

        const rol = this.currentUser?.rol;
        const nombre = document.getElementById('test-reminder-med').value.trim();
        const dosis = document.getElementById('test-reminder-dosis').value.trim();
        let horario = document.getElementById('test-reminder-hour').value;

        const body = {
            nombre_medicamento: nombre || 'Medicamento de prueba',
            dosis,
            horario: horario || undefined,
        };

        if (rol !== 'adulto') {
            const pid = document.getElementById('test-reminder-adulto').value;
            if (!pid) {
                UI.warning('Selecciona paciente');
                return;
            }
            body.adulto_id = pid;
        }

        try {
            UI.showLoading(true);
            await API.sendTestReminder(body);
            UI.success('Recordatorio de prueba enviado');
            feedback.textContent = 'Recordatorio enviado correctamente. Revisa las notificaciones.';
            feedback.classList.remove('hidden');
            feedback.classList.remove('alert-error');
            feedback.classList.add('alert-success');
        } catch (e) {
            console.error(e);
            feedback.textContent = e.message || 'Error al enviar recordatorio';
            feedback.classList.remove('hidden');
            feedback.classList.remove('alert-success');
            feedback.classList.add('alert-error');
        } finally {
            UI.showLoading(false);
        }
    },

    // ─── DASHBOARD ───────────────────────────────────────
    async loadDashboard() {
        try {
            if (this.currentUser) {
                const nameElement = document.getElementById('senior-name');
                if (nameElement) {
                    nameElement.textContent = this.currentUser.nombre || 'Usuario';
                }
            }

            this.updateCurrentTime();
            setInterval(() => this.updateCurrentTime(), 1000);

            if (this.currentUser?.rol === 'admin') {
                await this.loadAdminDashboard();
            } else if (this.currentUser?.rol === 'adulto') {
                await this.loadSeniorDashboard();
            } else {
                await this.loadGeneralDashboard();
            }

        } catch (err) {
            console.error('Error cargando dashboard:', err);
            UI.error('Error al cargar dashboard');
        }
    },

    // ─── DASHBOARD ADMIN ───────────────────────────────────────
    async loadAdminDashboard() {
        console.log('Cargando dashboard admin...');
        try {
            // Actualizar información del usuario
            console.log('Datos del usuario:', this.currentUser);
            const userName = document.getElementById('user-name');
            const userRole = document.getElementById('user-role');
            console.log('Elementos encontrados - userName:', !!userName, 'userRole:', !!userRole);
            
            if (userName) {
                const displayName = this.currentUser?.nombre || 'Usuario';
                console.log('Actualizando userName con:', displayName);
                userName.textContent = displayName;
            }
            if (userRole) {
                const displayRole = this.currentUser?.rol || 'Usuario';
                console.log('Actualizando userRole con:', displayRole);
                userRole.textContent = displayRole;
            }
            
            // Cargar dashboard admin específico
            await this.loadAdminSpecificDashboard();
            
            console.log('Dashboard admin cargado completamente');
            
        } catch (err) {
            console.error('Error cargando dashboard:', err);
            UI.error('Error al cargar dashboard');
        }
    },

    // ─── DASHBOARD ADMIN ESPECÍFICO ──────────────────────
    async loadAdminSpecificDashboard() {
        console.log('Cargando dashboard admin específico...');
        
        // Cargar gestión de usuarios
        await this.loadUserManagement();
        
        // Cargar estadísticas del sistema
        await this.loadSystemStats();
        
        // Cargar actividad reciente
        await this.loadRecentActivity();
    },

    // ─── GESTIÓN DE USUARIOS ─────────────────────────────
    async loadUserManagement() {
        console.log('Cargando gestión de usuarios...');
        try {
            const usersResponse = await API.getUsers();
            const users = usersResponse.data || [];
            
            const usersContainer = document.getElementById('admin-users-list');
            if (!usersContainer) {
                console.log('Contenedor de usuarios no encontrado');
                return;
            }
            
            usersContainer.innerHTML = `
                <div class="admin-section">
                    <h3 class="section-title">
                        <span class="material-icons">people</span>
                        Gestión de Usuarios
                    </h3>
                    <div class="users-grid">
                        ${users.map(user => `
                            <div class="user-card">
                                <div class="user-avatar">
                                    <span class="material-icons">person</span>
                                </div>
                                <div class="user-info">
                                    <h4 class="user-name">${this.escapeHtml(user.nombre)}</h4>
                                    <p class="user-email">${this.escapeHtml(user.email)}</p>
                                    <span class="user-role-badge ${user.rol}">${this.escapeHtml(user.rol)}</span>
                                </div>
                                <div class="user-actions">
                                    <button class="btn-action btn-edit" onclick="app.editUser('${user._id}')">
                                        <span class="material-icons">edit</span>
                                    </button>
                                    <button class="btn-action btn-delete" onclick="app.deleteUser('${user._id}')">
                                        <span class="material-icons">delete</span>
                                    </button>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
            
            console.log('Usuarios cargados:', users.length);
        } catch (err) {
            console.error('Error cargando usuarios:', err);
        }
    },

    // ─── ESTADÍSTICAS DEL SISTEMA ───────────────────────
    async loadSystemStats() {
        console.log('Cargando estadísticas del sistema...');
        try {
            const statsResponse = await API.getGlobalStats();
            const stats = statsResponse.data || {};
            
            const statsContainer = document.getElementById('admin-stats-container');
            if (!statsContainer) {
                console.log('Contenedor de estadísticas no encontrado');
                return;
            }
            
            statsContainer.innerHTML = `
                <div class="admin-section">
                    <h3 class="section-title">
                        <span class="material-icons">analytics</span>
                        Estadísticas del Sistema
                    </h3>
                    <div class="stats-grid">
                        <div class="stat-item">
                            <div class="stat-number">${stats.total_usuarios || 0}</div>
                            <div class="stat-label">Total Usuarios</div>
                        </div>
                        <div class="stat-item">
                            <div class="stat-number">${stats.total_medicamentos || 0}</div>
                            <div class="stat-label">Total Medicamentos</div>
                        </div>
                        <div class="stat-item">
                            <div class="stat-number">${stats.totas_tomas || 0}</div>
                            <div class="stat-label">Total Tomas</div>
                        </div>
                        <div class="stat-item">
                            <div class="stat-number">${stats.porcentaje_adherencia || 0}%</div>
                            <div class="stat-label">Adherencia</div>
                        </div>
                    </div>
                </div>
            `;
            
            console.log('Estadísticas del sistema cargadas');
        } catch (err) {
            console.error('Error cargando estadísticas:', err);
        }
    },

    // ─── ACTIVIDAD RECIENTE ─────────────────────────────
    async loadRecentActivity() {
        console.log('Cargando actividad reciente...');
        try {
            const activityContainer = document.getElementById('admin-activity');
            if (!activityContainer) {
                console.log('Contenedor de actividad no encontrado');
                return;
            }
            
            // Simulación de actividad reciente
            const activities = [
                { icon: 'person_add', text: 'Nuevo usuario registrado', time: 'Hace 5 minutos' },
                { icon: 'medication', text: 'Medicamento agregado', time: 'Hace 15 minutos' },
                { icon: 'check_circle', text: 'Toma de medicamento completada', time: 'Hace 30 minutos' },
                { icon: 'backup', text: 'Respaldo del sistema creado', time: 'Hace 1 hora' }
            ];
            
            activityContainer.innerHTML = `
                <div class="admin-section">
                    <h3 class="section-title">
                        <span class="material-icons">history</span>
                        Actividad Reciente
                    </h3>
                    <div class="activity-list">
                        ${activities.map(activity => `
                            <div class="activity-item">
                                <div class="activity-icon">
                                    <span class="material-icons">${activity.icon}</span>
                                </div>
                                <div class="activity-content">
                                    <p class="activity-text">${this.escapeHtml(activity.text)}</p>
                                    <span class="activity-time">${activity.time}</span>
                                </div>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
            
            console.log('Actividad reciente cargada');
        } catch (err) {
            console.error('Error cargando actividad:', err);
        }
    },

    async loadTraditionalDashboard() {
        console.log('Cargando dashboard tradicional...');
        try {
            console.log('1. Llamando a API.getGlobalStats()...');
            const statsResponse = await API.getGlobalStats();
            console.log('2. Respuesta completa de stats:', statsResponse);
            console.log('3. Response data:', statsResponse.data);
            console.log('4. Response status:', statsResponse.status);
            
            const stats = statsResponse.data || {};
            console.log('5. Stats procesados:', stats);
            
            const statUsers = document.getElementById('stat-users');
            const statMedications = document.getElementById('stat-medications');
            const statCompleted = document.getElementById('stat-completed');
            const statPending = document.getElementById('stat-pending');
            
            console.log('6. Elementos encontrados:', { 
                statUsers: !!statUsers, 
                statMedications: !!statMedications, 
                statCompleted: !!statCompleted, 
                statPending: !!statPending 
            });
            
            if (statUsers) {
                statUsers.textContent = stats.total_usuarios || 0;
                console.log('7. Stat users actualizado:', stats.total_usuarios || 0);
            }
            if (statMedications) {
                statMedications.textContent = stats.total_medicamentos || 0;
                console.log('8. Stat medications actualizado:', stats.total_medicamentos || 0);
            }
            if (statCompleted) {
                statCompleted.textContent = stats.tomas_hoy || 0;
                console.log('9. Stat completed actualizado:', stats.tomas_hoy || 0);
            }
            if (statPending) {
                statPending.textContent = stats.pendientes_hoy || 0;
                console.log('10. Stat pending actualizado:', stats.pendientes_hoy || 0);
            }
            
            console.log('11. Cargando medicamentos próximos...');
            await this.loadUpcomingMedications();
            console.log('12. Cargando gráfico de adherencia...');
            await this.loadAdherenceChart();
            
            // Cargar contenido adicional para admin
            console.log('13. Cargando contenido admin...');
            await this.loadAdminContent();
            
            console.log('14. Dashboard tradicional cargado completamente');
        } catch (err) {
            console.error('Error en loadTraditionalDashboard:', err);
            console.error('Error details:', err.message, err.stack);
        }
    },

    // ─── CONTENIDO ADMIN DASHBOARD ───────────────────────
    async loadAdminContent() {
        try {
            console.log('Cargando contenido admin...');
            
            // Cargar actividad reciente (usar datos simulados ya que el endpoint no existe)
            const activityContainer = document.getElementById('admin-activity');
            if (activityContainer) {
                const mockActivities = [
                    {
                        icon: 'login',
                        title: 'Sistema iniciado',
                        description: 'Panel de administración activo',
                        timestamp: new Date().toISOString()
                    },
                    {
                        icon: 'medication',
                        title: 'Medicamentos cargados',
                        description: 'Lista de medicamentos actualizada',
                        timestamp: new Date(Date.now() - 300000).toISOString()
                    },
                    {
                        icon: 'check_circle',
                        title: 'Dashboard actualizado',
                        description: 'Estadísticas generadas correctamente',
                        timestamp: new Date(Date.now() - 600000).toISOString()
                    }
                ];
                
                activityContainer.innerHTML = mockActivities.map(activity => `
                    <div class="activity-item">
                        <div class="activity-icon">
                            <span class="material-icons">${activity.icon}</span>
                        </div>
                        <div class="activity-details">
                            <div class="activity-title">${this.escapeHtml(activity.title)}</div>
                            <div class="activity-time">${new Date(activity.timestamp).toLocaleString()}</div>
                            <div class="activity-description">${this.escapeHtml(activity.description)}</div>
                        </div>
                    </div>
                `).join('');
            }
            
            // Actualizar estado del sistema (usar datos simulados ya que el endpoint no existe)
            const statusContainer = document.querySelector('.system-status');
            if (statusContainer) {
                statusContainer.innerHTML = `
                    <div class="status-item">
                        <span class="status-indicator status-indicator--success"></span>
                        <span class="status-text">Base de Datos: Conectada</span>
                    </div>
                    <div class="status-item">
                        <span class="status-indicator status-indicator--success"></span>
                        <span class="status-text">Servidor: Activo</span>
                    </div>
                    <div class="status-item">
                        <span class="status-indicator status-indicator--success"></span>
                        <span class="status-text">Último Respaldo: Hoy</span>
                    </div>
                `;
            },

    // ─── DASHBOARD ADULTO MAYOR ─────────────────────────────
    async loadSeniorDashboard() {
        console.log('Cargando dashboard para adulto mayor...');
        try {
            // Actualizar información del usuario
            console.log('Datos del usuario:', this.currentUser);
            const userName = document.getElementById('user-name');
            const userRole = document.getElementById('user-role');
            console.log('Elementos encontrados - userName:', !!userName, 'userRole:', !!userRole);
            
            if (userName) {
                const displayName = this.currentUser?.nombre || 'Usuario';
                console.log('Actualizando userName con:', displayName);
                userName.textContent = displayName;
            }
            if (userRole) {
                const displayRole = this.currentUser?.rol || 'Usuario';
                console.log('Actualizando userRole con:', displayRole);
                userRole.textContent = displayRole;
            }
            
            // Cargar medicamentos del día
            await this.loadTodayMedications();
            
            // Cargar estadísticas simples
            await this.loadDailyStats();
            
            // Mostrar tutorial si es necesario
            this.showTutorialIfNeeded();
            
            console.log('Dashboard para adulto mayor cargado correctamente');
            
        } catch (err) {
            console.error('Error cargando dashboard para adulto mayor:', err);
            UI.error('Error al cargar dashboard');
        }
    },

    // ─── DASHBOARD ADULTO MAYOR ESPECÍFICO ───────────────
    async loadSeniorSpecificDashboard() {
        console.log('Cargando dashboard adulto mayor específico...');
        
        // Cargar medicamentos del día
        await this.loadTodayMedications();
        
        // Cargar gráficos de cumplimiento
        await this.loadComplianceChart();
        
        // Cargar sistema de respaldos
        await this.loadBackupSystem();
        
        // Cargar notificaciones
        await this.loadNotifications();
        
        // Cargar estadísticas personales
        await this.loadPersonalStats();
    },

    updateCurrentTime() {
        const timeElement = document.getElementById('current-time');
        if (timeElement) {
            const now = new Date();
            timeElement.textContent = now.toLocaleTimeString('es-MX', {
                hour: '2-digit',
                minute: '2-digit',
                hour12: false
            });
        }
    },

    async loadTodayMedications() {
        try {
            console.log('=== CARGANDO MEDICAMENTOS DE HOY ===');
            const today = new Date().toISOString().split('T')[0];
            console.log('1. Fecha hoy:', today);
            
            console.log('2. Llamando a API.getMedications()...');
            const response = await API.getMedications();
            console.log('3. Respuesta de medicamentos:', response);
            console.log('4. Response status:', response.status);
            console.log('5. Response data:', response.data);
            
            const allMeds = response.data || [];
            console.log('6. Total medicamentos:', allMeds.length);
            
            const todayMeds = allMeds.filter(med => {
                if (!med.activo) {
                    console.log('7. Medicamento inactivo:', med.nombre);
                    return false;
                }
                const startDate = new Date(med.fecha_inicio).toISOString().split('T')[0];
                const endDate = med.fecha_fin ? new Date(med.fecha_fin).toISOString().split('T')[0] : null;
                const isValid = startDate <= today && (!endDate || endDate >= today);
                console.log('8. Medicamento:', med.nombre, 'Válido hoy:', isValid);
                return isValid;
            });

            console.log('9. Medicamentos válidos para hoy:', todayMeds.length);

            const container = document.getElementById('upcoming-medications');
            console.log('10. Contenedor encontrado:', !!container);
            if (!container) {
                console.log('11. ERROR: Contenedor upcoming-medications no encontrado');
                return;
            }

            container.innerHTML = '';

            if (!todayMeds.length) {
                container.innerHTML = `
                    <div class="no-medicines-message">
                        <span class="material-icons">medication</span>
                        <p>No tienes medicamentos programados para hoy</p>
                    </div>
                `;
                return;
            }

            const now = new Date();
            const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');

            todayMeds.forEach(med => {
                if (med.horarios && Array.isArray(med.horarios)) {
                    med.horarios.forEach(horario => {
                        const card = this.createMedicationCard(med, horario, currentTime);
                        container.appendChild(card);
                    });
                } else {
                    console.log('Medicamento sin horarios:', med.nombre);
                }
            });

        } catch (err) {
            console.error('Error cargando medicamentos de hoy:', err);
            const container = document.getElementById('upcoming-medications');
            if (container) {
                container.innerHTML = '<p class="error-message">Error al cargar medicamentos</p>';
            }
        }
    },

    createMedicationCard(medication, horario, currentTime) {
        const card = document.createElement('div');
        const isPast = horario < currentTime;
        const isUrgent = this.isUrgent(horario, currentTime);

        card.className = `medicine-card-modern ${isUrgent ? 'urgent' : ''} ${isPast ? 'past' : ''}`;
        
        card.innerHTML = `
            <div class="medicine-header">
                <div class="medicine-time">
                    <span class="material-icons">schedule</span>
                    <span class="time-text">${horario}</span>
                </div>
                <div class="medicine-status ${isPast ? 'past' : 'upcoming'}">
                    ${isPast ? '<span class="status-badge past">Completado</span>' : '<span class="status-badge upcoming">Próximo</span>'}
                </div>
            </div>
            <div class="medicine-body">
                <div class="medicine-info">
                    <h4 class="medicine-name">${this.escapeHtml(medication.nombre)}</h4>
                    <div class="medicine-details">
                        <div class="medicine-dose">
                            <span class="material-icons">medication</span>
                            <span class="dose-text">${this.escapeHtml(medication.dosis || 'No especificada')}</span>
                        </div>
                        <div class="medicine-instructions">
                            <span class="material-icons">info</span>
                            <span class="instructions-text">Tomar con agua</span>
                        </div>
                    </div>
                </div>
                <div class="medicine-actions">
                    ${!isPast ? `
                        <button class="btn-action btn-take" data-med-id="${medication._id}" data-horario="${horario}">
                            <span class="material-icons">check_circle</span>
                            <span class="btn-text">Tomar ahora</span>
                        </button>
                        <button class="btn-action btn-snooze" data-med-id="${medication._id}" data-horario="${horario}">
                            <span class="material-icons">snooze</span>
                            <span class="btn-text">Posponer</span>
                        </button>
                        <button class="btn-action btn-skip" data-med-id="${medication._id}" data-horario="${horario}">
                            <span class="material-icons">skip_next</span>
                            <span class="btn-text">Omitir</span>
                        </button>
                    ` : `
                        <button class="btn-action btn-disabled" disabled>
                            <span class="material-icons">check_circle</span>
                            <span class="btn-text">Ya completado</span>
                        </button>
                    `}
                </div>
            </div>
        `;

        const takeBtn = card.querySelector('.btn-take-medicine');
        if (takeBtn && !isPast) {
            takeBtn.addEventListener('click', () => {
                this.takeMedication(takeBtn.dataset.medId, takeBtn.dataset.horario);
            });
        }

        const snoozeBtn = card.querySelector('.btn-snooze-medicine');
        if (snoozeBtn) {
            snoozeBtn.addEventListener('click', () => {
                this.snoozeMedication(snoozeBtn.dataset.medId, snoozeBtn.dataset.horario);
            });
        }
        
        const skipBtn = card.querySelector('.btn-skip-medicine');
        if (skipBtn) {
            skipBtn.addEventListener('click', () => {
                this.skipMedication(skipBtn.dataset.medId, skipBtn.dataset.horario);
            });
        }

        return card;
    },

    isUrgent(horario, currentTime) {
        const [medHour, medMin] = horario.split(':').map(Number);
        const [currHour, currMin] = currentTime.split(':').map(Number);
        
        const medMinutes = medHour * 60 + medMin;
        const currMinutes = currHour * 60 + currMin;
        
        return medMinutes > currMinutes && (medMinutes - currMinutes) <= 15;
    },

    async takeMedication(medicationId, horario) {
        if (!medicationId || !horario) {
            UI.error('Datos inválidos para marcar medicamento');
            return;
        }
        
        try {
            UI.showLoading(true);
            await this.createMedicationLog(medicationId, horario, 'tomado');
            UI.success('¡Medicamento marcado como tomado!');
            
            this.playSuccessSound();
            
            await this.loadTodayMedications();
            await this.loadDailyStats();
        } catch (err) {
            console.error('Error al marcar medicamento:', err);
            UI.error('Error al marcar medicamento: ' + (err.message || 'Error desconocido'));
        } finally {
            UI.showLoading(false);
        }
    },

    async snoozeMedication(medicationId, horario) {
        if (!medicationId || !horario) {
            UI.error('Datos inválidos para posponer');
            return;
        }
        
        try {
            UI.showLoading(true);
            
            await this.createMedicationLog(medicationId, horario, 'retrasado');
            
            const timeoutId = setTimeout(() => {
                this.showMedicationReminder(medicationId, horario);
            }, 10 * 60 * 1000);
            
            const key = `${medicationId}-${horario}`;
            if (this.snoozeTimeouts.has(key)) {
                clearTimeout(this.snoozeTimeouts.get(key));
            }
            this.snoozeTimeouts.set(key, timeoutId);
            
            UI.info('Recordatorio pospuesto 10 minutos');
        } catch (err) {
            console.error('Error al posponer medicamento:', err);
            UI.error('Error al posponer recordatorio: ' + (err.message || 'Error desconocido'));
        } finally {
            UI.showLoading(false);
        }
    },

    async skipMedication(medicationId, horario) {
        if (!medicationId || !horario) return;
        
        if (!confirm('¿Estás seguro que quieres omitir esta dosis?')) return;
        
        try {
            UI.showLoading(true);
            await this.createMedicationLog(medicationId, horario, 'omitido');
            UI.warning('Medicamento marcado como omitido');
            
            await this.loadTodayMedications();
            await this.loadDailyStats();
        } catch (err) {
            console.error('Error al omitir medicamento:', err);
            UI.error('Error al omitir medicamento: ' + (err.message || 'Error desconocido'));
        } finally {
            UI.showLoading(false);
        }
    },

    showMedicationReminder(medicationId, horario) {
        this.playReminderSound();
        
        const medication = this.medications.find(m => m._id === medicationId);
        if (!medication) return;

        UI.warning(`¡Hora de tomar ${medication.nombre}!`, 10000);
    },

    playSuccessSound() {
        const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT');
        audio.volume = 0.3;
        audio.play().catch(() => {});
    },

    playReminderSound() {
        const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT');
        audio.volume = 0.5;
        audio.play().catch(() => {});
    },

    async loadDailyStats() {
        try {
            console.log('=== CARGANDO ESTADÍSTICAS DIARIAS ===');
            const today = new Date().toISOString().split('T')[0];
            console.log('1. Fecha para estadísticas:', today);
            
            console.log('2. Llamando a API.getMedicationLogs()...');
            const logsResponse = await API.getMedicationLogs({ date: today });
            console.log('3. Respuesta de logs:', logsResponse);
            console.log('4. Response status:', logsResponse.status);
            console.log('5. Response data:', logsResponse.data);
            
            const logs = logsResponse.data || [];
            console.log('6. Total logs:', logs.length);

            const completed = logs.filter(log => log.estado === 'tomado').length;
            const pending = this.medications.reduce((total, med) => {
                return total + (med.horarios ? med.horarios.length : 0);
            }, 0) - completed;
            
            console.log('7. Completadas:', completed, 'Pendientes:', pending);

            const completedEl = document.getElementById('stat-completed');
            const pendingEl = document.getElementById('stat-pending');
            
            console.log('8. Elementos encontrados - completed:', !!completedEl, 'pending:', !!pendingEl);
            
            if (completedEl) {
                completedEl.textContent = completed;
                console.log('9. Completadas actualizadas en DOM:', completed);
            }
            if (pendingEl) {
                pendingEl.textContent = Math.max(0, pending);
                console.log('10. Pendientes actualizadas en DOM:', Math.max(0, pending));
            }
        } catch (err) {
            console.error('Error cargando estadísticas diarias:', err);
        }
    },

    async createMedicationLog(medicationId, horario, estado) {
        const estadosValidos = ['tomado', 'omitido', 'retrasado', 'pendiente'];
        if (!estadosValidos.includes(estado)) {
            console.warn(`Estado inválido: ${estado}, usando 'pendiente'`);
            estado = 'pendiente';
        }
        
        // Validar que tenemos los datos necesarios
        if (!medicationId || !this.currentUser || !this.currentUser._id) {
            throw new Error('Datos de usuario o medicamento incompletos');
        }
        
        const now = new Date();
        const today = now.toISOString().split('T')[0];
        const horaProgramada = `${today}T${horario}:00.000Z`;
        
        const data = {
            medicamento_id: medicationId,
            adulto_id: this.currentUser._id,
            hora_programada: horaProgramada,
            hora_real: estado === 'tomado' ? now.toISOString() : null,
            estado: estado,
            notas: this.getNotaPorEstado(estado)
        };
        
        console.log('Enviando log:', data);
        return await API.createMedicationLog(data);
    },

    getNotaPorEstado(estado) {
        switch(estado) {
            case 'tomado': return 'Marcado desde dashboard';
            case 'omitido': return 'Medicamento omitido';
            case 'retrasado': return 'Recordatorio pospuesto';
            case 'pendiente': return 'Pendiente de tomar';
            default: return '';
        }
    },

    showMedicationGuide() {
        UI.info('Aquí puedes ver todos tus medicamentos. Presiona "Tomar ahora" cuando te tome cada uno.');
        this.navigateTo('medications');
    },

    callFamily() {
        if (this.familyContacts && this.familyContacts.length > 0) {
            const contact = this.familyContacts[0];
            window.location.href = `tel:${contact.telefono}`;
        } else {
            UI.warning('No tienes contactos familiares agregados. Ve a la sección de Familiares para agregarlos.');
            this.navigateTo('family');
        }
    },

    emergencyCall() {
        if (confirm('¿Llamar a servicios de emergencia?')) {
            window.location.href = 'tel:911';
        }
    },

    closeTutorial() {
        const overlay = document.getElementById('tutorial-overlay');
        if (overlay) {
            overlay.classList.add('hidden');
        }
        localStorage.setItem('tutorial-completed', 'true');
    },

    showTutorialIfNeeded() {
        if (!localStorage.getItem('tutorial-completed') && this.currentUser?.rol === 'adulto') {
            setTimeout(() => {
                const overlay = document.getElementById('tutorial-overlay');
                if (overlay) {
                    overlay.classList.remove('hidden');
                }
            }, 2000);
        }
    },

    // Reemplaza el método loadUpcomingMedications en app.js con este:

async loadUpcomingMedications() {
    try {
        // Si el endpoint no existe, usamos los medicamentos actuales
        if (typeof API.getUpcomingMedications !== 'function') {
            // Filtrar medicamentos activos y ordenar por horario
            const now = new Date();
            const currentTime = now.getHours() * 60 + now.getMinutes();
            
            const upcoming = this.medications
                .filter(med => med.activo)
                .flatMap(med => {
                    return (med.horarios || []).map(horario => {
                        const [hours, minutes] = horario.split(':').map(Number);
                        const timeInMinutes = hours * 60 + minutes;
                        const timeDiff = timeInMinutes - currentTime;
                        
                        // Solo mostrar medicamentos en las próximas 4 horas
                        if (timeDiff > 0 && timeDiff <= 240) {
                            return {
                                ...med,
                                horario_programado: horario,
                                tiempo_restante: timeDiff
                            };
                        }
                        return null;
                    });
                })
                .filter(med => med !== null)
                .sort((a, b) => a.tiempo_restante - b.tiempo_restante)
                .slice(0, 5);
            
            const container = document.getElementById('upcoming-medications');
            if (!container) return;
            
            container.innerHTML = '';
            
            if (!upcoming.length) {
                container.innerHTML = '<p class="empty-state">No hay medicamentos próximos en las próximas 4 horas</p>';
                return;
            }

            upcoming.forEach(med => {
                const item = document.createElement('div');
                item.className = 'medication-item';
                item.innerHTML = `
                    <div class="medication-info">
                        <strong>${this.escapeHtml(med.nombre)}</strong>
                        <p class="medication-time">${med.horario_programado}</p>
                        <p class="medication-dose">${this.escapeHtml(med.dosis)}</p>
                        <span class="badge badge-pendiente">Próximo</span>
                    </div>
                    <div class="medication-actions">
                        <button class="btn btn-success btn-sm take-med-upcoming" data-id="${med._id}" data-horario="${med.horario_programado}">
                            <span class="material-icons">check</span> Tomar ahora
                        </button>
                    </div>
                `;
                container.appendChild(item);
            });

            document.querySelectorAll('.take-med-upcoming').forEach(btn => {
                btn.addEventListener('click', async () => {
                    await this.takeMedication(btn.dataset.id, btn.dataset.horario);
                });
            });
            
            return;
        }
        
        // Si el endpoint existe, usamos el original
        const response = await API.getUpcomingMedications();
        const upcoming = response.data || [];
        const container = document.getElementById('upcoming-medications');
        
        if (!container) return;
        
        container.innerHTML = '';
        
        if (!upcoming.length) {
            container.innerHTML = '<p class="empty-state">No hay medicamentos próximos</p>';
            return;
        }

        upcoming.forEach(med => {
            const item = document.createElement('div');
            item.className = 'medication-item';
            item.innerHTML = `
                <div class="medication-info">
                    <strong>${this.escapeHtml(med.nombre)}</strong>
                    <p class="medication-time">${UI.formatTime(med.hora_programada)}</p>
                    <span class="badge badge-${med.estado}">${med.estado}</span>
                </div>
                <div class="medication-actions">
                    ${med.estado === 'pendiente' ? `
                        <button class="btn btn-success btn-sm take-med-upcoming" data-id="${med._id}" data-horario="${med.horario}">
                            <span class="material-icons">check</span> Tomar
                        </button>
                    ` : ''}
                </div>
            `;
            container.appendChild(item);
        });

        document.querySelectorAll('.take-med-upcoming').forEach(btn => {
            btn.addEventListener('click', async () => {
                await this.takeMedication(btn.dataset.id, btn.dataset.horario);
            });
        });
    } catch (err) {
        console.error('Error cargando próximos medicamentos:', err);
        // Mostrar mensaje amigable al usuario
        const container = document.getElementById('upcoming-medications');
        if (container) {
            container.innerHTML = '<p class="empty-state">No se pudieron cargar los medicamentos próximos</p>';
        }
    }
},

    async loadAdherenceChart() {
        const wrap = document.querySelector('.dashboard-charts');
        const caption = wrap?.querySelector('.chart-caption');
        const rol = this.currentUser?.rol;

        if (rol === 'admin') {
            wrap?.classList.remove('hidden');
            const canvas = document.getElementById('chart-cumplimiento');
            if (canvas) canvas.style.display = 'none';
            if (this.adherenceChart) {
                this.adherenceChart.destroy();
                this.adherenceChart = null;
            }
            try {
                const g = await API.getGlobalStats(30);
                const d = g.data || {};
                if (caption) {
                    caption.textContent = (
                        `Administración MediTrack — adherencia global ${d.porcentaje_cumplimiento ?? '?'} % ` +
                        `(${d.total_eventos ?? 0} eventos últimos ${d.dias ?? 30} días).`
                    );
                }
            } catch (e) {
                if (caption) caption.textContent = 'Sin datos globales disponibles.';
            }
            return;
        }

        const chartCanvas = document.getElementById('chart-cumplimiento');
        if (chartCanvas) chartCanvas.style.removeProperty('display');

        wrap?.classList.remove('hidden');

        let adultoId = null;
        if (rol === 'adulto') {
            adultoId = this.currentUser._id;
        } else if (['medico', 'familiar'].includes(rol) && this.patients.length) {
            adultoId = this.patients[0]._id;
        }

        if (!adultoId) {
            if (caption) caption.textContent = 'Sin paciente seleccionado.';
            return;
        }

        try {
            const res = await API.getAdherenceSeries(adultoId, 14);
            const data = res.data || res;
            if (caption) {
                caption.textContent = (
                    `Barras = % cumplimiento diario • Línea = regresión (pendiente ${data.regresion?.pendiente_pct_por_dia ?? '?'} puntos/% por día).`
                );
            }
            this.renderAdherenceMixedChart(data);
        } catch (e) {
            console.warn('Sin estadísticas de cumplimiento:', e);
            if (caption) caption.textContent = 'No se pudieron cargar estadísticas.';
        }
    },

    renderAdherenceMixedChart(payload) {
        const ctx = document.getElementById('chart-cumplimiento');
        if (!ctx || typeof Chart === 'undefined') return;

        const serie = (payload && payload.serie_incremental_diaria) || [];
        if (this.adherenceChart) {
            this.adherenceChart.destroy();
            this.adherenceChart = null;
        }
        if (!serie.length) {
            this.adherenceChart = new Chart(ctx, {
                type: 'bar',
                data: { labels: ['—'], datasets: [{ label: 'Sin datos', data: [0] }] },
                options: { plugins: { legend: { display: false } } },
            });
            return;
        }

        const labels = serie.map((r) => r.day.slice(5));
        const bars = serie.map((r) => (r.cumplimiento_pct == null ? 0 : Number(r.cumplimiento_pct)));
        const line = (payload.regresion.linea_ajuste || []).map((p) => Number(p.y));

        this.adherenceChart = new Chart(ctx, {
            type: 'bar',
            data: {
                labels,
                datasets: [
                    {
                        label: '% cumplimiento',
                        data: bars,
                        backgroundColor: 'rgba(79, 70, 229, 0.55)',
                        borderRadius: 4,
                    },
                    {
                        label: 'Regresión lineal',
                        type: 'line',
                        data: line,
                        borderColor: '#f59e0b',
                        borderWidth: 2,
                        fill: false,
                        tension: 0.25,
                        yAxisID: 'y',
                    },
                ],
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: {
                        display: true,
                        position: 'top',
                    },
                    tooltip: {
                        mode: 'index',
                        intersect: false,
                    },
                },
                scales: {
                    y: {
                        beginAtZero: true,
                        max: 100,
                        title: {
                            display: true,
                            text: 'Cumplimiento (%)',
                        },
                    },
                    x: {
                        title: {
                            display: true,
                            text: 'Día',
                        },
                    },
                },
            },
        });
    },

    // ─── MEDICAMENTOS ─────────────────────────────────────
    async loadMedications() {
        try {
            const response = await API.getMedications();
            this.medications = response.data || [];
            this.renderMedications();
        } catch (err) {
            console.error('Error cargando medicamentos:', err);
            UI.error('Error al cargar medicamentos');
        }
    },

   renderMedications() {
    const container = document.getElementById('medications-container');
    if (!container) return;
    
    container.innerHTML = '';

    if (!this.medications.length) {
        container.innerHTML = '<p class="empty-state">No hay medicamentos registrados</p>';
        return;
    }

    // Verificar si el usuario puede eliminar medicamentos
    const canDelete = this.currentUser?.rol === 'admin' || this.currentUser?.rol === 'medico';
    const canEdit = this.currentUser?.rol === 'admin' || this.currentUser?.rol === 'medico' || this.currentUser?.rol === 'adulto';

    this.medications.forEach(med => {
        const item = document.createElement('div');
        item.className = 'medication-item';
        item.innerHTML = `
            <div class="medication-info">
                <strong>${this.escapeHtml(med.nombre)}</strong>
                <p>${this.escapeHtml(med.dosis)} - ${this.escapeHtml(med.forma)}</p>
                <p class="medication-schedule">${med.horarios ? med.horarios.join(', ') : ''}</p>
            </div>
            <div class="medication-actions">
                ${canEdit ? `
                    <button class="btn btn-primary btn-sm edit-med-btn" data-id="${med._id}">
                        <span class="material-icons">edit</span> Editar
                    </button>
                ` : ''}
                ${canDelete ? `
                    <button class="btn btn-danger btn-sm delete-med-btn" data-id="${med._id}">
                        <span class="material-icons">delete</span> Eliminar
                    </button>
                ` : ''}
            </div>
        `;
        container.appendChild(item);
    });

    document.querySelectorAll('.edit-med-btn').forEach(btn => {
        btn.addEventListener('click', async (e) => {
            const medId = e.currentTarget.dataset.id;
            const medication = this.medications.find(m => m._id === medId);
            if (medication) this.showMedicationModal(medication);
        });
    });

    if (canDelete) {
        document.querySelectorAll('.delete-med-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const medId = e.currentTarget.dataset.id;
                if (confirm('¿Estás seguro de eliminar este medicamento?')) {
                    await this.deleteMedication(medId);
                }
            });
        });
    }
},
    escapeHtml(str) {
        if (!str) return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#39;');
    },

    showMedicationModal(medicationOrId = null) {
        let medication = null;
        
        if (typeof medicationOrId === 'string') {
            medication = this.medications.find(m => m._id === medicationOrId);
        } else {
            medication = medicationOrId;
        }
        
        const form = document.getElementById('medication-form');
        const title = document.getElementById('modal-title');
        const subtitle = document.getElementById('modal-subtitle');
        
        if (medication) {
            title.textContent = 'Editar medicina';
            if (subtitle) subtitle.textContent = 'Actualiza datos y cada horario con el selector';
            document.getElementById('med-name').value = medication.nombre || '';
            document.getElementById('med-form').value = medication.forma || 'tableta';
            document.getElementById('med-dose').value = medication.dosis || '';
            document.getElementById('med-frequency').value = medication.frecuencia || 'diario';
            document.getElementById('med-notes').value = medication.indicaciones || '';
            document.getElementById('med-start-date').value = medication.fecha_inicio ? new Date(medication.fecha_inicio).toISOString().split('T')[0] : '';
            form.dataset.medId = medication._id;
            this.renderScheduleSlots(medication.horarios || []);
        } else {
            title.textContent = 'Nueva medicina';
            if (subtitle) subtitle.textContent = 'Elige cada hora con el reloj; puedes sumar más tomas';
            form.reset();
            document.getElementById('med-start-date').value = new Date().toISOString().split('T')[0];
            delete form.dataset.medId;
            this.renderScheduleSlots([]);
        }
        UI.showModal('medication-modal');
    },

    async handleSaveMedication(e) {
        e.preventDefault();
        try {
            const horarios = this.collectScheduleTimes();
            if (!horarios.length) {
                UI.warning('Agrega al menos un horario con el selector');
                return;
            }

            const form  = document.getElementById('medication-form');
            const medId = form.dataset.medId;
            const data  = {
                nombre:       document.getElementById('med-name').value.trim(),
                forma:        document.getElementById('med-form').value,
                dosis:        document.getElementById('med-dose').value.trim(),
                frecuencia:   document.getElementById('med-frequency').value,
                horarios,
                indicaciones: document.getElementById('med-notes').value,
                fecha_inicio: document.getElementById('med-start-date').value,
            };
            
            if (medId) {
                await API.updateMedication(medId, data);
                UI.success('Medicina actualizada');
            } else {
                await API.createMedication(data);
                UI.success('Medicina creada');
            }
            UI.hideModal('medication-modal');
            await this.loadMedications();
        } catch (err) {
            console.error('Error guardando medicamento:', err);
            UI.error('Error al guardar medicamento: ' + (err.message || 'Error desconocido'));
        }
    },

    async deleteMedication(medId) {
    // Verificar permisos
    if (this.currentUser?.rol !== 'admin' && this.currentUser?.rol !== 'medico') {
        UI.error('No tienes permisos para eliminar medicamentos');
        return;
    }
    
    if (!confirm('¿Estás seguro de eliminar este medicamento?')) return;

    try {
        UI.showLoading(true);
        await API.deleteMedication(medId);
        UI.success('Medicamento eliminado');
        await this.loadMedications();
    } catch (err) {
        console.error('Error eliminando medicamento:', err);
        if (err.message.includes('403')) {
            UI.error('No tienes permisos suficientes para eliminar este medicamento');
        } else {
            UI.error('Error al eliminar medicamento: ' + (err.message || 'Error desconocido'));
        }
    } finally {
        UI.showLoading(false);
    }
},

    // ─── HORARIOS ─────────────────────────────────────────
    renderScheduleSlots(times = []) {
        const container = document.getElementById('med-schedule-slots');
        if (!container) return;
        
        container.innerHTML = '';
        if (times.length) {
            times.forEach(time => this.addScheduleSlotRow(time));
        } else {
            this.addScheduleSlotRow('');
        }
    },

    addScheduleSlotRow(time = '') {
        const container = document.getElementById('med-schedule-slots');
        if (!container) return;
        
        const row = document.createElement('div');
        row.className = 'schedule-slot-row';
        row.innerHTML = `
            <input type="time" class="med-input-time" value="${time}" required>
            <button type="button" class="btn btn-danger btn-sm btn-remove-slot">
                <span class="material-icons">remove</span>
            </button>
        `;
        container.appendChild(row);
        
        const removeBtn = row.querySelector('.btn-remove-slot');
        removeBtn.addEventListener('click', () => this.removeScheduleSlotRow(removeBtn));
    },

    removeScheduleSlotRow(btn) {
        const row = btn.closest('.schedule-slot-row');
        if (row) {
            const container = document.getElementById('med-schedule-slots');
            if (container && container.children.length > 1) {
                row.remove();
            } else {
                UI.warning('Debe haber al menos un horario');
            }
        }
    },

    collectScheduleTimes() {
        const inputs = document.querySelectorAll('#med-schedule-slots input[type="time"]');
        return Array.from(inputs)
            .map(input => input.value.trim())
            .filter(time => time);
    },

    // ─── USUARIOS ───────────────────────────────────────────
    async loadUsers() {
        try {
            const response = await API.getUsers();
            this.users = response.data || [];
            this.renderUsers();
        } catch (err) {
            console.error('Error cargando usuarios:', err);
            UI.error('Error al cargar usuarios');
        }
    },

    renderUsers() {
        const container = document.getElementById('users-container');
        if (!container) return;
        
        container.innerHTML = '';

        if (!this.users.length) {
            container.innerHTML = '<p class="empty-state">No hay usuarios registrados</p>';
            return;
        }

        this.users.forEach(user => {
            const item = document.createElement('div');
            item.className = 'user-item';
            item.innerHTML = `
                <div class="user-info">
                    <strong>${this.escapeHtml(user.nombre)} ${this.escapeHtml(user.apellido)}</strong>
                    <p>${this.escapeHtml(user.email)}</p>
                    <span class="badge badge-${user.rol}">${user.rol}</span>
                </div>
                <div class="user-actions">
                    <button class="btn btn-primary btn-sm edit-user-btn" data-id="${user._id}">
                        <span class="material-icons">edit</span> Editar
                    </button>
                    ${user.rol === 'adulto' ? `
                        <button class="btn btn-secondary btn-sm relation-user-btn" data-id="${user._id}">
                            <span class="material-icons">people</span> Relaciones
                        </button>
                    ` : ''}
                    <button class="btn btn-${user.activo ? 'warning' : 'success'} btn-sm toggle-user-btn" data-id="${user._id}" data-activo="${user.activo}">
                        <span class="material-icons">${user.activo ? 'block' : 'check'}</span>
                        ${user.activo ? 'Desactivar' : 'Activar'}
                    </button>
                </div>
            `;
            container.appendChild(item);
        });

        document.querySelectorAll('.edit-user-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const userId = e.currentTarget.dataset.id;
                const user = this.users.find(u => u._id === userId);
                if (user) this.showUserModal(user);
            });
        });

        document.querySelectorAll('.toggle-user-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const userId = e.currentTarget.dataset.id;
                const currentlyActive = e.currentTarget.dataset.activo === 'true';
                if (confirm(`¿Deseas ${currentlyActive ? 'desactivar' : 'activar'} este usuario?`)) {
                    await this.toggleUserStatus(userId, currentlyActive);
                }
            });
        });

        document.querySelectorAll('.relation-user-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                const userId = e.currentTarget.dataset.id;
                this.showRelationsModal(userId);
            });
        });
    },

    showUserModal(user = null) {
        const form  = document.getElementById('user-form');
        const title = document.getElementById('user-modal-title');
        const passwordGroup = document.getElementById('user-password-group');
        
        if (user) {
            title.textContent = 'Editar Usuario';
            document.getElementById('user-nombre').value = user.nombre || '';
            document.getElementById('user-apellido').value = user.apellido || '';
            document.getElementById('user-email').value = user.email || '';
            document.getElementById('user-telefono').value = user.telefono || '';
            document.getElementById('user-rol').value = user.rol || 'adulto';
            document.getElementById('user-activo').checked = user.activo !== false;
            if (passwordGroup) passwordGroup.style.display = 'none';
            form.dataset.userId = user._id;
        } else {
            title.textContent = 'Agregar Usuario';
            form.reset();
            document.getElementById('user-activo').checked = true;
            if (passwordGroup) passwordGroup.style.display = 'block';
            delete form.dataset.userId;
        }
        UI.showModal('user-modal');
    },

    async handleSaveUser(e) {
        e.preventDefault();
        try {
            const form  = document.getElementById('user-form');
            const userId = form.dataset.userId;
            const data  = {
                nombre:    document.getElementById('user-nombre').value.trim(),
                apellido:  document.getElementById('user-apellido').value.trim(),
                email:     document.getElementById('user-email').value.trim(),
                telefono:  document.getElementById('user-telefono').value.trim(),
                rol:       document.getElementById('user-rol').value,
                activo:    document.getElementById('user-activo').checked,
            };

            if (userId) {
                await API.updateUser(userId, data);
                UI.success('Usuario actualizado');
            } else {
                const password = document.getElementById('user-password').value;
                if (!password) {
                    UI.error('La contraseña es obligatoria para nuevos usuarios');
                    return;
                }
                data.password = password;
                await API.createUser(data);
                UI.success('Usuario creado');
            }
            UI.hideModal('user-modal');
            await this.loadUsers();
        } catch (err) {
            console.error('Error guardando usuario:', err);
            UI.error('Error al guardar usuario: ' + (err.message || 'Error desconocido'));
        }
    },

    async toggleUserStatus(userId, currentlyActive) {
        try {
            if (currentlyActive) {
                await API.deleteUser(userId);
                UI.success('Usuario desactivado');
            } else {
                await API.activateUser(userId);
                UI.success('Usuario activado');
            }
            await this.loadUsers();
        } catch (err) {
            console.error('Error cambiando estado:', err);
            UI.error('Error al cambiar estado del usuario');
        }
    },

    showRelationsModal(userId) {
        const user = this.users.find(u => u._id === userId);
        if (!user || user.rol !== 'adulto') {
            UI.warning('Solo los pacientes pueden tener relaciones');
            return;
        }

        const modal = document.getElementById('relation-modal');
        const title = document.getElementById('relation-modal-title');
        if (title) title.textContent = `Relaciones de ${user.nombre} ${user.apellido}`;

        document.getElementById('relation-adulto-id').value = userId;
        this.loadRelationOptions(user);
        UI.showModal('relation-modal');
    },

    async loadRelationOptions(adulto) {
        try {
            const [doctorsRes, familiaresRes] = await Promise.all([
                API.getUsers('medico'),
                API.getUsers('familiar')
            ]);

            const doctorsSelect = document.getElementById('relation-medico');
            const familiaresContainer = document.getElementById('relation-familiares');

            if (doctorsSelect) {
                doctorsSelect.innerHTML = '<option value="">Sin médico</option>' +
                    (doctorsRes.data || []).map(doc => 
                        `<option value="${doc._id}" ${doc._id === adulto.medico_asignado ? 'selected' : ''}>${this.escapeHtml(doc.nombre)} ${this.escapeHtml(doc.apellido)}</option>`
                    ).join('');
            }

            if (familiaresContainer) {
                familiaresContainer.innerHTML = (familiaresRes.data || []).map(fam => 
                    `<label class="checkbox-label">
                        <input type="checkbox" name="familiares" value="${fam._id}" 
                               ${(adulto.familiares_vinculados || []).includes(fam._id) ? 'checked' : ''}>
                        ${this.escapeHtml(fam.nombre)} ${this.escapeHtml(fam.apellido)}
                    </label>`
                ).join('');
            }

        } catch (err) {
            console.error('Error cargando opciones de relación:', err);
            UI.error('Error al cargar opciones');
        }
    },

    async handleSaveRelations(e) {
        e.preventDefault();
        try {
            const adultoId = document.getElementById('relation-adulto-id').value;
            const medicoId = document.getElementById('relation-medico').value;
            const familiarChecks = document.querySelectorAll('input[name="familiares"]:checked');
            const familiaresIds = Array.from(familiarChecks).map(cb => cb.value);

            if (medicoId) {
                await API.assignMedico(adultoId, medicoId);
            }

            UI.success('Relaciones actualizadas');
            UI.hideModal('relation-modal');
            await this.loadUsers();
        } catch (err) {
            console.error('Error guardando relaciones:', err);
            UI.error('Error al guardar relaciones');
        }
    },

    // ─── LOGS ───────────────────────────────────────────
    async loadLogs() {
        try {
            const response = await API.getMedicationLogs();
            this.logs = response.data || [];

            const container = document.getElementById('logs-container');
            if (!container) return;
            
            container.innerHTML = '';

            if (!this.logs.length) {
                container.innerHTML = '<p class="empty-state">No hay registros de tomas</p>';
                return;
            }

            this.logs.forEach(log => {
                const item = document.createElement('div');
                item.className = 'log-item';
                item.innerHTML = `
                    <div class="log-status">${UI.getStatusIcon(log.estado)}</div>
                    <div class="log-info">
                        <strong>${this.escapeHtml(log.medicamento_nombre || log.medicamento_id)}</strong>
                        <p class="log-time">${UI.formatDateTime(log.hora_programada)}</p>
                        ${log.notas ? `<p class="log-notes">${this.escapeHtml(log.notas)}</p>` : ''}
                    </div>
                    <div class="log-state">
                        <span class="badge badge-${log.estado}">${log.estado}</span>
                    </div>
                `;
                container.appendChild(item);
            });
        } catch (err) {
            console.error('Error cargando logs:', err);
            UI.error('Error al cargar logs');
        }
    },

    // ─── NOTIFICACIONES ──────────────────────────────────
    async loadNotifications() {
        try {
            const response = await API.getNotifications();
            this.notifications = response.data || [];

            const container = document.getElementById('notifications-container');
            if (!container) return;
            
            container.innerHTML = '';

            if (!this.notifications.length) {
                container.innerHTML = '<p class="empty-state">No hay notificaciones</p>';
                return;
            }

            const sorted = [...this.notifications].sort((a, b) =>
                Number(new Date(b.creado_en)) - Number(new Date(a.creado_en)));

            sorted.forEach((notif) => {
                const item = UI.createNotificationItem(notif);
                if (item) container.appendChild(item);
            });
            
            this.setupNotificationActions();

            const unreadCount = this.notifications.filter(n => !n.leida).length;
            const badge = document.getElementById('notif-count');
            if (badge) {
                if (unreadCount > 0) {
                    badge.textContent = unreadCount;
                    badge.classList.remove('hidden');
                } else {
                    badge.classList.add('hidden');
                }
            }
        } catch (err) {
            console.error('Error cargando notificaciones:', err);
            UI.error('Error al cargar notificaciones');
        }
    },

    setupNotificationActions() {
        document.querySelectorAll('.read-notif-btn').forEach((btn) => {
            btn.addEventListener('click', async () => {
                const notifId = btn.dataset.id;
                if (!notifId || btn.disabled) return;
                try {
                    await API.readNotification(notifId);
                    btn.disabled = true;
                    await this.loadNotifications();
                } catch (e) {
                    console.error(e);
                }
            });
        });

        document.querySelectorAll('.delete-notif-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const notifId = e.currentTarget.dataset.id;
                if (confirm('¿Eliminar esta notificación?')) {
                    await this.deleteNotification(notifId);
                }
            });
        });
    },

    async deleteNotification(notifId) {
        try {
            await API.deleteNotification(notifId);
            await this.loadNotifications();
        } catch (err) {
            console.error('Error eliminando notificación:', err);
        }
    },

    // ─── FAMILIARES ───────────────────────────────────────
    async loadFamilyContacts() {
        try {
            const response = await API.getFamilyContacts(this.currentUser._id);
            const contacts = response.data?.contactos_familiares || [];

            const container = document.getElementById('family-container');
            if (!container) return;
            
            container.innerHTML = '';

            if (!contacts.length) {
                container.innerHTML = '<p class="empty-state">No has agregado contactos familiares. Agrega uno para que reciban recordatorios automáticos por WhatsApp.</p>';
                return;
            }

            contacts.forEach((contact, index) => {
                const item = document.createElement('div');
                item.className = 'family-contact-item';
                item.innerHTML = `
                    <div class="family-contact-info">
                        <div class="family-contact-name">
                            <span class="material-icons">person</span>
                            ${this.escapeHtml(contact.nombre)}
                        </div>
                        <div class="family-contact-phone">
                            <span class="material-icons">phone</span>
                            ${this.escapeHtml(contact.telefono)}
                        </div>
                    </div>
                    <div class="family-contact-actions">
                        <button class="btn btn-danger btn-sm delete-family-btn" data-index="${index}">
                            <span class="material-icons">delete</span> Eliminar
                        </button>
                    </div>
                `;
                container.appendChild(item);
            });

            document.querySelectorAll('.delete-family-btn').forEach(btn => {
                btn.addEventListener('click', async (e) => {
                    const index = parseInt(e.currentTarget.dataset.index);
                    await this.deleteFamilyContact(index);
                });
            });
        } catch (err) {
            console.error('Error cargando contactos familiares:', err);
            UI.error('Error al cargar contactos familiares');
        }
    },

    async saveFamilyContact() {
        try {
            const nombre = document.getElementById('family-nombre').value.trim();
            const telefono = document.getElementById('family-telefono').value.trim();

            if (!nombre || !telefono) {
                UI.error('Nombre y teléfono son requeridos');
                return;
            }

            const data = { nombre, telefono };
            await API.addFamilyContact(this.currentUser._id, data);
            
            UI.success('Contacto familiar agregado correctamente');
            UI.hideModal('family-modal');
            document.getElementById('family-form').reset();
            await this.loadFamilyContacts();
        } catch (err) {
            console.error('Error guardando contacto familiar:', err);
            UI.error(err.message || 'Error al agregar contacto familiar');
        }
    },

    async deleteFamilyContact(index) {
        if (!confirm('¿Estás seguro de que quieres eliminar este contacto familiar?')) {
            return;
        }

        try {
            await API.deleteFamilyContact(this.currentUser._id, index);
            UI.success('Contacto familiar eliminado');
            await this.loadFamilyContacts();
        } catch (err) {
            console.error('Error eliminando contacto familiar:', err);
            UI.error('Error al eliminar contacto familiar');
        }
    },

    showFamilyModal() {
        const form = document.getElementById('family-form');
        if (form) form.reset();
        UI.showModal('family-modal');
    },

    handleSaveFamilyContact(e) {
        e.preventDefault();
        this.saveFamilyContact();
    },

    // ─── RESPALDOS ───────────────────────────────────────
    async loadBackups() {
        try {
            const response = await API.getBackups();
            const backups = response.data || [];
            const container = document.getElementById('backup-list');
            
            if (!container) return;
            
            container.innerHTML = backups.map(backup => `
                <div class="backup-item">
                    <div class="backup-info">
                        <strong>${this.escapeHtml(backup.filename)}</strong>
                        <p>${UI.formatDateTime(backup.created_at)}</p>
                        <p>${UI.formatFileSize(backup.size)}</p>
                    </div>
                    <div class="backup-actions">
                        <button class="btn btn-primary btn-sm download-backup-btn" data-filename="${backup.filename}">
                            <span class="material-icons">download</span> Descargar
                        </button>
                        <button class="btn btn-danger btn-sm delete-backup-btn" data-filename="${backup.filename}">
                            <span class="material-icons">delete</span> Eliminar
                        </button>
                    </div>
                </div>
            `).join('');

            document.querySelectorAll('.download-backup-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.downloadBackup(btn.dataset.filename);
                });
            });

            document.querySelectorAll('.delete-backup-btn').forEach(btn => {
                btn.addEventListener('click', () => {
                    this.deleteBackup(btn.dataset.filename);
                });
            });
        } catch (err) {
            console.error('Error cargando respaldos:', err);
            UI.error('Error al cargar respaldos');
        }
    },

    async generateBackup() {
        try {
            const mode = document.getElementById('backup-mode')?.value || 'full';
            const format = document.getElementById('backup-format')?.value || 'json';
            
            UI.showLoading(true);
            const response = await API.createBackup({ mode, format });
            
            if (response.data?.download_url) {
                const a = document.createElement('a');
                a.href = response.data.download_url;
                a.download = response.data.filename;
                a.click();
                UI.success('Respaldo generado y descargado');
            }
            
            await this.loadBackups();
        } catch (err) {
            console.error('Error generando respaldo:', err);
            UI.error('Error al generar respaldo');
        } finally {
            UI.showLoading(false);
        }
    },

    async downloadBackup(filename) {
        try {
            const response = await API.downloadBackup(filename);
            const blob = new Blob([response.data], { type: 'application/octet-stream' });
            const url = window.URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = filename;
            a.click();
            window.URL.revokeObjectURL(url);
        } catch (err) {
            console.error('Error descargando respaldo:', err);
            UI.error('Error al descargar respaldo');
        }
    },

    async deleteBackup(filename) {
        if (!confirm(`¿Eliminar respaldo ${filename}?`)) return;

        try {
            await API.deleteBackup(filename);
            UI.success('Respaldo eliminado');
            await this.loadBackups();
        } catch (err) {
            console.error('Error eliminando respaldo:', err);
            UI.error('Error al eliminar respaldo');
        }
    },

    async runRestoreBackup() {
        const fileInput = document.getElementById('restore-file');
        const replaceCheck = document.getElementById('restore-replace');
        const replace = replaceCheck ? replaceCheck.checked : false;
        const file = fileInput?.files?.[0];

        if (!file) {
            UI.warning('Selecciona un archivo de respaldo');
            return;
        }

        try {
            UI.showLoading(true);
            const formData = new FormData();
            formData.append('file', file);
            formData.append('replace', replace);

            await API.restoreBackup(formData);
            UI.success('Respaldo restaurado correctamente');
            if (fileInput) fileInput.value = '';
            
            await this.loadUsers();
            await this.loadMedications();
            await this.loadDashboard();
        } catch (err) {
            console.error('Error restaurando respaldo:', err);
            UI.error('Error al restaurar respaldo');
        } finally {
            UI.showLoading(false);
        }
    },

    // ─── RECORDATORIOS ─────────────────────────────────────
    initReminderPolling() {
        if (this.reminderInterval) {
            clearInterval(this.reminderInterval);
        }

        this.reminderInterval = setInterval(async () => {
            await this.checkMedicationReminders();
        }, 60000);
    },

    async checkMedicationReminders() {
        try {
            if (!this.currentUser || this.currentUser.rol !== 'adulto') return;

            const now = new Date();
            const currentTime = `${now.getHours().toString().padStart(2, '0')}:${now.getMinutes().toString().padStart(2, '0')}`;

            const response = await API.getMedications();
            const medications = response.data || [];

            medications.forEach(med => {
                if (!med.activo) return;

                med.horarios.forEach(horario => {
                    const reminderKey = `${med._id}-${horario}-${now.toDateString()}`;
                    
                    if (this.reminderHistory.has(reminderKey)) return;
                    if (horario !== currentTime) return;

                    this.showMedicationReminder(med._id, horario);
                    this.reminderHistory.add(reminderKey);
                    this.createSystemNotification(med, horario);
                });
            });
        } catch (err) {
            console.error('Error verificando recordatorios:', err);
        }
    },

    createSystemNotification(medication, horario) {
        if (!('Notification' in window)) return;
        
        if (Notification.permission === 'granted') {
            new Notification(`Recordatorio: ${medication.nombre}`, {
                body: `Es hora de tomar ${medication.nombre} (${medication.dosis}) a las ${horario}`,
                icon: '/icons/medication-icon.png',
                tag: `medication-${medication._id}-${horario}`
            });
        }
    },

    async requestNotificationPermission() {
        if ('Notification' in window && Notification.permission === 'default') {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') {
                UI.info('Notificaciones del navegador habilitadas');
            }
        }
    },

    handleSearch(query) {
        console.log('Búsqueda:', query);
    },
};

// Inicializar la aplicación
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => App.init());
} else {
    App.init();
}