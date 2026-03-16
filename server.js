// ============================================================
// LegalBot Mərkəzi Server — Railway / Docker versiyası
// Headless Chrome, session persistence, cloud-ready
// ============================================================

process.on('uncaughtException', (err) => {
    console.error('CRITICAL ERROR:', err);
});
process.on('unhandledRejection', (err) => {
    console.error('UNHANDLED PROMISE:', err);
});

const express = require('express');
const puppeteer = require('puppeteer');
const cors = require('cors');
const fs = require('fs');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 4000;
const DATA_DIR = process.env.DATA_DIR || '/app/data';

// ============================================================
// KONFİQURASİYA
// ============================================================
const CONFIG = {
    esocial: {
        profileDir: path.join(DATA_DIR, 'esocial_profile'),
        startUrl: 'https://eroom.e-social.gov.az/runApp?doc=project.AppEmploymentContractOnline&type=1&menu=AppEmploymentContractOnline_1',
        name: 'E-Social'
    },
    imei: {
        profileDir: path.join(DATA_DIR, 'imei_profile'),
        loginUrl: 'https://ins.mcqs.az/User/LogIn',
        indexUrl: 'https://ins.mcqs.az/CreditApplication/Index',
        credentials: {
            username: process.env.IMEI_USER || 'aziza_nasirova',
            password: process.env.IMEI_PASS || 'leqal2025'
        },
        name: 'IMEI'
    }
};

// ============================================================
// HELPER-LƏR
// ============================================================
const ensureDir = (dirPath) => {
    if (!fs.existsSync(dirPath)) {
        fs.mkdirSync(dirPath, { recursive: true });
    }
};

const delay = (ms) => new Promise(r => setTimeout(r, ms));

// ============================================================
// BRAUZER İDARƏETMƏ SİSTEMİ
// ============================================================
class BrowserManager {
    constructor(name, profileDir) {
        this.name = name;
        this.profileDir = profileDir;
        this.browser = null;
        this.launching = false;
        this.launchPromise = null;
    }

    async getBrowser() {
        if (this.browser) {
            try {
                await this.browser.version();
                return this.browser;
            } catch (e) {
                console.log(`⚠️ [${this.name}] Brauzer bağlanıb, yenidən açılacaq...`);
                this.browser = null;
            }
        }

        if (this.launching && this.launchPromise) {
            console.log(`⏳ [${this.name}] Brauzer artıq açılır, gözlənilir...`);
            await this.launchPromise;
            return this.browser;
        }

        this.launching = true;
        this.launchPromise = this._launch();

        try {
            await this.launchPromise;
            return this.browser;
        } finally {
            this.launching = false;
            this.launchPromise = null;
        }
    }

    async _launch() {
        console.log(`🚀 [${this.name}] Brauzer başladılır...`);

        ensureDir(this.profileDir);

        this.browser = await puppeteer.launch({
            headless: 'new',
            args: [
                '--no-sandbox',
                '--disable-setuid-sandbox',
                '--disable-gpu',
                '--disable-dev-shm-usage',
                '--no-first-run',
                '--no-default-browser-check',
                '--disable-extensions',
                '--disable-blink-features=AutomationControlled',
                '--disable-background-timer-throttling',
                '--disable-backgrounding-occluded-windows',
                '--disable-renderer-backgrounding',
                '--disable-infobars',
                '--disable-features=TranslateUI',
                '--single-process'
            ],
            userDataDir: this.profileDir
        });

        this.browser.on('disconnected', () => {
            console.log(`⚠️ [${this.name}] Brauzer disconnect oldu.`);
            this.browser = null;
        });

        console.log(`✅ [${this.name}] Brauzer hazır.`);
    }

    async getPage(urlMatch) {
        const browser = await this.getBrowser();
        if (!browser) throw new Error(`${this.name} brauzeri açıla bilmədi.`);

        const pages = await browser.pages();
        let page = null;

        if (urlMatch) {
            page = pages.find(p => p.url().includes(urlMatch));
        }

        if (!page) {
            page = pages[0] && pages[0].url() === 'about:blank'
                ? pages[0]
                : await browser.newPage();
        }

        page.setDefaultNavigationTimeout(60000);
        return page;
    }
}

