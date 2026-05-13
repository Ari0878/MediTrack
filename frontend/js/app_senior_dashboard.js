// ─── DASHBOARD ADULTO MAYOR ─────────────────────────────
class SeniorDashboard {
    constructor() {
        this.currentUser = null;
    }

    // ─── INICIALIZAR DASHBOARD ─────────────────────────────
    async init(currentUser) {
        this.currentUser = currentUser;
        console.log('Inicializando dashboard adulto mayor...');
        
        // Actualizar información del usuario
        this.updateUserInfo();
        
        // Cargar dashboard específico
        await this.loadSeniorSpecificDashboard();
    }

    // ─── ACTUALIZAR INFORMACIÓN DE USUARIO ─────────────────────
    updateUserInfo() {
        const userName = document.getElementById('user-name');
        const userRole = document.getElementById('user-role');
        
        if (userName && this.currentUser) {
            userName.textContent = this.currentUser.nombre || 'Usuario';
        }
        if (userRole && this.currentUser) {
            userRole.textContent = this.currentUser.rol || 'Usuario';
        }
    }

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
    }

    // ─── MEDICAMENTOS DEL DÍA ───────────────────────────────
    async loadTodayMedications() {
        console.log('Cargando medicamentos del día...');
        try {
            const medicationsContainer = document.getElementById('senior-medications');
            if (!medicationsContainer) {
                console.log('Contenedor de medicamentos no encontrado');
                return;
            }
            
            medicationsContainer.innerHTML = `
                <div class="dashboard-section">
                    <div class="section-header">
                        <h3 class="section-title">
                            <span class="material-icons">medication</span>
                            Mis Medicamentos Hoy
                        </h3>
                        <p class="section-subtitle">Medicamentos programados para el día de hoy</p>
                    </div>
                    <div id="medications-list" class="medications-grid">
                        <div class="loading-state">
                            <div class="loading-spinner"></div>
                            <p>Cargando medicamentos...</p>
                        </div>
                    </div>
                </div>
            `;
            
            // Aquí se cargarían los medicamentos reales desde la API
            console.log('Medicamentos del día cargados');
        } catch (err) {
            console.error('Error cargando medicamentos:', err);
        }
    }

    // ─── GRÁFICOS DE CUMPLIMIENTO ───────────────────────
    async loadComplianceChart() {
        console.log('Cargando gráficos de cumplimiento...');
        try {
            const chartContainer = document.getElementById('senior-charts');
            if (!chartContainer) {
                console.log('Contenedor de gráficos no encontrado');
                return;
            }
            
            chartContainer.innerHTML = `
                <div class="dashboard-section">
                    <div class="section-header">
                        <h3 class="section-title">
                            <span class="material-icons">insert_chart</span>
                            Mi Progreso
                        </h3>
                        <p class="section-subtitle">Estadísticas de cumplimiento de medicamentos</p>
                    </div>
                    <div class="charts-grid">
                        <div class="chart-item">
                            <h4 class="chart-title">Adherencia Semanal</h4>
                            <div class="chart-placeholder">
                                <canvas id="adherence-chart"></canvas>
                            </div>
                        </div>
                        <div class="chart-item">
                            <h4 class="chart-title">Medicamentos Tomados</h4>
                            <div class="chart-stats">
                                <div class="stat-item">
                                    <span class="stat-number">85%</span>
                                    <span class="stat-label">Esta semana</span>
                                </div>
                                <div class="stat-item">
                                    <span class="stat-number">92%</span>
                                    <span class="stat-label">Este mes</span>
                                </div>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            
            console.log('Gráficos de cumplimiento cargados');
        } catch (err) {
            console.error('Error cargando gráficos:', err);
        }
    }

    // ─── SISTEMA DE RESPALDOS ─────────────────────────────
    async loadBackupSystem() {
        console.log('Cargando sistema de respaldos...');
        try {
            const backupContainer = document.getElementById('senior-backups');
            if (!backupContainer) {
                console.log('Contenedor de respaldos no encontrado');
                return;
            }
            
            backupContainer.innerHTML = `
                <div class="dashboard-section">
                    <div class="section-header">
                        <h3 class="section-title">
                            <span class="material-icons">backup</span>
                            Respaldos de Datos
                        </h3>
                        <p class="section-subtitle">Protege tu información médica</p>
                    </div>
                    <div class="backup-grid">
                        <div class="backup-item">
                            <div class="backup-icon">
                                <span class="material-icons">description</span>
                            </div>
                            <div class="backup-info">
                                <h4 class="backup-title">JSON</h4>
                                <p class="backup-description">Exportar datos en formato JSON</p>
                                <button class="btn-action btn-primary" onclick="app.exportBackup('json')">
                                    <span class="material-icons">download</span>
                                    Descargar
                                </button>
                            </div>
                        </div>
                        <div class="backup-item">
                            <div class="backup-icon">
                                <span class="material-icons">table_chart</span>
                            </div>
                            <div class="backup-info">
                                <h4 class="backup-title">Excel</h4>
                                <p class="backup-description">Exportar a hoja de cálculo</p>
                                <button class="btn-action btn-primary" onclick="app.exportBackup('excel')">
                                    <span class="material-icons">download</span>
                                    Descargar
                                </button>
                            </div>
                        </div>
                        <div class="backup-item">
                            <div class="backup-icon">
                                <span class="material-icons">picture_as_pdf</span>
                            </div>
                            <div class="backup-info">
                                <h4 class="backup-title">PDF</h4>
                                <p class="backup-description">Generar reporte PDF</p>
                                <button class="btn-action btn-primary" onclick="app.exportBackup('pdf')">
                                    <span class="material-icons">download</span>
                                    Descargar
                                </button>
                            </div>
                        </div>
                        <div class="backup-item">
                            <div class="backup-icon">
                                <span class="material-icons">storage</span>
                            </div>
                            <div class="backup-info">
                                <h4 class="backup-title">SQL</h4>
                                <p class="backup-description">Exportar base de datos SQL</p>
                                <button class="btn-action btn-primary" onclick="app.exportBackup('sql')">
                                    <span class="material-icons">download</span>
                                    Descargar
                                </button>
                            </div>
                        </div>
                    </div>
                    <div class="backup-actions">
                        <button class="btn-action btn-success" onclick="app.restoreBackup()">
                            <span class="material-icons">restore</span>
                            Restaurar Respaldo
                        </button>
                    </div>
                </div>
            `;
            
            console.log('Sistema de respaldos cargado');
        } catch (err) {
            console.error('Error cargando respaldos:', err);
        }
    }

    // ─── NOTIFICACIONES ─────────────────────────────────────
    async loadNotifications() {
        console.log('Cargando notificaciones...');
        try {
            const notificationsContainer = document.getElementById('senior-notifications');
            if (!notificationsContainer) {
                console.log('Contenedor de notificaciones no encontrado');
                return;
            }
            
            // Simulación de notificaciones
            const notifications = [
                { icon: 'medication', text: 'Es hora de tomar tu medicamento', time: 'Hace 5 minutos', type: 'urgent' },
                { icon: 'event', text: 'Tienes una cita médica mañana', time: 'Hace 1 hora', type: 'info' },
                { icon: 'check_circle', text: '¡Buen trabajo! Tomaste todos tus medicamentos ayer', time: 'Hace 2 horas', type: 'success' }
            ];
            
            notificationsContainer.innerHTML = `
                <div class="dashboard-section">
                    <div class="section-header">
                        <h3 class="section-title">
                            <span class="material-icons">notifications</span>
                            Notificaciones
                        </h3>
                        <p class="section-subtitle">Recordatorios y alertas importantes</p>
                    </div>
                    <div class="notifications-list">
                        ${notifications.map(notification => `
                            <div class="notification-item notification-${notification.type}">
                                <div class="notification-icon">
                                    <span class="material-icons">${notification.icon}</span>
                                </div>
                                <div class="notification-content">
                                    <p class="notification-text">${this.escapeHtml(notification.text)}</p>
                                    <span class="notification-time">${notification.time}</span>
                                </div>
                                <button class="notification-dismiss" onclick="app.dismissNotification('${notification.text}')">
                                    <span class="material-icons">close</span>
                                </button>
                            </div>
                        `).join('')}
                    </div>
                </div>
            `;
            
            console.log('Notificaciones cargadas');
        } catch (err) {
            console.error('Error cargando notificaciones:', err);
        }
    }

    // ─── ESTADÍSTICAS PERSONALES ───────────────────────────
    async loadPersonalStats() {
        console.log('Cargando estadísticas personales...');
        try {
            const statsContainer = document.getElementById('senior-stats');
            if (!statsContainer) {
                console.log('Contenedor de estadísticas no encontrado');
                return;
            }
            
            statsContainer.innerHTML = `
                <div class="dashboard-section">
                    <div class="section-header">
                        <h3 class="section-title">
                            <span class="material-icons">analytics</span>
                            Mis Estadísticas
                        </h3>
                        <p class="section-subtitle">Tu progreso y cumplimiento</p>
                    </div>
                    <div class="stats-grid">
                        <div class="stat-card">
                            <div class="stat-icon">
                                <span class="material-icons">medication</span>
                            </div>
                            <div class="stat-content">
                                <h4 class="stat-number">12</h4>
                                <p class="stat-label">Medicamentos Activos</p>
                            </div>
                        </div>
                        <div class="stat-card">
                            <div class="stat-icon">
                                <span class="material-icons">check_circle</span>
                            </div>
                            <div class="stat-content">
                                <h4 class="stat-number">8</h4>
                                <p class="stat-label">Tomados Hoy</p>
                            </div>
                        </div>
                        <div class="stat-card">
                            <div class="stat-icon">
                                <span class="material-icons">schedule</span>
                            </div>
                            <div class="stat-content">
                                <h4 class="stat-number">4</h4>
                                <p class="stat-label">Pendientes Hoy</p>
                            </div>
                        </div>
                        <div class="stat-card">
                            <div class="stat-icon">
                                <span class="material-icons">trending_up</span>
                            </div>
                            <div class="stat-content">
                                <h4 class="stat-number">87%</h4>
                                <p class="stat-label">Adherencia Mensual</p>
                            </div>
                        </div>
                    </div>
                </div>
            `;
            
            console.log('Estadísticas personales cargadas');
        } catch (err) {
            console.error('Error cargando estadísticas:', err);
        }
    }

    // ─── UTILIDADES ─────────────────────────────────────────────
    escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }
}

// Exportar la clase para uso global
window.SeniorDashboard = SeniorDashboard;
