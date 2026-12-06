FROM node:24-bookworm-slim
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev
RUN mkdir data-ver2-demo data-ver2 && chown node:node data-ver2-demo data-ver2
COPY --chown=node:node src ./src
COPY --chown=node:node public ./public
COPY --chown=node:node docs/quy-che-ren-luyen-tdtu.pdf ./docs/quy-che-ren-luyen-tdtu.pdf
USER node
EXPOSE 3020
CMD ["node", "src/server.mjs"]
