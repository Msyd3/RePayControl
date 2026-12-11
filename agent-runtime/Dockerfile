FROM node:24.24-alpine
WORKDIR /app
RUN npm install -g openclaw@2026.12.8
COPY src ./src
COPY package.json ./package.json
EXPOSE 8787
CMD ["node", "src/server.mjs"]
