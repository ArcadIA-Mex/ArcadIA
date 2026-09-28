import { Link, Outlet, useRouteError } from 'react-router';

type Role = 'estudiante' | 'docente' | 'admin';

const ROLE_LABEL: Record<Role, string> = {
  estudiante: 'Estudiante',
  docente: 'Docente',
  admin: 'Administración',
};

export function PublicHome() {
  return (
    <main>
      <h1>ArcadIA</h1>
      <p>Más simple para enseñar. Más claro para aprender.</p>
      <nav>
        <Link to="/ingresar">Iniciar sesión</Link> · <Link to="/registro">Regístrate</Link>
      </nav>
    </main>
  );
}

export function LoginPage() {
  return (
    <main>
      <h1>Iniciar sesión</h1>
    </main>
  );
}

export function RegisterPage() {
  return (
    <main>
      <h1>Crear cuenta</h1>
    </main>
  );
}

/** Temporary role layout; replaced by the app shell and role guard (#7). */
export function RoleLayout({ role }: { role: Role }) {
  return (
    <div data-role={role}>
      <header>
        <strong>ArcadIA · {ROLE_LABEL[role]}</strong>
      </header>
      <Outlet />
    </div>
  );
}

export function RoleHome({ role }: { role: Role }) {
  return (
    <main>
      <h1>Inicio · {ROLE_LABEL[role]}</h1>
    </main>
  );
}

export function NotFound() {
  return (
    <main>
      <h1>Página no encontrada</h1>
      <Link to="/">Volver al inicio</Link>
    </main>
  );
}

export function RouteError() {
  const error = useRouteError();
  console.error(error);
  return (
    <main>
      <h1>Algo salió mal</h1>
      <Link to="/">Volver al inicio</Link>
    </main>
  );
}
