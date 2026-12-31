# Imagem unica do site. Porta exposta: 4180 (qualquer host Docker: Coolify, Render, Fly.io, VM com Docker...).
# Um container: nginx serve o site so em 127.0.0.1:8080; oauth2-proxy (login Entra ID) fica na 4180 na frente dele.

# 1) Build do site: Quartz na versao fixada + config e conteudo deste repo
FROM node:22-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends git ca-certificates \
    && rm -rf /var/lib/apt/lists/*
ARG QUARTZ_VERSION=v4.5.2
WORKDIR /quartz
RUN git clone --depth 1 --branch ${QUARTZ_VERSION} https://github.com/jackyzha0/quartz.git . \
    && rm -rf .git content \
    && npm ci --no-audit --no-fund
# Enderecos padronizados: minusculas, sem acento, um hifen (ex.: /org/saude); ver slug.mjs
COPY slug.mjs ./
RUN node slug.mjs
# Mermaid (diagramas) servido pelo proprio portal, sem CDN. Para atualizar, troque a versao e o
# SHA-512 do pacote (npm view mermaid@<versao> dist.integrity, em hexadecimal).
ARG MERMAID_VERSION=11.17.2
ARG MERMAID_SHA512=57a2b70bc101744b0f1595d228c25eea9a50384371b87011afd1af1d7e21878ee501b84c443f6a7f8a042bb2e869143150b31af34feab798073bbdda0a578106
COPY mermaid.mjs ./
RUN node mermaid.mjs \
    && npm pack "mermaid@${MERMAID_VERSION}" --silent \
    && echo "${MERMAID_SHA512}  mermaid-${MERMAID_VERSION}.tgz" | sha512sum -c - \
    && mkdir -p /tmp/mermaid quartz/static/mermaid/chunks/mermaid.esm.min \
    && tar -xzf "mermaid-${MERMAID_VERSION}.tgz" -C /tmp/mermaid \
    && cp /tmp/mermaid/package/LICENSE /tmp/mermaid/package/dist/mermaid.esm.min.mjs quartz/static/mermaid/ \
    && cp /tmp/mermaid/package/dist/chunks/mermaid.esm.min/*.mjs quartz/static/mermaid/chunks/mermaid.esm.min/ \
    && rm -rf /tmp/mermaid "mermaid-${MERMAID_VERSION}.tgz"
COPY quartz.config.ts quartz.layout.ts ./
# Tema (estilo Lightning + identidade WallStorm) e componentes proprios (topo, destaques)
COPY estilo/custom.scss ./quartz/styles/custom.scss
COPY componentes ./quartz/components/wallstorm
# Icone: SVG -> PNG com o sharp que o Quartz ja traz (o Quartz gera o favicon a partir dele)
COPY estilo/icone.svg ./icone.svg
RUN node -e "require('sharp')('icone.svg',{density:384}).resize(128,128).png().toFile('quartz/static/icon.png')"
COPY content ./content
ARG SITE_HOST=wallstorm-vault.local
ENV SITE_HOST=${SITE_HOST}
RUN npx quartz build

# 2) Binario do oauth2-proxy
FROM quay.io/oauth2-proxy/oauth2-proxy:v7.15.6 AS oauth2

# 3) Runtime
FROM nginx:1.27-alpine
# Node leve para o micro-backend MCP (/api/*). Defina --build-arg INSTALL_SF_CLI=true para incluir o sf CLI no container.
ARG INSTALL_SF_CLI=false
RUN apk add --no-cache nodejs \
    && if [ "$INSTALL_SF_CLI" = "true" ]; then apk add --no-cache npm coreutils && npm install -g @salesforce/cli --no-audit --no-fund; fi
# coreutils: o sf comeca com "#!/usr/bin/env -S node"; o env do busybox nao conhece -S
# e toda consulta falhava com "/usr/bin/env: unrecognized option: S".
COPY --from=oauth2 /bin/oauth2-proxy /usr/local/bin/oauth2-proxy
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY nginx-sem-login.conf /etc/nginx/sem-login.conf
COPY entrypoint.sh /entrypoint.sh
COPY api /opt/wallstorm-api
# Telas de login e de erro do oauth2-proxy no visual do site
COPY login /etc/oauth2-proxy/templates
COPY --from=build /quartz/public /usr/share/nginx/html
RUN sed -i 's/\r$//' /entrypoint.sh && chmod +x /entrypoint.sh
EXPOSE 4180
ENTRYPOINT ["/entrypoint.sh"]
