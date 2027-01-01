FROM node:22-alpine AS build
WORKDIR /app
COPY package.json yarn.lock ./
RUN yarn install --frozen-lockfile
COPY src src
COPY public public
COPY index.html tsconfig*.json vite.config.ts ./
RUN yarn build

FROM nginxinc/nginx-unprivileged:stable-alpine
COPY --from=build /app/dist /usr/share/nginx/html
COPY nginx.conf.template /etc/nginx/templates/default.conf.template
ENV NGINX_ENVSUBST_FILTER=^TMDB_V3_API_KEY$
EXPOSE 8080
CMD ["nginx", "-g", "daemon off;"]
