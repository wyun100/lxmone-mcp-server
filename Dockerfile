FROM node:22-alpine

WORKDIR /app

COPY package.json package-lock.json* ./
RUN npm ci --omit=dev || npm install --omit=dev

COPY dist ./dist
COPY skills ./skills
COPY README.md LICENSE ./

ENV NODE_ENV=production

ENTRYPOINT ["node", "dist/index.js"]
