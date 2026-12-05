# Publicación y despliegue

## Backend en EasyPanel

1. Crear una aplicación de tipo Dockerfile desde el repositorio GitHub.
2. Contexto de construcción: raíz del repositorio.
3. Dockerfile: `server/Dockerfile`.
4. Puerto interno: `3000`.
5. Dominio sugerido: `domino.tecnologiaalcala.com`.
6. Variables:
   - `PORT=3000`
   - `APP_PUBLIC_URL=https://domino.tecnologiaalcala.com`
   - `CORS_ORIGIN=*` (restringir al dominio final de la app/web cuando esté publicado).
7. Activar HTTPS y comprobar `/health`: debe devolver JSON con `ok: true` (no `index.html`). Si `/health`, `/api/*` o `/socket.io/` devuelven HTML de la SPA, el dominio está conectado a un servicio frontend equivocado y no al contenedor combinado definido en este repositorio.

El flujo de invitación permite indicar el teléfono del invitado y abre `https://wa.me/<numero>?text=...` con el código de mesa y el enlace directo. WhatsApp requiere que el anfitrión confirme el envío. El invitado solo necesita escribir un nombre temporal; no requiere registro.

El backend MVP mantiene las salas en memoria. Antes de una explotación pública sostenida se debe añadir persistencia (PostgreSQL/Redis), autenticación, rate limiting, reconexión robusta y moderación.

## App Android e iOS con EAS

- Preview Android (APK instalable): `npx eas-cli build --platform android --profile preview`
- Producción Android + iOS: `npx eas-cli build --platform all --profile production`
- Publicación en tiendas: configurar credenciales de Google Play y Apple en EAS, revisar ficha, privacidad y clasificación por edades.

Antes de compilar, definir `EXPO_PUBLIC_API_URL` con la URL HTTPS real del backend.


## Aplicacion web en el mismo dominio

El Dockerfile `server/Dockerfile` usa dos etapas: compila la aplicacion Expo para web y despues copia `dist/` a la imagen del backend. Express sirve los archivos estaticos y devuelve `index.html` para las rutas de invitacion `/partida/:code`. API (`/api/*`), comprobacion (`/health`) y Socket.IO siguen atendidos por el mismo servicio y dominio.

No hace falta crear otro servicio ni otro dominio en EasyPanel. Mantener el contexto de build en la raiz del repositorio y desplegar desde GitHub con el Dockerfile `server/Dockerfile`. El servicio debe conservar `PORT=3000`, `APP_PUBLIC_URL=https://domino.tecnologiaalcala.com` y `CORS_ORIGIN=*` (o restringirse al origen web cuando proceda).
