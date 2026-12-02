# 交付用接口映像。建置上下文是 emvs/，因為接口與網頁共用 shared/。
FROM node:24-alpine

WORKDIR /app
ENV NODE_ENV=production

# 先只複製 workspace 的 manifest，令依賴層可以在原始碼變動時重用。
COPY package.json package-lock.json ./
COPY shared/package.json shared/
COPY server/package.json server/
COPY client/package.json client/
RUN npm ci --include=dev

COPY shared shared
COPY server server

WORKDIR /app/server
EXPOSE 4000

# tsx 直接執行 TypeScript，與開發時同一份原始碼，交付不必另留一份編譯產物。
CMD ["npx", "tsx", "src/index.ts"]