const esocialBrowser = new BrowserManager(CONFIG.esocial.name, CONFIG.esocial.profileDir);
const imeiBrowser = new BrowserManager(CONFIG.imei.name, CONFIG.imei.profileDir);

// ============================================================
// MIDDLEWARE
// ============================================================
app.use(cors({ origin: true }));
app.use(express.json());

app.use((req, res, next) => {
    if (req.method !== 'GET' || (req.url !== '/' && req.url !== '/health')) {
        console.log(`[${new Date().toISOString()}] ${req.method} ${req.url}`);
    }
    next();
});

// API key auth (opsional)
const API_KEY = process.env.API_KEY || null;
const authMiddleware = (req, res, next) => {
    if (!API_KEY) return next();
    const key = req.headers['x-api-key'] || req.query.api_key;
    if (key !== API_KEY) {
        return res.status(403).json({ error: 'İcazəsiz giriş.' });
    }
    next();
};

// ============================================================
// HEALTH CHECK (Railway bunu istifadə edir)
// ============================================================
app.get('/', (req, res) => res.json({ status: 'ok' }));
app.get('/health', (req, res) => {
    res.json({
        status: 'ok',
        uptime: Math.floor(process.uptime()),
        esocial: !!esocialBrowser.browser,
        imei: !!imeiBrowser.browser,
        memory: Math.round(process.memoryUsage().heapUsed / 1024 / 1024) + 'MB'
    });
});

// ============================================================
// ENDPOINT 1: E-Social Scraper
// ============================================================
app.post('/api/scrape', authMiddleware, async (req, res) => {
    try {
        let { fin, sv } = req.body;
        if (!fin || !sv) {
            return res.status(400).json({ error: "FİN və ŞV nömrəsi daxil edilməlidir" });
        }

        let formattedSv = sv.trim();
        if (formattedSv.toUpperCase().startsWith("AZE")) {
            formattedSv = formattedSv.substring(3);
        }

        console.log(`🔍 [E-Social] FİN=${fin}, ŞV=${formattedSv}`);

        const page = await esocialBrowser.getPage('e-social.gov.az');

        // Səhifəyə get
        const currentUrl = page.url();
        if (currentUrl === 'about:blank' || !currentUrl.includes('AppEmploymentContractOnline')) {
            await page.goto(CONFIG.esocial.startUrl, { waitUntil: 'networkidle2' });
        }

        // Login yoxla
        if (page.url().includes('mygovid.gov.az') || page.url().includes('auth')) {
            return res.status(401).json({
                error: "LOGIN_REQUIRED",
                message: "E-Social-a login lazımdır."
            });
        }

        await clearModals(page);
        await delay(1000);

        // İlk sətir seçimi
        await page.evaluate(() => {
            const table = document.querySelector('#documentListTable') || document.querySelector('table');
            const row = table ? table.querySelector('tbody tr') : null;
            if (row) {
                row.scrollIntoView();
                ['mousedown', 'click', 'mouseup'].forEach(ev => {
                    row.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window, buttons: 1 }));
                });
            }
        });
        await delay(2000);
        await clearModals(page);

        // FİN/ŞV daxil et
        await page.evaluate((finVal, svVal) => {
            const finInput = document.querySelector('input[placeholder*="FİN"]') ||
                document.querySelector('input[placeholder*="fin"]');
            const svInput = document.querySelector('input[placeholder*="ŞV"]') ||
                document.querySelector('input[placeholder*="nömrəsi"]');

            const fill = (el, val) => {
                if (!el) return;
                if (el.disabled) el.disabled = false;
                el.focus();
                el.value = val;
                ['input', 'change', 'blur'].forEach(e =>
                    el.dispatchEvent(new Event(e, { bubbles: true }))
                );
            };

            if (finInput) fill(finInput, finVal);
            if (svInput) fill(svInput, svVal);

            // Axtarış düyməsi
            const btn = (() => {
                if (svInput) {
                    const parent = svInput.closest('.input-group') || svInput.parentElement;
                    const b = parent ? parent.querySelector('button, .q-btn, i.q-icon, .btn') : null;
                    if (b) return b;
                }
                return Array.from(document.querySelectorAll('button, .q-btn, .btn')).find(b => {
                    const s = window.getComputedStyle(b);
                    return s.backgroundColor.includes('rgb(0, 51, 153)') ||
                        s.backgroundColor.includes('rgb(0, 41, 114)') ||
                        s.backgroundColor.includes('rgb(2, 123, 227)') ||
                        b.innerHTML.includes('search') || b.querySelector('i');
                });
            })();

            if (btn) {
                ['mousedown', 'click', 'mouseup'].forEach(ev => {
                    btn.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window }));
                });
            }
        }, fin, formattedSv);

        await delay(5000);

        const resultData = await extractFormData(page);

        res.json({
            success: true,
            data: resultData,
            gender: resultData['cinsi'] || resultData['cins'] || "",
            birthDate: resultData['doğum tarixi'] || resultData['doğum'] || ""
        });

    } catch (error) {
        console.error("❌ [E-Social]:", error.message);
        res.status(500).json({ error: error.message });
    }
});

