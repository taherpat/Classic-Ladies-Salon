# Classic Ladies Salon backend — containerized for Google Cloud Run

FROM node:20-slim

# Cloud Run injects PORT at runtime; 3001 here is just a sane local default
ENV NODE_ENV=production

WORKDIR /app

# Copy only the dependency manifests first — Docker caches this layer,
# so re-builds are fast unless package.json actually changes
COPY package*.json ./

# --omit=dev: skip devDependencies (e.g. nodemon), keep the image lean
RUN npm ci --omit=dev

# Now copy the rest of the app
COPY . .

# Run as a non-root user — good practice for any container, not just Cloud Run
RUN groupadd -r nodeapp && useradd -r -g nodeapp nodeapp
USER nodeapp

# Cloud Run sets $PORT itself and routes traffic to whatever your app listens on —
# your server.js already reads process.env.PORT via config/env.js, so no code change needed
EXPOSE 8080

CMD ["node", "server.js"]
