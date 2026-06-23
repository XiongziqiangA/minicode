FROM node:22-alpine AS builder
WORKDIR /app
COPY package*.json tsconfig.json ./
RUN npm ci
COPY src/ ./src/
RUN npx tsc --noEmit

FROM node:22-alpine
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev && npm cache clean --force
COPY --from=builder /app/src/ ./src/
COPY frontend/ ./frontend/
EXPOSE 3042
ENV NODE_ENV=production
CMD ["npx", "tsx", "src/server.ts"]
