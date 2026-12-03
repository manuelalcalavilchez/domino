# Juan, El Rey del Dominó

Aplicación multiplataforma Expo + React Native para jugar al dominó español doble seis, en local y con mesas privadas en tiempo real.

## Funcionalidades

- Partidas locales con una persona y tres rivales virtuales.
- Cuatro asientos, dos parejas y tres niveles de IA.
- Motor de reglas de 28 fichas, reparto, salidas, jugadas legales, pases, cierre y puntuación a 100.
- Backend Node.js + Express + Socket.IO para salas de juego.
- Invitaciones mediante código y enlace.
- Modo online para cuatro personas o dos personas con dos rivales virtuales.
- Reparto de manos privadas y validación de jugadas en servidor.

## Requisitos

- Node.js 22.
- npm.
- Para builds móviles: cuenta Expo/EAS y credenciales de las tiendas.

## Desarrollo móvil

```bash
npm ci
npm run typecheck
npm run web:export
npx expo start
```

Android: `npx expo start --android`.  
iOS: `npx expo start --ios`.  
Web: `npx expo start --web`.

Configura `EXPO_PUBLIC_API_URL` con la URL HTTPS del backend antes de probar multijugador.

## Web en navegador

La misma aplicacion se publica en `https://domino.tecnologiaalcala.com`. El Dockerfile de `server/` genera el bundle web con Expo y lo sirve desde el backend junto con la API y Socket.IO. Las invitaciones usan rutas directas `/partida/CODIGO`, que se resuelven a la aplicacion web.

Para probar localmente: `npm run web` o generar el paquete de produccion con `npm run web:export`.

## Backend

```bash
cd server
npm ci
npm run typecheck
npm run test:engine
npm start
```

Para la prueba de integración, arranca el backend en el puerto 3917 y, en otra terminal, ejecuta:

```bash
cd server
npm run test:realtime
```

Rutas HTTP: `GET /health`, `POST /api/rooms`, `GET /api/rooms/:code`. Socket.IO gestiona unión, inicio de ronda, jugadas, pases y siguiente ronda.

## Despliegue en EasyPanel

- Contexto de build: raíz del repositorio.
- Dockerfile: `server/Dockerfile`.
- Puerto interno: `3000`.
- Dominio previsto: `domino.tecnologiaalcala.com`.
- Variables: `PORT=3000`, `APP_PUBLIC_URL=https://domino.tecnologiaalcala.com`, `CORS_ORIGIN=*` (restringir los orígenes antes de producción).

Consulta [DEPLOY.md](DEPLOY.md).

## Builds móviles

```bash
npx eas-cli build --platform android --profile preview
npx eas-cli build --platform all --profile production
```

## Limitaciones del MVP

Las salas residen en memoria y se pierden al reiniciar el backend. Antes de abrirlo al público, añade persistencia (PostgreSQL/Redis), identidad/autenticación de invitado firmada, límites antiabuso, reconexión robusta y política de privacidad. Las invitaciones universales requieren asociar el dominio a la app y configurar Android App Links/iOS Universal Links.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
