import i18n from "i18next";
import { initReactI18next } from "react-i18next";

void i18n.use(initReactI18next).init({
  lng: "en",
  fallbackLng: "en",
  interpolation: { escapeValue: false },
  resources: {
    en: {
      translation: {
        tagline: "A better day starts together.",
        intro: "Your team. Your property. One workspace.",
        welcome: "Welcome back",
        loginHelp: "Sign in with the account provided by your general manager.",
        username: "User ID",
        password: "Password",
        signIn: "Sign in",
        signOut: "Sign out",
        loginError:
          "Unable to sign in. Check your ID and password, or try again later.",
        required: "This field is required",
        property: "Property",
        language: "Language",
        theme: "Change theme",
        portfolio: "Portfolio overview",
        checklists: "My checklists",
        workspace: "Team workspace",
        access: "Your access",
        gm: "General manager",
        supervisor: "Supervisor",
        employee: "Employee",
        noProperty:
          "No property is assigned yet. Contact your general manager.",
        unavailable: "Unable to load this workspace. Please try again.",
        retry: "Try again",
        selected: "Selected property",
        assigned: "Assigned properties",
        foundation: "Workspace setup",
        coming:
          "Your property access is ready. Operational checklists will appear here once configured.",
        accessHelp:
          "Your general manager manages your property assignments and permissions.",
        view_property: "Property access",
        review_operations: "Review operations",
        manage_team: "Manage team",
        view_portfolio: "Portfolio access",
        loading: "Loading workspace",
        security: "Individual accounts · Property-specific access",
        logoutError:
          "Sign-out failed. Please try again before leaving this computer.",
      },
    },
    es: {
      translation: {
        tagline: "Un mejor día empieza juntos.",
        intro: "Tu equipo. Tu hotel. Un solo espacio.",
        welcome: "Te damos la bienvenida",
        loginHelp:
          "Inicia sesión con la cuenta proporcionada por tu gerente general.",
        username: "ID de usuario",
        password: "Contraseña",
        signIn: "Iniciar sesión",
        signOut: "Cerrar sesión",
        loginError:
          "No se pudo iniciar sesión. Verifica tu ID y contraseña o inténtalo más tarde.",
        required: "Este campo es obligatorio",
        property: "Hotel",
        language: "Idioma",
        theme: "Cambiar tema",
        portfolio: "Resumen de hoteles",
        checklists: "Mis listas de tareas",
        workspace: "Espacio del equipo",
        access: "Tu acceso",
        gm: "Gerente general",
        supervisor: "Supervisor",
        employee: "Empleado",
        noProperty:
          "Aún no tienes un hotel asignado. Contacta a tu gerente general.",
        unavailable: "No se pudo cargar el espacio. Inténtalo de nuevo.",
        retry: "Intentar de nuevo",
        selected: "Hotel seleccionado",
        assigned: "Hoteles asignados",
        foundation: "Configuración del espacio",
        coming:
          "Tu acceso al hotel está listo. Las listas de tareas aparecerán aquí cuando se configuren.",
        accessHelp:
          "Tu gerente general administra tus asignaciones y permisos.",
        view_property: "Acceso al hotel",
        review_operations: "Revisar operaciones",
        manage_team: "Administrar equipo",
        view_portfolio: "Acceso al resumen",
        loading: "Cargando espacio",
        security: "Cuentas individuales · Acceso por hotel",
        logoutError:
          "No se pudo cerrar sesión. Inténtalo de nuevo antes de dejar esta computadora.",
      },
    },
  },
});
export default i18n;
