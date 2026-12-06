FROM node:24-alpine
WORKDIR /app
COPY server.cjs engine.js terrain.js glukhaya-smena.html ./
ENV PORT=4310 SHIFT_PUBLIC=1
EXPOSE 4310
USER node
CMD ["node","server.cjs"]
