# 楼层导览牌套版系统 —— 生产镜像（多阶段构建）
# 构建：docker compose build   启动：docker compose up -d
FROM node:22-alpine AS build
WORKDIR /app

# 先拷贝依赖清单以利用 Docker 层缓存
COPY package.json package-lock.json ./
RUN npm ci --no-audit --no-fund

# 拷贝源码并构建（tsc 类型检查 + vite 打包）
COPY tsconfig.json vite.config.ts vitest.config.ts index.html ./
COPY src ./src
COPY test ./test
RUN npm run build

# 用 nginx 托管静态产物
FROM nginx:1.27-alpine AS runtime
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY --from=build /app/dist /usr/share/nginx/html
EXPOSE 80
HEALTHCHECK --interval=10s --timeout=3s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null 2>&1 || exit 1
CMD ["nginx", "-g", "daemon off;"]
