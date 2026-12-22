FROM node:24.14.0-bookworm-slim AS build
WORKDIR /app
RUN npm i -g pnpm@10.30.3
COPY . .
RUN pnpm install --frozen-lockfile && pnpm build
FROM nginx:alpine AS web
COPY infra/nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/apps/web/dist /usr/share/nginx/html
FROM build
ENTRYPOINT ["node","--import","tsx","apps/start.ts"]
