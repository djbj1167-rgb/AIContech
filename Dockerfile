FROM node:24-slim

WORKDIR /app
ENV NODE_ENV=production

COPY package.json package-lock.json ./
RUN npm ci --omit=dev

COPY server ./server
COPY public ./public
COPY scripts ./scripts

# DB와 업로드 파일은 /data에 보관한다. 호스팅 서비스에서 이 경로에 영구 볼륨을 붙여야 재배포 후에도 남는다.
ENV DB_PATH=/data/app.db \
    STORAGE_DIR=/data/files

EXPOSE 3000
CMD ["node", "scripts/start-prod.mjs"]
