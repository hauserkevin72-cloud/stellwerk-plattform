FROM node:22-alpine
WORKDIR /dienst
COPY betrieb/package.json ./
RUN npm install --omit=dev --no-audit --no-fund
COPY server/kontodienst.ts server/anbieter.ts server/katalog.ts server/konten.ts server/post.ts server/quelle.ts ./server/
COPY oberflaeche/recht.ts ./oberflaeche/
RUN mkdir daten && chown node daten
USER node
CMD ["node", "--no-warnings", "server/kontodienst.ts"]
