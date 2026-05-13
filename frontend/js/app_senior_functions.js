// Funciones para el dashboard de adultos mayores

// Función para actualizar el dashboard con enfoque en adultos mayores
async function loadSeniorDashboard() {
    try {
        // Mostrar nombre del usuario
        if (App.currentUser) {
            const nameElement = document.getElementById('senior-name');
            if (nameElement) {
                nameElement.textContent = App.currentUser.nombre || 'Usuario';
            }
        }

        // Iniciar reloj en tiempo real
        updateCurrentTime();
        setInterval(updateCurrentTime, 1000);

        // Cargar medicamentos del día
        await loadTodayMedications();
        await loadDailyStats();

        // Mostrar tutorial si es primera vez
        showTutorialIfNeeded();

    } catch (err) {
        console.error('Error cargando dashboard senior:', err);
        UI.error('Error al cargar dashboard');
    }
}

function updateCurrentTime() {
    const timeElement = document.getElementById('current-time');
    if (timeElement) {
        const now = new Date();
        timeElement.textContent = now.toLocaleTimeString('es-MX', {
            hour: '2-digit',
            minute: '2-digit',
            hour12: false
        });
    }
}

async function loadTodayMedications() {
    try {
        const today = new Date().toISOString().split('T')[0];
        const response = await API.getMedications();
        const allMeds = response.data || [];
        
        // Filtrar medicamentos del día actual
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

        // Agrupar por horario
        const now = new Date();
        const currentTime = now.getHours().toString().padStart(2, '0') + ':' + now.getMinutes().toString().padStart(2, '0');

        todayMeds.forEach(med => {
            med.horarios.forEach(horario => {
                const card = createMedicationCard(med, horario, currentTime);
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
}

function createMedicationCard(medication, horario, currentTime) {
    const card = document.createElement('div');
    const isPast = horario < currentTime;
    const isUrgent = isUrgent(horario, currentTime);

    card.className = `medicine-card-senior ${isUrgent ? 'urgent' : ''} ${isPast ? 'past' : ''}`;
    
    card.innerHTML = `
        <div class="medicine-time-senior">
            <span class="material-icons">schedule</span>
            ${horario}
        </div>
        <div class="medicine-name-senior">${medication.nombre}</div>
        <div class="medicine-dose-senior">Dosis: ${medication.dosis}</div>
        <div class="medicine-actions-senior">
            <button class="btn-take-medicine" onclick="takeMedication('${medication._id}', '${horario}')" ${isPast ? 'disabled' : ''}>
                <span class="material-icons">check</span>
                ${isPast ? 'Ya pasó' : 'Tomar ahora'}
            </button>
            ${!isPast ? `
                <button class="btn-snooze-medicine" onclick="snoozeMedication('${medication._id}', '${horario}')">
                    <span class="material-icons">snooze</span>
                    Recordar en 10 min
                </button>
            ` : ''}
        </div>
    `;

    return card;
}

function isUrgent(horario, currentTime) {
    const [medHour, medMin] = horario.split(':').map(Number);
    const [currHour, currMin] = currentTime.split(':').map(Number);
    
    const medMinutes = medHour * 60 + medMin;
    const currMinutes = currHour * 60 + currMin;
    
    return medMinutes > currMinutes && (medMinutes - currMinutes) <= 15;
}

async function takeMedication(medicationId, horario) {
    try {
        await createMedicationLog(medicationId, horario, 'tomado');
        UI.success('¡Medicamento marcado como tomado!');
        
        // Reproducir sonido de confirmación
        playSuccessSound();
        
        // Recargar medicamentos del día
        await loadTodayMedications();
        await loadDailyStats();
    } catch (err) {
        console.error('Error al marcar medicamento:', err);
        UI.error('Error al marcar medicamento como tomado');
    }
}

async function snoozeMedication(medicationId, horario) {
    try {
        // Programar recordatorio en 10 minutos
        setTimeout(() => {
            showMedicationReminder(medicationId, horario);
        }, 10 * 60 * 1000);
        
        UI.info('Te recordaré en 10 minutos');
    } catch (err) {
        console.error('Error al posponer medicamento:', err);
        UI.error('Error al posponer recordatorio');
    }
}

function showMedicationReminder(medicationId, horario) {
    // Crear notificación visual y sonora
    playReminderSound();
    
    const medication = App.medications.find(m => m._id === medicationId);
    if (!medication) return;

    UI.warning(`¡Hora de tomar ${medication.nombre}!`, 10000);
}

function playSuccessSound() {
    // Reproducir sonido de éxito (bip corto)
    const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT');
    audio.volume = 0.3;
    audio.play().catch(() => {});
}

function playReminderSound() {
    // Reproducir sonido de recordatorio (bip más largo)
    const audio = new Audio('data:audio/wav;base64,UklGRnoGAABXQVZFZm10IBAAAAABAAEAQB8AAEAfAAABAAgAZGF0YQoGAACBhYqFbF1fdJivrJBhNjVgodDbq2EcBj+a2/LDciUFLIHO8tiJNwgZaLvt559NEAxQp+PwtmMcBjiR1/LMeSwFJHfH8N2QQAoUXrTp66hVFApGn+DyvmwhBSuBzvLZiTYIG2m98OScTgwOUarm7blmGgU7k9n1unEiBC13yO/eizEIHWq+8+OWT');
    audio.volume = 0.5;
    audio.play().catch(() => {});
}

async function loadDailyStats() {
    try {
        const today = new Date().toISOString().split('T')[0];
        const logsResponse = await API.getMedicationLogs({ date: today });
        const logs = logsResponse.data || [];

        const completed = logs.filter(log => log.estado === 'tomado').length;
        const pending = App.medications.reduce((total, med) => {
            return total + (med.horarios ? med.horarios.length : 0);
        }, 0) - completed;

        document.getElementById('completed-today').textContent = completed;
        document.getElementById('pending-today').textContent = Math.max(0, pending);
    } catch (err) {
        console.error('Error cargando estadísticas diarias:', err);
    }
}

async function createMedicationLog(medicationId, horario, estado) {
    const now = new Date().toISOString();
    const data = {
        medicamento_id: medicationId,
        hora_programada: `${now.split('T')[0]}T${horario}:00.000Z`,
        hora_toma: now,
        estado: estado,
        notas: estado === 'tomado' ? 'Marcado desde dashboard' : 'Recordatorio automático'
    };
    
    return await API.createMedicationLog(data);
}

// Funciones de ayuda para adultos mayores
function showMedicationGuide() {
    UI.info('Aquí puedes ver todos tus medicamentos. Presiona "Tomar ahora" cuando te tome cada uno.');
    App.navigateTo('medications');
}

function callFamily() {
    // Obtener el primer contacto familiar
    if (App.familyContacts && App.familyContacts.length > 0) {
        const contact = App.familyContacts[0];
        window.location.href = `tel:${contact.telefono}`;
    } else {
        UI.warning('No tienes contactos familiares agregados. Ve a la sección de Familiares para agregarlos.');
        App.navigateTo('family');
    }
}

function emergencyCall() {
    if (confirm('¿Llamar a servicios de emergencia?')) {
        window.location.href = 'tel:911'; // Número de emergencia en México
    }
}

function closeTutorial() {
    const overlay = document.getElementById('tutorial-overlay');
    if (overlay) {
        overlay.classList.add('hidden');
    }
    // Guardar que el usuario ya vio el tutorial
    localStorage.setItem('tutorial-completed', 'true');
}

function showTutorialIfNeeded() {
    if (!localStorage.getItem('tutorial-completed') && App.currentUser?.rol === 'adulto') {
        setTimeout(() => {
            const overlay = document.getElementById('tutorial-overlay');
            if (overlay) {
                overlay.classList.remove('hidden');
            }
        }, 2000);
    }
}

// Hacer funciones globales para que puedan ser llamadas desde HTML
window.takeMedication = takeMedication;
window.snoozeMedication = snoozeMedication;
window.showMedicationGuide = showMedicationGuide;
window.callFamily = callFamily;
window.emergencyCall = emergencyCall;
window.closeTutorial = closeTutorial;
