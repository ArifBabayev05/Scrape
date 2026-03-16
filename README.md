# LegalBot — Cloud Server (Railway)

## 5 dəqiqəyə deploy

### Addım 1: GitHub repo yarat
Bu faylları GitHub-a yüklə:
```
Dockerfile
package.json
server.js
.gitignore
```

### Addım 2: Railway-ə qeydiyyat
1. https://railway.app açın
2. GitHub hesabı ilə daxil olun (pulsuz)

### Addım 3: Deploy
1. Railway dashboard → "New Project" → "Deploy from GitHub repo"
2. Repo-nu seçin
3. Railway avtomatik Dockerfile-ı görəcək və deploy edəcək

### Addım 4: Environment Variables (opsional)
Railway dashboard → servis → Variables:
```
IMEI_USER=aziza_nasirova
IMEI_PASS=leqal2025
API_KEY=sizin-gizli-acar    (opsional, amma tövsiyə olunur)
```

### Addım 5: Domain alın
Railway avtomatik public URL verir, məsələn:
```
https://legalbot-production-xxxx.up.railway.app
```

## İstifadə

### IMEI Yoxlama
```bash
curl -X POST https://YOUR-URL.up.railway.app/api/check-imei \
  -H "Content-Type: application/json" \
  -H "x-api-key: sizin-gizli-acar" \
  -d '{"imei": "351589498586186"}'
```

### E-Social Axtarış
```bash
curl -X POST https://YOUR-URL.up.railway.app/api/scrape \
  -H "Content-Type: application/json" \
  -H "x-api-key: sizin-gizli-acar" \
  -d '{"fin": "ABC1234", "sv": "AZE12345678"}'
```

### Status
```bash
curl https://YOUR-URL.up.railway.app/api/status
```

## Qiymətləndirmə
Railway Trial plan: **5$ kredit verilir** (ilk ay).
Sonra: ~$5/ay (512MB RAM, daimi işləyən servis).

## Qeydlər
- E-Social Asan İmza login tələb edir — ilk dəfə session yaratmaq lazımdır
- IMEI servisi avtomatik login olur
- Brauzer sessiyası saxlanılır — hər sorğuda yenidən açılmır
- Railway restart edəndə session itir, yenidən login lazımdır