// ============================================================
// ENDPOINT 2: IMEI Checker
// ============================================================
app.post('/api/check-imei', authMiddleware, async (req, res) => {
    const { imei } = req.body;
    if (!imei) return res.status(400).json({ error: 'IMEI daxil edilməyib' });

    console.log(`🔍 [IMEI] ${imei}`);

    try {
        const page = await imeiBrowser.getPage('ins.mcqs.az');

        // LOGIN
        const currentUrl = page.url();
        if (!currentUrl.includes('ins.mcqs.az') || currentUrl.includes('LogIn') || currentUrl === 'about:blank') {
            await page.goto(CONFIG.imei.loginUrl, { waitUntil: 'networkidle2' });

            const isLoginPage = await page.$('#username');
            if (isLoginPage) {
                console.log('✍️ [IMEI] Login...');
                await page.$eval('#username', el => el.value = '');
                await page.$eval('#password', el => el.value = '');
                await page.type('#username', CONFIG.imei.credentials.username);
                await page.type('#password', CONFIG.imei.credentials.password);
                await page.click('#loginbutton');
                await page.waitForNavigation({ waitUntil: 'networkidle2', timeout: 90000 }).catch(() => {});

                if (await page.$('#username')) {
                    return res.status(401).json({ error: 'IMEI login uğursuz.' });
                }
                console.log('✅ [IMEI] Login uğurlu.');
            }
        }

        // INDEX
        if (!page.url().includes('CreditApplication/Index') && !page.url().includes('CheckImeiStatus')) {
            await page.goto(CONFIG.imei.indexUrl, { waitUntil: 'networkidle2' });
        }

        // IMEI TAB
        await page.waitForSelector('li[data-url*="CheckImeiStatus"] a', { timeout: 10000 });
        await page.click('li[data-url*="CheckImeiStatus"] a');
        await delay(1000);

        // IMEI daxil et
        await page.click('#getimeicode', { clickCount: 3 });
        await page.keyboard.type(imei);
        await page.click('#checkimeistatus');

        // Nəticə
        let statusText = '';
        for (let i = 0; i < 20; i++) {
            await delay(1000);
            try {
                statusText = await page.$eval('#imeiStatus b', el => el.innerText.trim());
                if (statusText && statusText.length > 5) break;
            } catch (e) { statusText = ''; }
        }

        if (!statusText) statusText = 'RESULT_NOT_FOUND';
        console.log('📄 [IMEI]:', statusText);

        res.json({
            imeiFee: statusText.endsWith('deaktiv olunub.'),
            message: statusText
        });

    } catch (err) {
        console.error('❌ [IMEI]:', err.message);
        res.status(500).json({ error: err.message });
    }
});

