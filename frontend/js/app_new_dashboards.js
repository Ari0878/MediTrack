// ─── APLICACIÓN MEDITRACK - DASHBOARDS REDISEÑADOS ────────────────────────

class App {
    constructor() {
        this.currentUser = null;
        this.init();
    }

    async init() {
        console.log('🚀 Iniciando aplicación...');
        
        // Ocultar pantalla de carga inmediatamente
        this.hideLoadingScreen();
        
        await this.checkAuth();
        this.setupEventListeners();
    }

    hideLoadingScreen() {
        const loadingScreen = document.getElementById('loading-screen');
        if (loadingScreen) {
            loadingScreen.style.display = 'none';
            console.log('✅ Pantalla de carga oculta');
        }
    }

    setupEventListeners() {
        // Login form
        const loginForm = document.getElementById('login-form');
        if (loginForm) {
            loginForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.handleLogin();
            });
        }

        // Logout button
        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => {
                this.handleLogout();
            });
        }
    }

    async checkAuth() {
        console.log('Verificando autenticación...');
        const token = localStorage.getItem('token');
        
        if (!token) {
            console.log('No hay token, mostrando login');
            this.showLogin();
            return;
        }

        try {
            // Verificar si el token es válido usando datos guardados
            const userData = localStorage.getItem('userData');
            console.log('Datos de usuario en localStorage:', userData);
            
            if (userData) {
                this.currentUser = JSON.parse(userData);
                console.log('Usuario autenticado:', this.currentUser);
                console.log('Rol del usuario:', this.currentUser.rol);
                console.log('Email del usuario:', this.currentUser.email);
                this.showDashboard();
            } else {
                console.log('No hay datos de usuario, mostrando login');
                localStorage.removeItem('token');
                this.showLogin();
            }
        } catch (error) {
            console.error('Error en autenticación:', error);
            localStorage.removeItem('token');
            localStorage.removeItem('userData');
            this.showLogin();
        }
    }

    showLogin() {
        const loginPage = document.getElementById('login-page');
        const mainApp = document.getElementById('main-app');
        const dashboardPage = document.getElementById('dashboard-page');
        
        if (loginPage) loginPage.classList.remove('hidden');
        if (mainApp) mainApp.classList.add('hidden');
        if (dashboardPage) dashboardPage.classList.add('hidden');
    }

    showDashboard() {
        const loginPage = document.getElementById('login-page');
        const mainApp = document.getElementById('main-app');
        const dashboardPage = document.getElementById('dashboard-page');
        
        if (loginPage) loginPage.classList.add('hidden');
        if (mainApp) mainApp.classList.remove('hidden');
        if (dashboardPage) dashboardPage.classList.remove('hidden');
        
        this.loadDashboard();
    }

    async handleLogin() {
        const email = document.getElementById('email')?.value;
        const password = document.getElementById('password')?.value;

        if (!email || !password) {
            UI.error('Por favor completa todos los campos');
            return;
        }

        try {
            // Simular login exitoso con mejor detección de roles
            console.log('Email del usuario:', email);
            const isAdmin = email.includes('admin') || email.includes('administrador') || email === 'root@system.com';
            console.log('Es admin:', isAdmin);
            
            const mockResponse = {
                data: {
                    token: 'mock_token_' + Date.now(),
                    usuario: {
                        nombre: email.split('@')[0].charAt(0).toUpperCase() + email.split('@')[0].slice(1),
                        email: email,
                        rol: isAdmin ? 'admin' : 'adulto'
                    }
                }
            };
            
            console.log('Respuesta mock:', mockResponse);
            console.log('Rol asignado:', mockResponse.data.usuario.rol);

            localStorage.setItem('token', mockResponse.data.token);
            localStorage.setItem('userData', JSON.stringify(mockResponse.data.usuario));
            this.currentUser = mockResponse.data.usuario;
            
            UI.success('¡Login exitoso!');
            this.showDashboard();
        } catch (error) {
            console.error('Error en login:', error);
            UI.error('Error al iniciar sesión');
        }
    }

    handleLogout() {
        localStorage.removeItem('token');
        localStorage.removeItem('userData');
        this.currentUser = null;
        this.showLogin();
        UI.success('Sesión cerrada');
    }

    async loadDashboard() {
        console.log('Cargando dashboard...');
        console.log('Usuario:', this.currentUser?.nombre, 'Rol:', this.currentUser?.rol);

        try {
            if (this.currentUser?.rol === 'admin') {
                await this.loadAdminDashboard();
            } else {
                await this.loadSeniorDashboard();
            }
        } catch (error) {
            console.error('Error cargando dashboard:', error);
            UI.error('Error al cargar dashboard');
        }
    }

    // ─── DASHBOARD ADULTO MAYOR ─────────────────────────────────
    async loadSeniorDashboard() {
        console.log('Cargando dashboard para adulto mayor...');
        
        const container = document.getElementById('dashboard-page');
        if (!container) return;

        container.innerHTML = `
            <div class="senior-dashboard">
                <div class="dashboard-header user-header">
                    <div class="user-info-banner">
                        <div class="user-avatar">
                            <span class="material-icons">person</span>
                        </div>
                        <div class="user-details">
                            <h2><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">medication</span>Mis Medicamentos</h2>
                            <div class="user-role-badge"><span class="material-icons" style="font-size: 16px; vertical-align: middle; margin-right: 4px;">person</span>Usuario Regular</div>
                            <p class="user-email">${this.currentUser?.email}</p>
                        </div>
                    </div>
                    <div class="dashboard-title-section">
                        <h2><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">medication</span>Mis Medicamentos</h2>
                        <p class="subtitle">Gestiona tus medicamentos del día</p>
                    </div>
                </div>

                <div class="medications-grid">
                    ${this.getSeniorMedications().map(med => `
                        <div class="medication-card ${med.estado}" data-med-id="${med._id}">
                            <div class="medication-header">
                                <div class="medication-image">
                                    <span class="medication-emoji">${med.imagen}</span>
                                </div>
                                <div class="medication-info">
                                    <h3>${med.nombre}</h3>
                                    <span class="medication-time">${med.hora}</span>
                                </div>
                                <div class="medication-status ${med.estado}">
                                    <span class="status-indicator"></span>
                                    <span class="status-text">${this.getStatusText(med.estado)}</span>
                                </div>
                            </div>
                            
                            <div class="medication-details">
                                <div class="detail-row">
                                    <span class="detail-label">Dosis:</span>
                                    <span class="detail-value">${med.dosis}</span>
                                </div>
                                <div class="detail-row">
                                    <span class="detail-label">Frecuencia:</span>
                                    <span class="detail-value">${med.frecuencia}</span>
                                </div>
                                <div class="detail-row">
                                    <span class="detail-label">Instrucciones:</span>
                                    <span class="detail-value">${med.instrucciones}</span>
                                </div>
                            </div>
                            
                            <div class="medication-actions">
                                <button class="btn btn-success" onclick="app.takeMedication('${med._id}')" ${med.estado !== 'pendiente' ? 'disabled' : ''}>
                                    <span class="material-icons">check_circle</span>
                                    <span>Ya me lo tomé</span>
                                </button>
                                <button class="btn btn-warning" onclick="app.snoozeMedication('${med._id}')" ${med.estado !== 'pendiente' ? 'disabled' : ''}>
                                    <span class="material-icons">snooze</span>
                                    <span>Posponer</span>
                                </button>
                                <button class="btn btn-danger" onclick="app.skipMedication('${med._id}')" ${med.estado !== 'pendiente' ? 'disabled' : ''}>
                                    <span class="material-icons">close</span>
                                    <span>Omitir</span>
                                </button>
                            </div>
                        </div>
                    `).join('')}
                </div>
                
                <div class="senior-summary">
                    <div class="summary-card">
                        <h3><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">bar_chart</span>Resumen del día</h3>
                        <div class="summary-stats">
                            <div class="stat-item">
                                <span class="stat-number" id="tomadosCount">0</span>
                                <span class="stat-label">Tomados</span>
                            </div>
                            <div class="stat-item">
                                <span class="stat-number" id="pendientesCount">3</span>
                                <span class="stat-label">Pendientes</span>
                            </div>
                            <div class="stat-item">
                                <span class="stat-number" id="omitidosCount">0</span>
                                <span class="stat-label">Omitidos</span>
                            </div>
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.updateSeniorStats();
        console.log('✅ Dashboard para adulto mayor cargado');
    }

    getSeniorMedications() {
        return [
            {
                _id: '1',
                nombre: 'Paracetamol',
                dosis: '500mg',
                hora: '08:00',
                frecuencia: 'Cada 8 horas',
                instrucciones: 'Tomar con agua',
                estado: 'pendiente',
                imagen: '<span class="material-icons">medication</span>'
            },
            {
                _id: '2',
                nombre: 'Ibuprofeno',
                dosis: '400mg',
                hora: '14:00',
                frecuencia: 'Cada 6 horas',
                instrucciones: 'Tomar después de comer',
                estado: 'pendiente',
                imagen: '<span class="material-icons">vaccines</span>'
            },
            {
                _id: '3',
                nombre: 'Vitamina D',
                dosis: '1000UI',
                hora: '20:00',
                frecuencia: 'Una vez al día',
                instrucciones: 'Tomar con leche',
                estado: 'pendiente',
                imagen: '<span class="material-icons">wb_sunny</span>'
            }
        ];
    }

    getStatusText(estado) {
        switch(estado) {
            case 'pendiente': return 'Pendiente';
            case 'tomado': return 'Tomado';
            case 'omitido': return 'Omitido';
            default: return 'Desconocido';
        }
    }

    updateSeniorStats() {
        const medications = document.querySelectorAll('.medication-card');
        const tomados = document.querySelectorAll('.medication-card.tomado').length;
        const pendientes = document.querySelectorAll('.medication-card.pendiente').length;
        const omitidos = document.querySelectorAll('.medication-card.omitido').length;

        document.getElementById('tomadosCount').textContent = tomados;
        document.getElementById('pendientesCount').textContent = pendientes;
        document.getElementById('omitidosCount').textContent = omitidos;
    }

    takeMedication(medId) {
        const card = document.querySelector(`[data-med-id="${medId}"]`);
        if (card) {
            card.classList.remove('pendiente', 'omitido');
            card.classList.add('tomado');
            
            const statusEl = card.querySelector('.medication-status');
            statusEl.className = 'medication-status tomado';
            statusEl.innerHTML = '<span class="status-indicator"></span><span class="status-text">Tomado</span>';
            
            // Deshabilitar botones
            const buttons = card.querySelectorAll('.medication-actions button');
            buttons.forEach(btn => btn.disabled = true);
            
            this.updateSeniorStats();
            UI.success('¡Medicamento marcado como tomado!');
        }
    }

    snoozeMedication(medId) {
        const card = document.querySelector(`[data-med-id="${medId}"]`);
        if (card) {
            const timeEl = card.querySelector('.medication-time');
            const currentTime = timeEl.textContent;
            const [hours, minutes] = currentTime.split(':').map(Number);
            const newTime = new Date();
            newTime.setHours(hours + 1, minutes);
            timeEl.textContent = newTime.toTimeString().slice(0, 5);
            
            UI.warning('Medicamento pospuesto 1 hora');
        }
    }

    skipMedication(medId) {
        const card = document.querySelector(`[data-med-id="${medId}"]`);
        if (card) {
            card.classList.remove('pendiente', 'tomado');
            card.classList.add('omitido');
            
            const statusEl = card.querySelector('.medication-status');
            statusEl.className = 'medication-status omitido';
            statusEl.innerHTML = '<span class="status-indicator"></span><span class="status-text">Omitido</span>';
            
            // Deshabilitar botones
            const buttons = card.querySelectorAll('.medication-actions button');
            buttons.forEach(btn => btn.disabled = true);
            
            this.updateSeniorStats();
            UI.warning('Medicamento omitido');
        }
    }

    // ─── DASHBOARD ADMIN ───────────────────────────────────────
    async loadAdminDashboard() {
        console.log('Cargando dashboard admin...');
        
        const container = document.getElementById('dashboard-page');
        if (!container) return;

        container.innerHTML = `
            <div class="admin-dashboard">
                <div class="dashboard-header admin-header">
                    <div class="user-info-banner">
                        <div class="user-avatar admin-avatar">
                            <span class="material-icons user-icon">admin_panel_settings</span>
                        </div>
                        <div class="user-details">
                            <h1 class="user-name">${this.currentUser?.nombre || 'Administrador'}</h1>
                            <span class="user-role-badge admin-role"><span class="material-icons" style="font-size: 16px; vertical-align: middle; margin-right: 4px;">admin_panel_settings</span>Administrador</span>
                            <p class="user-email">${this.currentUser?.email || 'admin@email.com'}</p>
                        </div>
                    </div>
                    <div class="dashboard-title-section">
                        <h2><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">dashboard</span>Panel de Control</h2>
                        <p class="subtitle">Gestión completa del sistema</p>
                    </div>
                </div>

                <!-- Estadísticas Generales -->
                <div class="admin-stats-grid">
                    <div class="stat-card primary">
                        <div class="stat-icon">
                            <span class="material-icons">person</span>
                        </div>
                        <div class="stat-content">
                            <h3 class="stat-number">24</h3>
                            <p class="stat-label">Usuarios Totales</p>
                        </div>
                    </div>
                    
                    <div class="stat-card success">
                        <div class="stat-icon">
                            <span class="material-icons">medication</span>
                        </div>
                        <div class="stat-content">
                            <h3 class="stat-number">156</h3>
                            <p class="stat-label">Medicamentos Activos</p>
                        </div>
                    </div>
                    
                    <div class="stat-card warning">
                        <div class="stat-icon">
                            <span class="material-icons">elderly</span>
                        </div>
                        <div class="stat-content">
                            <h3 class="stat-number">18</h3>
                            <p class="stat-label">Adultos Mayores</p>
                        </div>
                    </div>
                    
                    <div class="stat-card info">
                        <div class="stat-icon">
                            <span class="material-icons">check_circle</span>
                        </div>
                        <div class="stat-content">
                            <h3 class="stat-number">89%</h3>
                            <p class="stat-label">Cumplimiento</p>
                        </div>
                    </div>
                </div>

                <!-- Gráficos -->
                <div class="admin-charts-section">
                    <div class="chart-container">
                        <h3><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">trending_up</span>Tendencia de Cumplimiento</h3>
                        <canvas id="complianceChart" width="400" height="200"></canvas>
                    </div>
                    
                    <div class="chart-container">
                        <h3><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">bar_chart</span>Distribución por Edad</h3>
                        <canvas id="ageChart" width="400" height="200"></canvas>
                    </div>
                </div>

                <!-- Gestión de Usuarios -->
                <div class="admin-users-section">
                    <div class="section-header">
                        <h3><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">people</span>Gestión de Usuarios</h3>
                        <button class="btn btn-primary" onclick="app.addNewUser()">
                            <span class="material-icons">add</span>
                            Nuevo Usuario
                        </button>
                    </div>
                    
                    <div class="users-table-container">
                        <table class="users-table">
                            <thead>
                                <tr>
                                    <th>Nombre</th>
                                    <th>Email</th>
                                    <th>Rol</th>
                                    <th>Medicamentos</th>
                                    <th>Cumplimiento</th>
                                    <th>Estado</th>
                                    <th>Acciones</th>
                                </tr>
                            </thead>
                            <tbody>
                                ${this.getUsersData().map(user => `
                                    <tr>
                                        <td>${user.nombre}</td>
                                        <td>${user.email}</td>
                                        <td><span class="badge badge-${user.rol}">${user.rol}</span></td>
                                        <td>${user.medicamentos}</td>
                                        <td>
                                            <div class="progress-bar">
                                                <div class="progress-fill" style="width: ${user.cumplimiento}%"></div>
                                                <span class="progress-text">${user.cumplimiento}%</span>
                                            </div>
                                        </td>
                                        <td><span class="status-indicator ${user.estado}"></span></td>
                                        <td>
                                            <button class="btn btn-sm btn-primary" onclick="app.editUser(${user.id})">
                                                <span class="material-icons">edit</span>
                                            </button>
                                            <button class="btn btn-sm btn-danger" onclick="app.deleteUser(${user.id})">
                                                <span class="material-icons">delete</span>
                                            </button>
                                        </td>
                                    </tr>
                                `).join('')}
                            </tbody>
                        </table>
                    </div>
                </div>

                <!-- Sistema de Respaldos -->
                <div class="admin-backups-section">
                    <div class="section-header">
                        <h3><span class="material-icons" style="vertical-align: middle; margin-right: 8px;">backup</span>Sistema de Respaldos</h3>
                        <div class="backup-actions">
                            <button class="btn btn-success" onclick="app.createBackup('json')">
                                <span class="material-icons">download</span>
                                JSON
                            </button>
                            <button class="btn btn-info" onclick="app.createBackup('sql')">
                                <span class="material-icons">storage</span>
                                SQL
                            </button>
                            <button class="btn btn-warning" onclick="app.createBackup('excel')">
                                <span class="material-icons">grid_on</span>
                                Excel
                            </button>
                            <button class="btn btn-danger" onclick="app.createBackup('pdf')">
                                <span class="material-icons">picture_as_pdf</span>
                                PDF
                            </button>
                        </div>
                    </div>
                    
                    <div class="restore-section">
                        <h4>Restaurar Base de Datos</h4>
                        <div class="restore-controls">
                            <input type="file" id="restoreFile" accept=".json,.sql" class="form-control">
                            <button class="btn btn-primary" onclick="app.restoreDatabase()">
                                <span class="material-icons">restore</span>
                                Restaurar
                            </button>
                        </div>
                    </div>
                    
                    <div class="backups-list">
                        <h4>Respaldos Recientes</h4>
                        <div class="backups-grid">
                            ${this.getBackupsData().map(backup => `
                                <div class="backup-item">
                                    <div class="backup-info">
                                        <h4>${backup.nombre}</h4>
                                        <p><strong>Fecha:</strong> ${backup.fecha}</p>
                                        <p><strong>Tamaño:</strong> ${backup.tamaño}</p>
                                        <p><strong>Tipo:</strong> ${backup.tipo}</p>
                                    </div>
                                    <div class="backup-actions">
                                        <button class="btn btn-sm btn-success" onclick="app.downloadBackup('${backup.nombre}')">
                                            <span class="material-icons">download</span>
                                        </button>
                                        <button class="btn btn-sm btn-danger" onclick="app.deleteBackup('${backup.nombre}')">
                                            <span class="material-icons">delete</span>
                                        </button>
                                    </div>
                                </div>
                            `).join('')}
                        </div>
                    </div>
                </div>
            </div>
        `;

        this.initializeCharts();
        console.log('✅ Dashboard admin cargado');
    }

    getUsersData() {
        return [
            { id: 1, nombre: 'Juan Pérez', email: 'juan@email.com', rol: 'adulto', medicamentos: 3, cumplimiento: 85, estado: 'activo' },
            { id: 2, nombre: 'María García', email: 'maria@email.com', rol: 'adulto', medicamentos: 5, cumplimiento: 92, estado: 'activo' },
            { id: 3, nombre: 'Carlos López', email: 'carlos@email.com', rol: 'medico', medicamentos: 0, cumplimiento: 100, estado: 'activo' },
            { id: 4, nombre: 'Ana Martínez', email: 'ana@email.com', rol: 'familiar', medicamentos: 2, cumplimiento: 78, estado: 'inactivo' }
        ];
    }

    getBackupsData() {
        return [
            { nombre: 'backup_2024_01_15.json', fecha: '2024-01-15 10:30', tamaño: '2.5 MB', tipo: 'json' },
            { nombre: 'backup_2024_01_14.sql', fecha: '2024-01-14 22:15', tamaño: '3.2 MB', tipo: 'sql' },
            { nombre: 'backup_2024_01_13.xlsx', fecha: '2024-01-13 18:45', tamaño: '1.8 MB', tipo: 'excel' }
        ];
    }

    initializeCharts() {
        // Gráfico de cumplimiento
        const complianceCanvas = document.getElementById('complianceChart');
        if (complianceCanvas) {
            const ctx = complianceCanvas.getContext('2d');
            ctx.strokeStyle = '#4CAF50';
            ctx.lineWidth = 2;
            ctx.beginPath();
            
            const data = [75, 78, 82, 79, 85, 88, 86, 89, 92, 89, 91, 94, 92, 95, 93, 96, 94, 97, 95, 98, 96, 99, 97, 98, 96, 99, 97, 98, 99, 98, 99];
            const width = complianceCanvas.width;
            const height = complianceCanvas.height;
            
            data.forEach((value, index) => {
                const x = (index / (data.length - 1)) * width;
                const y = height - (value / 100) * height;
                
                if (index === 0) {
                    ctx.moveTo(x, y);
                } else {
                    ctx.lineTo(x, y);
                }
            });
            
            ctx.stroke();
        }
        
        // Gráfico de edad
        const ageCanvas = document.getElementById('ageChart');
        if (ageCanvas) {
            const ctx = ageCanvas.getContext('2d');
            const data = [
                { label: '18-30', value: 3, color: '#2196F3' },
                { label: '31-50', value: 8, color: '#4CAF50' },
                { label: '51-70', value: 10, color: '#FF9800' },
                { label: '70+', value: 3, color: '#F44336' }
            ];
            
            const width = ageCanvas.width;
            const height = ageCanvas.height;
            const barWidth = width / data.length * 0.6;
            const maxValue = Math.max(...data.map(d => d.value));
            
            data.forEach((item, index) => {
                const x = (index / data.length) * width + barWidth / 2;
                const barHeight = (item.value / maxValue) * height * 0.8;
                const y = height - barHeight;
                
                ctx.fillStyle = item.color;
                ctx.fillRect(x - barWidth/2, y, barWidth, barHeight);
                
                ctx.fillStyle = '#333';
                ctx.font = '12px Arial';
                ctx.textAlign = 'center';
                ctx.fillText(item.label, x, height - 5);
                ctx.fillText(item.value, x, y - 5);
            });
        }
    }

    // Funciones de acción para admin
    addNewUser() {
        UI.info('Función para agregar nuevo usuario');
    }

    editUser(userId) {
        UI.info(`Editando usuario ${userId}`);
    }

    deleteUser(userId) {
        if (confirm('¿Estás seguro de eliminar este usuario?')) {
            UI.success(`Usuario ${userId} eliminado`);
        }
    }

    createBackup(format) {
        UI.info(`Creando respaldo en formato ${format}`);
        setTimeout(() => {
            UI.success(`Respaldo ${format} creado exitosamente`);
        }, 2000);
    }

    downloadBackup(filename) {
        UI.info(`Descargando ${filename}`);
    }

    deleteBackup(filename) {
        if (confirm('¿Estás seguro de eliminar este respaldo?')) {
            UI.success(`Respaldo ${filename} eliminado`);
        }
    }

    restoreDatabase() {
        const fileInput = document.getElementById('restoreFile');
        if (!fileInput.files.length) {
            UI.error('Por favor selecciona un archivo de respaldo');
            return;
        }
        
        if (confirm('¿Estás seguro de restaurar la base de datos? Esto reemplazará todos los datos actuales.')) {
            UI.info('Restaurando base de datos...');
            setTimeout(() => {
                UI.success('Base de datos restaurada exitosamente');
            }, 3000);
        }
    }
}

// ─── FUNCIONES DE NOTIFICACIÓN (UI ya existe en ui.js) ──────────────────────────────
// Usamos la clase UI existente, solo agregamos métodos si no existen
if (typeof UI !== 'undefined') {
    // Si UI ya existe, no hacemos nada
    console.log('Clase UI ya cargada desde ui.js');
} else {
    // Si por alguna razón UI no existe, la creamos como respaldo
    window.UI = {
        success: function(message) {
            console.log(message);
            this.showNotification(message, 'success');
        },
        error: function(message) {
            console.log(message);
            this.showNotification(message, 'error');
        },
        warning: function(message) {
            console.log('Warning:', message);
            this.showNotification(message, 'warning');
        },
        info: function(message) {
            console.log('Info:', message);
            this.showNotification(message, 'info');
        },
        showNotification: function(message, type) {
            // Crear notificación simple
            const notification = document.createElement('div');
            notification.className = `notification notification-${type}`;
            notification.textContent = message;
            notification.style.cssText = `
                position: fixed;
                top: 20px;
                right: 20px;
                padding: 12px 20px;
                border-radius: 8px;
                color: white;
                font-weight: 500;
                z-index: 1000;
                opacity: 0;
                transform: translateX(100%);
                transition: all 0.3s ease;
            `;

            // Colores según tipo
            const colors = {
                success: '#4CAF50',
                error: '#F44336',
                warning: '#FF9800',
                info: '#2196F3'
            };
            notification.style.backgroundColor = colors[type] || colors.info;

            document.body.appendChild(notification);

            // Animar entrada
            setTimeout(() => {
                notification.style.opacity = '1';
                notification.style.transform = 'translateX(0)';
            }, 100);

            // Remover después de 3 segundos
            setTimeout(() => {
                notification.style.opacity = '0';
                notification.style.transform = 'translateX(100%)';
                setTimeout(() => {
                    if (document.body.contains(notification)) {
                        document.body.removeChild(notification);
                    }
                }, 300);
            }, 3000);
        }
    };
} // Cerrar la clase App

// ─── INICIALIZAR APLICACIÓN ───────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
    console.log('📱 DOM cargado, iniciando aplicación...');
    
    // Ocultar pantalla de carga
    const loadingScreen = document.getElementById('loading-screen');
    if (loadingScreen) {
        loadingScreen.style.display = 'none';
    }
    
    // Crear instancia de la aplicación
    window.app = new App();
    console.log('✅ Aplicación iniciada correctamente');
});
