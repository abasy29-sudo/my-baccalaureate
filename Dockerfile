FROM node:22-alpine

WORKDIR /app
ENV NODE_ENV=production
ENV PORT=3000

COPY package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY . .

RUN apk add --no-cache poppler-utils ghostscript qpdf zip yt-dlp ffmpeg \
 && mkdir -p data

EXPOSE 3000
CMD ["node", "start.js"]
