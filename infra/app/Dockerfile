# One image for the website, the sync server and database updates. The worker never runs here.
FROM node:24-slim
WORKDIR /app
RUN npm install --global pnpm@12.31.0
COPY . .
RUN pnpm install --frozen-lockfile
# The build loads the code but doesn't connect to anything, so these only have to exist.
RUN DATABASE_URL=postgres://build REDIS_URL=redis://build BETTER_AUTH_SECRET=only-while-building-the-image \
    BETTER_AUTH_URL=http://localhost pnpm --filter web build
ENV NODE_ENV=production
USER node
