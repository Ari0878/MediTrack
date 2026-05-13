const App = {
    // ─── ESTADO ───────────────────────────────────────────────
    currentUser: null,
    medications: [],
    familyContacts: [],
    snoozeTimeouts: new Map(),
    eventsConfigured: false,
    timeInterval: null,

    // ─── INICIALIZACIÓN ───────────────────────────────────────
    async init() {
        console.log('App.init() iniciando...');
        
        // Ocultar loading screen después de 5 segundos
        setTimeout(() => {
            const loadingScreen = document.getElementById('loading-screen');
            if (loadingScreen) {
                loadingScreen.classList.add('hidden');
            }
        }, 5000);
        
        // Verificar si hay token
        const token = localStorage.getItem('token');
        console.log('Token encontrado:', !!token);
        
        if (token) {
            // Asignar token al API antes de cualquier llamada
            API.token = token;
            console.log('Token asignado a API desde init:', API.token);
            
            try {
                // Cargar usuario
                await this.loadUser();
                
                // Iniciar aplicación
                this.start();
            } catch (userErr) {
                console.error('Error cargando usuario:', userErr);
                localStorage.removeItem('token');
                API.token = null;
                this.navigateTo('login');
            }
        } else {
            console.log('No hay token, navegando a login');
            this.navigateTo('login');
            // Configurar event listeners para el login
            this.setupEventListeners();
        }
        
        // Asegurar que loading screen se oculte
        const loadingScreen = document.getElementById('loading-screen');
        if (loadingScreen) {
            setTimeout(() => {
                loadingScreen.classList.add('hidden');
            }, 1000);
        }
    },

    async start() {
        console.log('Iniciando start()...');
        
        if (!this.eventsConfigured) {
            this.setupEventListeners();
            this.eventsConfigured = true;
        }
        
        try {
            await this.loadDashboard();
            await this.loadMedications();
            await this.loadNotifications();
            await this.requestNotificationPermission();
            console.log('start() completado exitosamente');
        } catch (err) {
            console.error('Error en start():', err);
        }
    },

    // ─── USUARIO ───────────────────────────────────────────────
    async loadUser() {
        try {
            const timeoutPromise = new Promise((_, reject) => {
                setTimeout(() => reject(new Error('Timeout cargando usuario')), 3000);
            });

            const response = await Promise.race([
                API.getCurrentUser(),
                timeoutPromise
            ]);
            
            this.currentUser = response.data;
            UI.applyRoleVisibility(this.currentUser?.rol);
        } catch (err) {
            console.error('Error cargando usuario:', err);
            throw err;
        }
    },

    async handleLogin(e) {
        e.preventDefault();
        try {
            const emailInput = document.getElementById('email');
            const passwordInput = document.getElementById('password');
            
            if (!emailInput || !passwordInput) {
                UI.error('Error: Formulario de login no encontrado');
                return;
            }

            const email = emailInput.value;
            const password = passwordInput.value;
            
            if (!email || !password) {
                UI.error('Por favor completa todos los campos');
                return;
            }
            
            UI.showLoading(true);
            
            console.log('Enviando login:', { email, password });
            
            const response = await API.login(email, password);
            console.log('Login response:', response);
            const { token, user } = response.data;
            
            localStorage.setItem('token', token);
            API.token = token;
            this.currentUser = user;
            console.log('Token asignado a API:', API.token);
            
            UI.applyRoleVisibility(user.rol);
            
            // Mostrar aplicación principal
            const loginPage = document.getElementById('login-page');
            const mainApp = document.getElementById('main-app');
            
            if (loginPage) loginPage.classList.add('hidden');
            if (mainApp) mainApp.classList.remove('hidden');
            
            // Ocultar todas las páginas
            document.querySelectorAll('.page').forEach(page => {
                page.classList.add('hidden');
            });
            
            // Mostrar dashboard
            const dashboardPage = document.getElementById('dashboard-page');
            if (dashboardPage) {
                dashboardPage.classList.remove('hidden');
                console.log('Dashboard page mostrada');
            }
            
            // Actualizar navegación activa
            document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
            const dashboardLink = document.querySelector('[data-page="dashboard"]');
            if (dashboardLink) dashboardLink.classList.add('active');
            
            UI.success('¡Bienvenido!');
            
            // Cargar datos
            await this.start();
            
        } catch (err) {
            console.error('Error en login:', err);
            UI.error('Credenciales incorrectas');
        } finally {
            UI.showLoading(false);
        }
    },

    async handleLogout() {
        try {
            await API.logout();
        } catch (err) {
            console.error('Error en logout:', err);
        } finally {
            localStorage.removeItem('token');
            API.token = null;
            this.currentUser = null;
            if (this.timeInterval) {
                clearInterval(this.timeInterval);
                this.timeInterval = null;
            }
            this.navigateTo('login');
        }
    },

    // ─── EVENT LISTENERS ───────────────────────────────────────
    setupEventListeners() {
        console.log('Configurando event listeners...');
        
        const loginForm = document.getElementById('login-form');
        if (loginForm) {
            loginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleLogin(e);
            });
        }
        
        document.getElementById('logout-btn')?.addEventListener('click', () => this.handleLogout());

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
                if (page === 'medications' && this.currentUser?.rol === 'admin') {
                    UI.warning('Los administradores gestionan medicamentos a través de la página de usuarios');
                    return;
                }
                this.navigateTo(page);
            });
        });

        const addMedBtn = document.getElementById('add-medication-btn');
        if (addMedBtn) {
            addMedBtn.addEventListener('click', () => {
                if (this.currentUser?.rol === 'admin') {
                    UI.warning('Los administradores gestionan medicamentos a través de la página de usuarios');
                    return;
                }
                this.showMedicationModal();
            });
        }
        
        document.getElementById('medication-form')?.addEventListener('submit', (e) => this.handleSaveMedication(e));
        document.getElementById('btn-add-schedule-slot')?.addEventListener('click', () => this.addScheduleSlotRow());
        document.getElementById('med-schedule-slots')?.addEventListener('click', (e) => {
            const btn = e.target.closest('.btn-remove-slot');
            if (btn) this.removeScheduleSlotRow(btn);
        });

        document.querySelector('#medication-modal')?.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('medication-modal');
            });
        });

        document.getElementById('add-user-btn')?.addEventListener('click', () => this.showUserModal());
        document.getElementById('user-form')?.addEventListener('submit', (e) => this.handleSaveUser(e));
        document.querySelector('#user-modal')?.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('user-modal');
            });
        });

        document.getElementById('add-family-btn')?.addEventListener('click', () => this.showFamilyModal());
        document.getElementById('family-form')?.addEventListener('submit', (e) => this.handleSaveFamilyContact(e));
        document.querySelector('#family-modal')?.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('family-modal');
            });
        });

        document.getElementById('relation-modal')?.querySelectorAll('.modal-close, .modal-close-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                UI.hideModal('relation-modal');
            });
        });

        document.getElementById('med-search')?.addEventListener('input', (e) => this.handleSearch(e.target.value));
        document.getElementById('log-date-filter')?.addEventListener('change', () => this.loadLogs());
        document.getElementById('log-status-filter')?.addEventListener('change', () => this.loadLogs());
    },

    // ─── NAVEGACIÓN ───────────────────────────────────────────────
    navigateTo(page) {
        console.log(`Navegando a: ${page}`);
        
        document.querySelectorAll('.page').forEach(p => p.classList.add('hidden'));
        
        const targetPage = document.getElementById(`${page}-page`);
        if (targetPage) {
            targetPage.classList.remove('hidden');
        } else {
            console.error(`No se encontró la página: ${page}-page`);
        }

        document.querySelectorAll('.nav-link').forEach(link => link.classList.remove('active'));
        document.querySelector(`[data-page="${page}"]`)?.classList.add('active');

        this.loadPageData(page);
    },

    async loadPageData(page) {
        console.log(`Cargando datos para página: ${page}`);
        try {
            switch(page) {
                case 'dashboard':
                    await this.loadDashboard();
                    break;
                case 'medications':
                    await this.loadMedications();
                    break;
                case 'users':
                    await this.loadUsers();
                    break;
                case 'family':
                    await this.loadFamilyContacts();
                    break;
                case 'logs':
                    await this.loadLogs();
                    break;
                case 'notifications':
                    await this.loadNotifications();
                    break;
                case 'reminders-test':
                    await this.loadRemindersTestPage();
                    break;
                case 'backups':
                    await this.loadBackupsPage();
                    break;
            }
        } catch (err) {
            console.error(`Error cargando página ${page}:`, err);
            UI.error('Error al cargar la página');
        }
    },

    // ─── DASHBOARD ───────────────────────────────────────────────
    async loadDashboard() {
        try {
            const dashboardPage = document.getElementById('dashboard-page');
            if (!dashboardPage || dashboardPage.classList.contains('hidden')) {
                console.log('Dashboard page no está visible, saltando carga');
                return;
            }
            
            if (this.currentUser) {
                const nameElement = document.getElementById('senior-name');
                if (nameElement) {
                    nameElement.textContent = this.currentUser.nombre || 'Usuario';
                }
            }

            if (this.currentUser?.rol === 'adulto') {
                this.updateCurrentTime();
                if (this.timeInterval) {
                    clearInterval(this.timeInterval);
                }
                this.timeInterval = setInterval(() => this.updateCurrentTime(), 1000);
                
                await this.loadTodayMedications();
                await this.loadDailyStats();
                this.showTutorialIfNeeded();
            } else {
                await this.loadTraditionalDashboard();
            }

        } catch (err) {
            console.error('Error cargando dashboard:', err);
            UI.error('Error al cargar dashboard');
        }
    },

    async loadTraditionalDashboard() {
        const statsResponse = await API.getGlobalStats();
        const stats = statsResponse.data || {};
        
        const statUsers = document.getElementById('stat-users');
        const statMedications = document.getElementById('stat-medications');
        const statCompleted = document.getElementById('stat-completed');
        const statPending = document.getElementById('stat-pending');
        
        if (statUsers) statUsers.textContent = stats.total_usuarios || 0;
        if (statMedications) statMedications.textContent = stats.total_medicamentos || 0;
        if (statCompleted) statCompleted.textContent = stats.tomas_hoy || 0;
        if (statPending) statPending.textContent = stats.pendientes_hoy || 0;

        if (this.currentUser?.rol === 'admin') {
            await this.loadUsers();
        }
    },

    updateCurrentTime() {
        const now = new Date();
        const timeString = now.toLocaleTimeString('es-MX', { 
            hour: '2-digit', 
            minute: '2-digit',
            hour12: false 
        });
        const timeElement = document.getElementById('current-time');
        if (timeElement) {
            timeElement.textContent = timeString;
        }
    },

    async loadTodayMedications() {
        try {
            const today = new Date().toISOString().split('T')[0];
            const response = await API.getMedications();
            const allMeds = response.data || [];
            
            const todayMeds = allMeds.filter(med => {
                if (!med.activo) return false;
                const startDate = new Date(med.fecha_inicio).toISOString().split('T')[0];
                const endDate = med.fecha_fin ? new Date(med.fecha_fin).toISOString().split('T')[0] : null;
                return startDate <= today && (!endDate || endDate >= today);
            });

            const container = document.getElementById('upcoming-medications-senior');
            if (!container) return;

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
                med.horarios.forEach(horario => {
                    const card = this.createMedicationCard(med, horario, currentTime);
                    container.appendChild(card);
                });
            });

        } catch (err) {
            console.error('Error cargando medicamentos de hoy:', err);
            const container = document.getElementById('upcoming-medications-senior');
            if (container) {
                container.innerHTML = '<p class="error-message">Error al cargar medicamentos</p>';
            }
        }
    },

    createMedicationCard(medication, horario, currentTime) {
        const card = document.createElement('div');
        const isPast = horario < currentTime;
        const isUrgent = this.isUrgent(horario, currentTime);

        card.className = `medicine-card-senior ${isUrgent ? 'urgent' : ''} ${isPast ? 'past' : ''}`;
        
        const canDelete = this.currentUser?.rol === 'adulto' || this.currentUser?.rol === 'admin' || this.currentUser?.rol === 'medico';
        
        card.innerHTML = `
            <div class="medicine-time-senior">
                <span class="material-icons">schedule</span>
                ${horario}
            </div>
            <div class="medicine-name-senior">${medication.nombre}</div>
            <div class="medicine-dose-senior">Dosis: ${medication.dosis}</div>
            <div class="medicine-actions-senior">
                ${!isPast ? `
                    <button class="btn-take-medicine" onclick="App.takeMedication('${medication._id}', '${horario}')">
                        <span class="material-icons">check</span>
                        Tomar ahora
                    </button>
                    <button class="btn-snooze-medicine" onclick="App.snoozeMedication('${medication._id}', '${horario}')">
                        <span class="material-icons">snooze</span>
                        Recordar en 10 min
                    </button>
                    <button class="btn-skip-medicine" onclick="App.skipMedication('${medication._id}', '${horario}')">
                        <span class="material-icons">close</span>
                        Omitir
                    </button>
                ` : `
                    <button class="btn-take-medicine disabled" disabled>
                        <span class="material-icons">schedule</span>
                        Ya pasó
                    </button>
                `}
                ${canDelete ? `
                    <button class="btn-delete-medicine" onclick="App.deleteMedicationFromCard('${medication._id}')" title="Eliminar medicamento">
                        <span class="material-icons">delete</span>
                    </button>
                ` : ''}
            </div>
        `;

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
            UI.error('Error al marcar medicamento como tomado');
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
            if (this.snoozeTimeouts && this.snoozeTimeouts.has(key)) {
                clearTimeout(this.snoozeTimeouts.get(key));
            }
            if (!this.snoozeTimeouts) {
                this.snoozeTimeouts = new Map();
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
            const completedElement = document.getElementById('completed-today');
            const pendingElement = document.getElementById('pending-today');
            
            if (!completedElement || !pendingElement) {
                console.warn('Elementos de estadísticas no encontrados, omitiendo actualización');
                return;
            }

            const today = new Date().toISOString().split('T')[0];
            const logsResponse = await API.getMedicationLogs({ date: today });
            const logs = logsResponse.data || [];

            const completed = logs.filter(log => log.estado === 'tomado').length;
            const pending = this.medications.reduce((total, med) => {
                return total + (med.horarios ? med.horarios.length : 0);
            }, 0) - completed;

            completedElement.textContent = completed;
            pendingElement.textContent = Math.max(0, pending);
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
            case 'tomado':
                return 'Marcado desde dashboard';
            case 'omitido':
                return 'Usuario omitió esta dosis';
            case 'retrasado':
                return 'Usuario pospuso la toma';
            case 'pendiente':
                return 'Recordatorio automático';
            default:
                return 'Sin notas';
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
            UI.warning('No tienes contactos familiares agregados');
        }
    },

    emergencyCall() {
        if (confirm('¿Llamar al número de emergencia 911?')) {
            window.location.href = 'tel:911';
        }
    },

    closeTutorial() {
        const tutorial = document.getElementById('senior-tutorial');
        if (tutorial) {
            tutorial.style.display = 'none';
        }
        localStorage.setItem('tutorial-shown', 'true');
    },

    showTutorialIfNeeded() {
        const tutorialShown = localStorage.getItem('tutorial-shown');
        if (!tutorialShown && this.currentUser?.rol === 'adulto') {
            setTimeout(() => {
                const tutorial = document.getElementById('senior-tutorial');
                if (tutorial) {
                    tutorial.style.display = 'flex';
                }
            }, 2000);
        }
    },

    async deleteMedication(medId) {
        if (this.currentUser?.rol === 'familiar') {
            UI.error('No tienes permisos para eliminar medicamentos');
            return;
        }
        
        if (!confirm('¿Estás seguro de eliminar este medicamento?')) return;

        try {
            UI.showLoading(true);
            await API.deleteMedication(medId);
            UI.success('Medicamento eliminado');
            await this.loadMedications();
            if (this.currentUser?.rol === 'adulto') {
                await this.loadTodayMedications();
            }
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

    async deleteMedicationFromCard(medId) {
        await this.deleteMedication(medId);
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
        if (!container) {
            console.error('Contenedor medications-container no encontrado');
            return;
        }
        
        container.innerHTML = '';

        if (!this.medications.length) {
            container.innerHTML = '<p class="empty-state">No hay medicamentos registrados</p>';
            return;
        }

        console.log('Renderizando medicamentos para rol:', this.currentUser?.rol);

        const canDelete = this.currentUser?.rol === 'admin' || this.currentUser?.rol === 'medico' || this.currentUser?.rol === 'adulto';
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

        document.querySelectorAll('.delete-med-btn').forEach(btn => {
            btn.addEventListener('click', async (e) => {
                const medId = e.currentTarget.dataset.id;
                if (confirm('¿Estás seguro de eliminar este medicamento?')) {
                    await this.deleteMedication(medId);
                }
            });
        });
    },

    showMedicationModal(medication = null) {
        const form = document.getElementById('medication-form');
        const title = document.getElementById('modal-title');
        const subtitle = document.getElementById('modal-subtitle');
        if (medication) {
            title.textContent = 'Editar medicina';
            if (subtitle) subtitle.textContent = 'Actualiza datos y cada horario con el selector';
            document.getElementById('med-name').value = medication.nombre;
            document.getElementById('med-form').value = medication.forma;
            document.getElementById('med-dose').value = medication.dosis;
            document.getElementById('med-frequency').value = medication.frecuencia;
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
        
        if (this.currentUser?.rol === 'admin') {
            UI.warning('Los administradores gestionan medicamentos a través de la página de usuarios');
            return;
        }
        
        try {
            const horarios = this.collectScheduleTimes();
            if (!horarios.length) {
                UI.warning('Agrega al menos un horario con el selector');
                return;
            }

            const form = document.getElementById('medication-form');
            const medId = form.dataset.medId;
            const data = {
                nombre: document.getElementById('med-name').value.trim(),
                forma: document.getElementById('med-form').value,
                dosis: document.getElementById('med-dose').value.trim(),
                frecuencia: document.getElementById('med-frequency').value,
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
            UI.error('Error al guardar medicamento');
        }
    },

    // ─── HORARIOS ─────────────────────────────────────────
    renderScheduleSlots(times = []) {
        const container = document.getElementById('med-schedule-slots');
        container.innerHTML = '';
        times.forEach(time => this.addScheduleSlotRow(time));
        if (!times.length) this.addScheduleSlotRow();
    },

    addScheduleSlotRow(time = '') {
        const container = document.getElementById('med-schedule-slots');
        const row = document.createElement('div');
        row.className = 'schedule-slot';
        row.innerHTML = `
            <input type="time" class="form-control schedule-time" value="${time}" required>
            <button type="button" class="btn btn-danger btn-sm btn-remove-slot">
                <span class="material-icons">remove</span>
            </button>
        `;
        container.appendChild(row);
    },

    removeScheduleSlotRow(btn) {
        btn.closest('.schedule-slot').remove();
    },

    collectScheduleTimes() {
        const times = Array.from(document.querySelectorAll('.schedule-time'))
            .map(input => input.value.trim())
            .filter(time => time);
        return [...new Set(times)];
    },

    // ─── USUARIOS ─────────────────────────────────────────────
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
                    <p>${user.email} - ${user.rol}</p>
                    <span class="badge badge-${user.activo ? 'success' : 'danger'}">
                        ${user.activo ? 'Activo' : 'Inactivo'}
                    </span>
                </div>
                <div class="user-actions">
                    <button class="btn btn-primary btn-sm" onclick="App.showUserModal('${user._id}')">
                        <span class="material-icons">edit</span>
                    </button>
                    <button class="btn btn-danger btn-sm" onclick="App.deleteUser('${user._id}')">
                        <span class="material-icons">delete</span>
                    </button>
                </div>
            `;
            container.appendChild(item);
        });
    },

    showUserModal(userId = null) {
        const form = document.getElementById('user-form');
        const title = document.getElementById('user-modal-title');
        const email = document.getElementById('user-email');
        const passwordGroup = document.getElementById('user-password-group');
        const passwordInput = document.getElementById('user-password');
        const rolSelect = document.getElementById('user-rol');
        
        if (userId) {
            const user = this.users.find(u => u._id === userId);
            if (!user) return;
            
            title.textContent = 'Editar Usuario';
            form.dataset.userId = userId;
            document.getElementById('user-name').value = user.nombre;
            document.getElementById('user-lastname').value = user.apellido;
            email.value = user.email;
            document.getElementById('user-phone').value = user.telefono || '';
            rolSelect.value = user.rol;
            passwordGroup.classList.add('hidden');
            passwordInput.removeAttribute('required');
            this.updateUserFormVisibility(user.rol, user.pacientes_vinculados, user.medicos_vinculados, user.familiares_vinculados);
        } else {
            title.textContent = 'Nuevo Usuario';
            form.reset();
            delete form.dataset.userId;
            passwordGroup.classList.remove('hidden');
            passwordInput.setAttribute('required', 'required');
            this.updateUserFormVisibility('paciente');
        }
        UI.showModal('user-modal');
    },

    updateUserFormVisibility(rol, pacientes = [], medicos = [], familiares = []) {
        const pacienteGroup = document.getElementById('user-paciente-group');
        const medicoGroup = document.getElementById('user-medico-group');
        const familiarGroup = document.getElementById('user-familiar-group');

        if (pacienteGroup) pacienteGroup.style.display = rol === 'medico' || rol === 'familiar' ? 'block' : 'none';
        if (medicoGroup) medicoGroup.style.display = rol === 'paciente' || rol === 'familiar' ? 'block' : 'none';
        if (familiarGroup) familiarGroup.style.display = rol === 'paciente' || rol === 'medico' ? 'block' : 'none';

        if (rol === 'medico' || rol === 'familiar') {
            this.loadUserOptions('paciente', pacientes);
        }
        if (rol === 'paciente' || rol === 'familiar') {
            this.loadUserOptions('medico', medicos);
        }
        if (rol === 'paciente' || rol === 'medico') {
            this.loadUserOptions('familiar', familiares);
        }
    },

    async loadUserOptions(type, selectedIds = []) {
        const select = document.getElementById(`user-${type}`);
        if (!select) return;

        try {
            const response = await API.getUsers();
            const users = response.data || [];
            
            select.innerHTML = '<option value="">Seleccionar...</option>';
            
            users.filter(user => user.rol === type).forEach(user => {
                const option = document.createElement('option');
                option.value = user._id;
                option.textContent = `${user.nombre} ${user.apellido}`;
                option.selected = selectedIds.includes(user._id);
                select.appendChild(option);
            });
        } catch (err) {
            console.error(`Error cargando options de ${type}:`, err);
        }
    },

    async handleSaveUser(e) {
        e.preventDefault();
        try {
            const form = document.getElementById('user-form');
            const userId = form.dataset.userId;
            const data = {
                nombre: document.getElementById('user-name').value.trim(),
                apellido: document.getElementById('user-lastname').value.trim(),
                email: document.getElementById('user-email').value.trim(),
                telefono: document.getElementById('user-phone').value.trim(),
                rol: document.getElementById('user-rol').value,
                password: document.getElementById('user-password').value,
                pacientes_vinculados: this.getSelectedUsers('paciente'),
                medicos_vinculados: this.getSelectedUsers('medico'),
                familiares_vinculados: this.getSelectedUsers('familiar')
            };

            if (userId) {
                await API.updateUser(userId, data);
                UI.success('Usuario actualizado');
            } else {
                await API.createUser(data);
                UI.success('Usuario creado');
            }

            UI.hideModal('user-modal');
            await this.loadUsers();
        } catch (err) {
            console.error('Error guardando usuario:', err);
            UI.error('Error al guardar usuario');
        }
    },

    getSelectedUsers(type) {
        const select = document.getElementById(`user-${type}`);
        if (!select) return [];
        
        return Array.from(select.selectedOptions).map(option => option.value);
    },

    async deleteUser(userId) {
        if (!confirm('¿Estás seguro de eliminar este usuario?')) return;

        try {
            await API.deleteUser(userId);
            UI.success('Usuario eliminado');
            await this.loadUsers();
        } catch (err) {
            console.error('Error eliminando usuario:', err);
            UI.error('Error al eliminar usuario');
        }
    },

    // ─── FAMILIARES ─────────────────────────────────────────────
    async loadFamilyContacts() {
        try {
            if (!this.currentUser || this.currentUser.rol !== 'adulto') {
                const container = document.getElementById('family-container');
                if (container) {
                    container.innerHTML = '<p class="empty-state">Esta sección es solo para adultos mayores</p>';
                }
                return;
            }

            const response = await API.getFamilyContacts(this.currentUser._id);
            this.familyContacts = response.data || [];
            this.renderFamilyContacts();
        } catch (err) {
            console.error('Error cargando contactos familiares:', err);
            UI.error('Error al cargar contactos familiares');
        }
    },

    renderFamilyContacts() {
        const container = document.getElementById('family-container');
        if (!container) return;
        
        container.innerHTML = '';

        if (!this.familyContacts.length) {
            container.innerHTML = '<p class="empty-state">No tienes contactos familiares agregados</p>';
            return;
        }

        this.familyContacts.forEach(contact => {
            const item = document.createElement('div');
            item.className = 'family-contact-item';
            item.innerHTML = `
                <div class="family-info">
                    <strong>${this.escapeHtml(contact.nombre)}</strong>
                    <p>${this.escapeHtml(contact.telefono)}</p>
                </div>
                <div class="family-actions">
                    <button class="btn btn-danger btn-sm" onclick="App.deleteFamilyContact('${contact._id}')">
                        <span class="material-icons">delete</span>
                    </button>
                </div>
            `;
            container.appendChild(item);
        });
    },

    showFamilyModal() {
        const form = document.getElementById('family-form');
        form.reset();
        delete form.dataset.contactId;
        UI.showModal('family-modal');
    },

    async handleSaveFamilyContact(e) {
        e.preventDefault();
        try {
            const form = document.getElementById('family-form');
            const contactId = form.dataset.contactId;
            const data = {
                nombre: document.getElementById('family-name').value.trim(),
                telefono: document.getElementById('family-phone').value.trim()
            };

            if (contactId) {
                await API.updateFamilyContact(this.currentUser._id, contactId, data);
                UI.success('Contacto actualizado');
            } else {
                await API.addFamilyContact(this.currentUser._id, data);
                UI.success('Contacto agregado');
            }

            UI.hideModal('family-modal');
            await this.loadFamilyContacts();
        } catch (err) {
            console.error('Error guardando contacto familiar:', err);
            UI.error('Error al guardar contacto familiar');
        }
    },

    async deleteFamilyContact(contactId) {
        if (!confirm('¿Estás seguro de eliminar este contacto?')) return;

        try {
            await API.deleteFamilyContact(this.currentUser._id, contactId);
            UI.success('Contacto eliminado');
            await this.loadFamilyContacts();
        } catch (err) {
            console.error('Error eliminando contacto:', err);
            UI.error('Error al eliminar contacto');
        }
    },

    // ─── LOGS ─────────────────────────────────────────────
    async loadLogs() {
        try {
            const dateFilter = document.getElementById('log-date-filter')?.value;
            const statusFilter = document.getElementById('log-status-filter')?.value;
            
            const params = {};
            if (dateFilter) params.date = dateFilter;
            if (statusFilter) params.estado = statusFilter;

            const response = await API.getMedicationLogs(params);
            this.logs = response.data || [];
            this.renderLogs();
        } catch (err) {
            console.error('Error cargando logs:', err);
            UI.error('Error al cargar logs');
        }
    },

    renderLogs() {
        const container = document.getElementById('logs-container');
        if (!container) return;
        
        container.innerHTML = '';

        if (!this.logs.length) {
            container.innerHTML = '<p class="empty-state">No hay registros</p>';
            return;
        }

        this.logs.forEach(log => {
            const item = document.createElement('div');
            item.className = 'log-item';
            item.innerHTML = `
                <div class="log-info">
                    <strong>${this.escapeHtml(log.medicamento_nombre)}</strong>
                    <p>${log.hora_programada} - ${log.estado}</p>
                    <small>${new Date(log.created_at).toLocaleString()}</small>
                </div>
            `;
            container.appendChild(item);
        });
    },

    // ─── NOTIFICACIONES ─────────────────────────────────────
    async loadNotifications() {
        try {
            const response = await API.getNotifications();
            this.notifications = response.data || [];
            this.renderNotifications();
        } catch (err) {
            console.error('Error cargando notificaciones:', err);
            UI.error('Error al cargar notificaciones');
        }
    },

    renderNotifications() {
        const container = document.getElementById('notifications-container');
        if (!container) return;
        
        container.innerHTML = '';

        if (!this.notifications.length) {
            container.innerHTML = '<p class="empty-state">No hay notificaciones</p>';
            return;
        }

        this.notifications.forEach(notif => {
            const item = document.createElement('div');
            item.className = 'notification-item';
            item.innerHTML = `
                <div class="notification-info">
                    <strong>${this.escapeHtml(notif.titulo)}</strong>
                    <p>${this.escapeHtml(notif.mensaje)}</p>
                    <small>${new Date(notif.created_at).toLocaleString()}</small>
                </div>
            `;
            container.appendChild(item);
        });
    },

    // ─── TEST DE RECORDATORIOS ─────────────────────────────
    async loadRemindersTestPage() {
        const container = document.getElementById('reminders-test-container');
        if (!container) return;

        container.innerHTML = `
            <div class="test-section">
                <h3>Probar Recordatorios</h3>
                <div class="test-controls">
                    <button class="btn btn-primary" onclick="App.testReminderSound()">
                        <span class="material-icons">volume_up</span>
                        Probar Sonido
                    </button>
                    <button class="btn btn-success" onclick="App.testNotification()">
                        <span class="material-icons">notifications</span>
                        Probar Notificación
                    </button>
                    <button class="btn btn-warning" onclick="App.testWhatsAppReminder()">
                        <span class="material-icons">message</span>
                        Probar WhatsApp
                    </button>
                </div>
                <div id="test-results"></div>
            </div>
        `;
    },

    testReminderSound() {
        this.playReminderSound();
        UI.info('🔊 Sonido de recordatorio probado');
    },

    async testNotification() {
        if ('Notification' in window && Notification.permission === 'granted') {
            new Notification('MediTrack - Prueba', {
                body: 'Este es un recordatorio de prueba',
                icon: '/favicon.ico'
            });
            UI.info('🔔 Notificación enviada');
        } else {
            UI.warning('No tienes permisos para notificaciones');
        }
    },

    async testWhatsAppReminder() {
        try {
            const response = await API.post('/test/whatsapp', {
                message: 'Este es un recordatorio de prueba desde MediTrack'
            });
            UI.success('✅ WhatsApp de prueba enviado');
        } catch (err) {
            console.error('Error probando WhatsApp:', err);
            UI.error('❌ Error al enviar WhatsApp de prueba');
        }
    },

    // ─── RESPALDOS ─────────────────────────────────────────────
    async loadBackupsPage() {
        const container = document.getElementById('backups-container');
        if (!container) return;

        container.innerHTML = `
            <div class="backup-section">
                <h3>Gestión de Respaldos</h3>
                <div class="backup-controls">
                    <button class="btn btn-primary" onclick="App.createBackup()">
                        <span class="material-icons">backup</span>
                        Crear Respaldo
                    </button>
                    <button class="btn btn-success" onclick="App.listBackups()">
                        <span class="material-icons">list</span>
                        Ver Respaldos
                    </button>
                </div>
                <div id="backup-results"></div>
            </div>
        `;
    },

    async createBackup() {
        try {
            UI.showLoading(true);
            const response = await API.post('/backups');
            UI.success('✅ Respaldo creado exitosamente');
            await this.listBackups();
        } catch (err) {
            console.error('Error creando respaldo:', err);
            UI.error('❌ Error al crear respaldo');
        } finally {
            UI.showLoading(false);
        }
    },

    async listBackups() {
        try {
            const response = await API.get('/backups');
            const backups = response.data || [];
            
            const resultsContainer = document.getElementById('backup-results');
            if (resultsContainer) {
                if (backups.length === 0) {
                    resultsContainer.innerHTML = '<p class="empty-state">No hay respaldos disponibles</p>';
                } else {
                    resultsContainer.innerHTML = backups.map(backup => `
                        <div class="backup-item">
                            <span>${backup.filename}</span>
                            <span>${new Date(backup.created_at).toLocaleString()}</span>
                            <span>${backup.size}</span>
                            <button class="btn btn-sm" onclick="App.downloadBackup('${backup.filename}')">
                                <span class="material-icons">download</span>
                            </button>
                        </div>
                    `).join('');
                }
            }
        } catch (err) {
            console.error('Error listando respaldos:', err);
            UI.error('Error al listar respaldos');
        }
    },

    async downloadBackup(filename) {
        try {
            window.open(`/api/v1/backups/download/${filename}`, '_blank');
        } catch (err) {
            console.error('Error descargando respaldo:', err);
            UI.error('Error al descargar respaldo');
        }
    },

    // ─── BÚSQUEDA ─────────────────────────────────────
    handleSearch(query) {
        console.log('Búsqueda:', query);
    },

    // ─── UTILIDADES ─────────────────────────────────────
    escapeHtml(str) {
        if (!str) return '';
        return str
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;')
            .replace(/'/g, '&#039;');
    },

    async requestNotificationPermission() {
        if ('Notification' in window && Notification.permission === 'default') {
            const permission = await Notification.requestPermission();
            if (permission === 'granted') {
                UI.info('Notificaciones del navegador habilitadas');
            }
        }
    }
};

// Inicializar la aplicación
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => App.init());
} else {
    App.init();
}