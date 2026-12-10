FROM node:22-bookworm-slim
WORKDIR /app
COPY package*.json ./
RUN npm ci --omit=dev
COPY src ./src
COPY public ./public
ENV NODE_ENV=production PORT=3000 DB_PATH=/data/spha.db COOKIE_SECURE=1
VOLUME /data
EXPOSE 3000
CMD ["node", "src/server.js"]
