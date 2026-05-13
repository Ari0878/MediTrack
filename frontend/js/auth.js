/**
 * auth.js - Módulo de autenticación
 */

const AUTH = {
    user: null,
    token: localStorage.getItem('token'),
    isAuthenticated: !!localStorage.getItem('token'),

    async login(email, password) {
        try {
            const response = await API.login(email, password);

            // El backend devuelve { ok, data: { access_token, user } }
            const data  = response.data || response;
            const token = data.access_token || data.token || response.access_token || response.token;
            const user  = data.user || response.user;

            if (token && user) {
                this.token           = token;
                this.user            = user;
                this.isAuthenticated = true;

                localStorage.setItem('token', token);
                localStorage.setItem('user', JSON.stringify(user));

                API.token = token;
                return true;
            }

            return false;
        } catch (error) {
            console.error('Error de login:', error);
            throw error;
        }
    },

    logout() {
        this.token           = null;
        this.user            = null;
        this.isAuthenticated = false;

        localStorage.removeItem('token');
        localStorage.removeItem('user');

        API.token = null;
    },

    getCurrentUser() {
        if (!this.user) {
            const stored = localStorage.getItem('user');
            if (stored) {
                try { this.user = JSON.parse(stored); } catch (e) { this.logout(); }
            }
        }
        return this.user;
    },

    isLoggedIn() {
        return this.isAuthenticated && !!this.token;
    },

    hasRole(role) {
        return this.user && this.user.rol === role;
    },

    hasAnyRole(roles) {
        return this.user && roles.includes(this.user.rol);
    },
};

// Restaurar sesión si existe
if (AUTH.isAuthenticated) {
    const stored = localStorage.getItem('user');
    if (stored) {
        try { AUTH.user = JSON.parse(stored); } catch (e) { AUTH.logout(); }
    }
}

window.AUTH = AUTH;