// ============================================================
// STATUS
// ============================================================
app.get('/api/status', authMiddleware, async (req, res) => {
    const status = {
        esocial: { browser: false, loggedIn: false, url: '' },
        imei: { browser: false, loggedIn: false, url: '' }
    };

    try {
        if (esocialBrowser.browser) {
            status.esocial.browser = true;
            const pages = await esocialBrowser.browser.pages();
            const p = pages.find(pg => pg.url().includes('e-social'));
            if (p) {
                status.esocial.url = p.url();
                status.esocial.loggedIn = !p.url().includes('auth') && !p.url().includes('mygovid');
            }
        }
    } catch (e) {}

    try {
        if (imeiBrowser.browser) {
            status.imei.browser = true;
            const pages = await imeiBrowser.browser.pages();
            const p = pages.find(pg => pg.url().includes('ins.mcqs.az'));
            if (p) {
                status.imei.url = p.url();
                status.imei.loggedIn = !p.url().includes('LogIn');
            }
        }
    } catch (e) {}

    res.json(status);
});

// ============================================================
// HELPER-LƏR
// ============================================================
async function clearModals(page) {
    try {
        await page.evaluate(() => {
            const buttons = Array.from(document.querySelectorAll('button, .q-btn, .btn, span, div, a'));
            const closeBtn = buttons.find(el => {
                const t = (el.innerText || "").trim();
                return (t === "Bağla" || t === "BAĞLA") && (el.offsetWidth > 0 || el.offsetHeight > 0);
            });
            if (closeBtn) {
                ['mousedown', 'click', 'mouseup'].forEach(ev => {
                    closeBtn.dispatchEvent(new MouseEvent(ev, { bubbles: true, cancelable: true, view: window }));
                });
            }
            ['.modal', '.popup', '.dialog', '.q-dialog', '.q-notification',
                '.modal-backdrop', '.overlay', '.mask', '.v-modal', '.v-overlay'
            ].forEach(sel => {
                document.querySelectorAll(sel).forEach(el => {
                    if (el.innerText && el.innerText.includes('Bağla')) el.remove();
                });
            });
            document.body.style.overflow = 'auto';
        });
    } catch (e) {}
}

async function extractFormData(page) {
    return page.evaluate(() => {
        const data = {};
        const clean = t => t.trim().toLowerCase().replace(/:$/, "").trim();

        document.querySelectorAll('.form-group, .q-field, div.row > div').forEach(c => {
            const lbl = c.querySelector('label, .q-field__label');
            if (!lbl) return;
            const label = clean(lbl.innerText);
            if (!label || label.length > 50) return;

            let val = "";
            const inp = c.querySelector('input, select, textarea');
            if (inp) val = inp.value || "";
            if (!val.trim()) { const vs = c.querySelector('.vs__selected'); if (vs) val = vs.innerText; }
            if (!val.trim()) { const mx = c.querySelector('.mx-input'); if (mx) val = mx.value; }
            if (!val.trim()) { const n = c.querySelector('.q-field__native, .q-field__control-container'); if (n) val = n.innerText; }
            if (val && val.trim() !== "..." && val.trim()) data[label] = val.trim();
        });

        document.querySelectorAll('input').forEach(inp => {
            const val = inp.value;
            if (!val) return;
            let label = inp.placeholder ? clean(inp.placeholder) : "";
            if (!label && inp.id) {
                const l = document.querySelector(`label[for="${inp.id}"]`);
                if (l) label = clean(l.innerText);
            }
            if (label && val && !data[label]) data[label] = val.trim();
        });

        return data;
    });
}

// ============================================================
// START
// ============================================================
app.listen(PORT, '0.0.0.0', () => {
    console.log(`🚀 LegalBot Server | Port: ${PORT} | PID: ${process.pid}`);
    console.log(`   POST /api/scrape      → E-Social`);
    console.log(`   POST /api/check-imei  → IMEI`);
    console.log(`   GET  /api/status      → Status`);
    console.log(`   GET  /health          → Health`);
});
