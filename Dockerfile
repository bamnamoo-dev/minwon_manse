# 민원만세 MCP 서버 — Be My Agent 빌더 「MCP Server 배포(Git 소스 빌드)」용
# 빌드 맥락: 저장소 최상위. 웹 데이터(data/)로 bundle.json 을 만들어 이미지 안에 넣는다(실행 중 외부에서 데이터를 받지 않음).
# 실행: Streamable HTTP, POST /mcp, 포트 8000. 검색어·입력값은 로그에 남기지 않는다(mcp/src/http.ts).
# 실행 이미지에는 서버 한 파일(dist/server.mjs)과 데이터만 둔다 — node_modules·npm 없음(취약점 검사 대상 최소화)

FROM node:22-alpine AS build
WORKDIR /app
COPY mcp/package.json mcp/package-lock.json mcp/
RUN cd mcp && npm ci
ENV PATH=/app/mcp/node_modules/.bin:$PATH
COPY scripts/build_data.ts scripts/
COPY data data
COPY public/forms public/forms
COPY src/lib src/lib
COPY mcp mcp
RUN cd mcp && STANDALONE=1 node build.mjs

FROM node:22-alpine
RUN apk upgrade --no-cache \
 && rm -rf /usr/local/lib/node_modules /usr/local/bin/npm /usr/local/bin/npx /usr/local/bin/corepack /opt/yarn* /usr/local/bin/yarn /usr/local/bin/yarnpkg
WORKDIR /app
COPY --from=build /app/mcp/dist/server.mjs /app/mcp/dist/bundle.json ./
ENV NODE_ENV=production \
    PORT=8000 \
    HOST=0.0.0.0 \
    REFRESH_MINUTES=0 \
    RATE_LIMIT=600
EXPOSE 8000
USER node
CMD ["node", "server.mjs"]
