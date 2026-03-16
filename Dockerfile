FROM node:20-slim

# Chrome üçün lazımi sistem paketləri
RUN apt-get update && apt-get install -y \
    wget \
    gnupg \
    ca-certificates \
    fonts-liberation \
    libasound2 \
    libatk-bridge2.0-0 \
    libatk1.0-0 \
    libcups2 \
    libdbus-1-3 \
    libdrm2 \
    libgbm1 \
    libgtk-3-0 \
    libnspr4 \
    libnss3 \
    libx11-xcb1 \
    libxcomposite1 \
    libxdamage1 \
    libxrandr2 \
    xdg-utils \
    --no-install-recommends \
    && rm -rf /var/lib/apt/lists/*

WORKDIR /app

# Paketləri quraşdır
COPY package.json package-lock.json* ./
RUN npm ci --omit=dev

# Puppeteer-in Chrome-u yüklə
RUN npx puppeteer browsers install chrome

# Kodu kopyala
COPY . .

# Profil qovluqlarını yarat
RUN mkdir -p /app/data/esocial_profile /app/data/imei_profile

EXPOSE 4000

CMD ["node", "server.js"]
