FROM node:24-alpine
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev --ignore-scripts --no-audit --no-fund
COPY src ./src
USER node
CMD ["node", "src/node.mjs", "--host=0.0.0.0", "--port=8787"]
