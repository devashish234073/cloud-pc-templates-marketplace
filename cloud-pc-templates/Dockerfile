FROM node:24-bookworm-slim

ENV DEBIAN_FRONTEND=noninteractive \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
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
RUN echo "repo @ ${REPO_SHA}" && \
    git clone --depth 1 https://github.com/devashish234073/cloud-pc-templates-marketplace

# 5. Install rawPlaywrightConnector deps + exact matching Chromium + system libs in one layer
RUN cd /root/cloud-pc-templates-marketplace/JS-AGENTS/rawPlaywrightConnector && \
    npm install --omit=dev && \
    npx playwright install-deps chromium && \
    npm cache clean --force && \
    apt-get clean && \
    rm -rf /var/lib/apt/lists/* /tmp/* /var/tmp/* /root/.npm

EXPOSE 3000-3100 4200
CMD ["bash", "/root/cloud-pc-templates-marketplace/cloud-pc-templates/setup_and_run.sh"]