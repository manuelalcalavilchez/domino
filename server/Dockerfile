FROM node:22-alpine AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci
COPY . .
RUN npm run web:export
# Force a unique browser asset URL on every image build, even if Metro reuses its bundle filename.
RUN node -e 'const fs=require("fs");const p="/app/dist/index.html";const v=Date.now().toString(36);const h=fs.readFileSync(p,"utf8");fs.writeFileSync(p,h.replace(/index-[^"]+\.js/,m=>m+"?v="+v));'

FROM node:22-alpine
WORKDIR /app
COPY server/package.json server/package-lock.json ./server/
RUN cd server && npm ci --omit=dev
COPY src ./src
COPY server/index.ts server/storage.ts ./server/
COPY server/migrations ./server/migrations
COPY --from=web-build /app/dist ./dist
ENV NODE_ENV=production
ENV PORT=3000
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=3s --start-period=15s --retries=3 CMD node -e "fetch('http://127.0.0.1:3000/health').then(r=>process.exit(r.ok?0:1)).catch(()=>process.exit(1))"
CMD ["npm","--prefix","server","start"]
