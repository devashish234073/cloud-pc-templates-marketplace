FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PLAYWRIGHT_BROWSERS_PATH=/root/.cache/ms-playwright \
    NG_CLI_ANALYTICS=false

# 1. Core tools, MariaDB, JDK 17, Maven, Angular CLI
RUN apt-get update && \
    apt-get install -y --no-install-recommends \
      ca-certificates curl git unzip \
      mariadb-server \
      openjdk-17-jdk-headless maven && \
    npm install -g @angular/cli && \
    npm cache clean --force && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/* /root/.npm

# 2. Shim sudo for scripts
RUN printf '#!/bin/sh\nwhile [ "${1#-}" != "$1" ]; do shift; done\nexec "$@"\n' > /usr/local/bin/sudo && \
    chmod +x /usr/local/bin/sudo

# 3. Pre-create MariaDB user and database
RUN service mariadb start && \
    for i in $(seq 1 30); do mysqladmin ping --silent && break; sleep 1; done && \
    mysql -e "CREATE USER IF NOT EXISTS 'devas'@'localhost' IDENTIFIED BY 'devas123';" \
          -e "GRANT ALL PRIVILEGES ON *.* TO 'devas'@'localhost' WITH GRANT OPTION;" \
          -e "CREATE DATABASE IF NOT EXISTS cloud_pc_templates_agent;" \
          -e "FLUSH PRIVILEGES;" && \
    service mariadb stop

# 4. Clone repo
ARG REPO_SHA=unknown
WORKDIR /root
RUN echo "cpt repo @ ${REPO_SHA}" && \
    git clone --depth 1 https://github.com/devashish234073/cloud-pc-templates-npm

RUN echo "marketplacerepo @ ${REPO_SHA}" && \
    git clone --depth 1 https://github.com/devashish234073/cloud-pc-templates-marketplace

# 5. Install root + express-backend deps
RUN cd /root/cloud-pc-templates-npm && npm install && \
    cd express-backend && npm install && \
    npm cache clean --force

# 6. Log Playwright version, install Chromium, clean older versions
RUN cd /root/cloud-pc-templates-npm/express-backend && \
    PLAYWRIGHT_VERSION=$(node -p "require('../package.json').dependencies['playwright'] || 'not found'") && \
    echo "Playwright version (from package.json): $PLAYWRIGHT_VERSION" && \
    npx playwright install chromium && \
    npx playwright install-deps chromium && \
    find /root/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium-*' | sort -V | head -n -1 | while read -r dir; do \
        echo "Older Playwright chromium detected: $dir — deleting..."; rm -rf "$dir"; done && \
    find /root/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium_headless_shell-*' | sort -V | head -n -1 | while read -r dir; do \
        echo "Older Playwright chromium_headless_shell detected: $dir — deleting..."; rm -rf "$dir"; done && \
    CHROMIUM_DIR=$(find /root/.cache/ms-playwright -maxdepth 1 -type d -name 'chromium-*' | sort -V | tail -1) && \
    CHROMIUM_BIN=$(find "$CHROMIUM_DIR" -name 'chrome' -type f | head -1) && \
    CHROMIUM_VERSION=$("$CHROMIUM_BIN" --version 2>/dev/null || echo 'unknown') && \
    echo "Chromium version: $CHROMIUM_VERSION" && \
    echo "Chromium folder: $CHROMIUM_DIR" && \
    apt-get clean && rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/* /root/.npm

# 7. Create Angular app inside express-backend/public
RUN cd /root/cloud-pc-templates-npm/express-backend && \
    mkdir -p public && cd public && \
    NG_CLI_ANALYTICS=false ng new angular-app --defaults --skip-git

EXPOSE 3029 4200
CMD ["bash", "/root/cloud-pc-templates-marketplace/cloud-pc-templates-mcp/setup_and_run.sh"]
