FROM node:24-alpine
WORKDIR /app
COPY server.cjs engine.js terrain.js willows-whisper.html *-chase.wav ./
ENV PORT=4310 SHIFT_PUBLIC=1
EXPOSE 4310
USER node
CMD ["node","server.cjs"]
