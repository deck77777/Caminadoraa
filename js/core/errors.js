// Todo mensaje de error que ve el usuario sale de aquí, en español.
const MAP = [
  [/Invalid login/i, 'Correo o contraseña incorrectos.'],
  [/Email not confirmed/i, 'Confirma tu correo antes de entrar.'],
  [/already (been )?registered/i, 'Ese correo ya está registrado.'],
  [/duplicate key|already exists/i, 'Ese registro ya existe (por ejemplo, el nombre de usuario).'],
  [/row-level security|permission denied|not authorized/i, 'No tienes permiso para esta acción.'],
  [/Failed to fetch|NetworkError|Load failed/i, 'Sin conexión con el servidor.'],
  [/does not exist|Could not find|schema cache/i, 'La base de datos no está configurada: ejecuta sql/deck_run.sql.'],
  [/rate limit|only request this/i, 'Demasiados intentos. Espera un momento y vuelve a probar.'],
  [/email.*(invalid|not authorized)|invalid.*email/i, 'El correo no es válido o el servicio de correo no puede enviarle mensajes.'],
  [/should be different/i, 'La nueva contraseña debe ser distinta de la anterior.'],
  [/password/i, 'La contraseña no cumple los requisitos.'],
  [/expired|otp/i, 'El enlace no es válido o ha caducado. Solicita uno nuevo.'],
  [/JWT|session|token/i, 'Tu sesión ha caducado. Vuelve a iniciar sesión.'],
  [/check constraint|invalid input/i, 'Revisa los datos: alguno no es válido.'],
  [/GATT|Bluetooth|device/i, 'Falló la comunicación Bluetooth. Acércate, cierra otras apps e inténtalo de nuevo.']
];

export function translateError(e) {
  const message = e?.message || String(e);
  // Errores propios (new Error) y de nuestras funciones SQL (P0001) ya están en español.
  if ((e?.constructor === Error && !e.code) || e?.code === 'P0001') return message;
  return MAP.find(([pattern]) => pattern.test(message))?.[1] ?? 'Ocurrió un error inesperado. Inténtalo de nuevo.';
}
