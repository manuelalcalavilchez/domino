# Backend — Juan, El Rey del Dominó

Node.js + Express + Socket.IO. Las mesas del MVP se guardan en memoria.

## Desarrollo

```bash
npm ci
npm run typecheck
npm run test:engine
PORT=3917 npm start
```

En otra terminal, con el servidor activo:

```bash
npm run test:realtime
```

## EasyPanel

Construir desde la raíz del repositorio con `server/Dockerfile`, puerto interno 3000.

Variables: `PORT=3000`, `APP_PUBLIC_URL=https://domino.tecnologiaalcala.com`, `CORS_ORIGIN=*`. Restringir CORS antes de producción.

## Limitaciones

Persistencia, autenticación/identidad de invitado firmada, rate limiting, reconexión robusta y política de privacidad pendientes antes de abrir el servicio al público.
