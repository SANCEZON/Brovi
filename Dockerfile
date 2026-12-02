FROM node:22-bookworm-slim
WORKDIR /app
COPY --chown=node:node package.json package-lock.json server.mjs ./
COPY --chown=node:node lib ./lib
COPY --chown=node:node public ./public
COPY --chown=node:node assets/photos ./assets/photos
USER node
ENV NODE_ENV=production HOST=0.0.0.0 PORT=3000
EXPOSE 3000
CMD ["node","server.mjs"]


