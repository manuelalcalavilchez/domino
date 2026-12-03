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
7. Activar HTTPS y comprobar `/health`.

El backend MVP mantiene las salas en memoria. Antes de una explotación pública sostenida se debe añadir persistencia (PostgreSQL/Redis), autenticación, rate limiting, reconexión robusta y moderación.

## App Android e iOS con EAS

- Preview Android (APK instalable): `npx eas-cli build --platform android --profile preview`
- Producción Android + iOS: `npx eas-cli build --platform all --profile production`
- Publicación en tiendas: configurar credenciales de Google Play y Apple en EAS, revisar ficha, privacidad y clasificación por edades.

Antes de compilar, definir `EXPO_PUBLIC_API_URL` con la URL HTTPS real del backend.
