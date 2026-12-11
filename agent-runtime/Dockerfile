FROM node:24.24-alpine
WORKDIR /app
RUN npm install -g openclaw@2026.12.8 \
  && openclaw plugins install @openclaw/groq-provider
COPY src ./src
COPY package.json ./package.json
COPY openclaw.json /root/.openclaw/openclaw.json
COPY workspace ./workspace
COPY start.sh ./start.sh
RUN chmod +x ./start.sh
EXPOSE 8787
CMD ["./start.sh"]
