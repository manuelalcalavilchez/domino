# Juan, El Rey del Dominó

Aplicación multiplataforma Expo + React Native para jugar al dominó español doble seis, en local y con mesas privadas en tiempo real.

## Funcionalidades

- Partidas locales con una persona y tres rivales virtuales.
- Cuatro asientos, dos parejas y tres niveles de IA.
- Motor de reglas de 28 fichas, reparto, salidas, jugadas legales, pases, cierre y puntuación a 100.
- Backend Node.js + Express + Socket.IO para salas de juego.
- Invitaciones mediante código y enlace.
- Invitaciones por WhatsApp a números concretos: mensaje preparado con el código de mesa y enlace directo; el invitado entra como invitado con nombre temporal, sin crear cuenta.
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

## Persistencia de salas

El backend puede guardar salas y partidas completas en PostgreSQL mediante `DATABASE_URL` o el secreto montado indicado por `DATABASE_URL_FILE`. Al arrancar, recupera mesas vigentes, conserva manos, tablero, turno y puntuación, y permite que un jugador vuelva a sentarse usando su identificador de navegador persistido. Las mesas caducan a las 6 horas desde su creación.

La modalidad de campeonato sigue el tanteo FED por parejas: partidas a 300 puntos y, en cada mano ganada, se suman los tantos de todas las fichas que quedan en las cuatro manos (también las del compañero). En cierre gana la pareja con menos tantos en mano; el empate no suma y se corre la mano.

La migración idempotente está en `server/migrations/001_domino_rooms.sql`. Para comprobar la persistencia se requiere `DATABASE_URL` y se ejecuta `npm run test:persistence` desde `server/`. Si `DATABASE_URL` no está configurada, el backend avisa y funciona en modo memoria (sin recuperación tras reinicio).

Siguen pendientes una identidad de invitado firmada, límites antiabuso y una política de privacidad antes de abrir el juego a gran escala. Las invitaciones universales requieren asociar el dominio a la app y configurar Android App Links/iOS Universal Links.

## Licencia

MIT. Consulta [LICENSE](LICENSE).
