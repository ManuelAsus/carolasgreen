// Auto-actualización sin borrar caché manualmente
(function () {
    if (window.location.protocol !== 'http:' && window.location.protocol !== 'https:') {
        return;
    }

    const currentScript = document.currentScript;
    const swPath = currentScript?.dataset.sw || './sw.js';
    const watchList = (currentScript?.dataset.watch || '')
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean);

    const RELOAD_GUARD_KEY = 'carolas_auto_reload_ts';
    const CHECK_INTERVAL_MS = 60 * 1000;
    const MIN_VISIBILITY_CHECK_MS = 15 * 1000;

    let initialSignatures = null;
    let lastCheckTs = 0;
    let swRegistration = null;
    let reloadTriggered = false;
    let updateBannerShown = false;

    function canReloadNow() {
        try {
            const lastReload = Number(sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
            if (Date.now() - lastReload < 5000) {
                return false;
            }
        } catch (_) {
            // ignore
        }
        if (typeof window.puedeAutoActualizar === 'function') {
            return Boolean(window.puedeAutoActualizar());
        }
        return true;
    }

    function executeReload() {
        if (reloadTriggered) return;
        reloadTriggered = true;
        try {
            sessionStorage.setItem(RELOAD_GUARD_KEY, String(Date.now()));
        } catch (_) {
            // ignore
        }
        window.location.reload();
    }

    function showUpdateBanner() {
        if (updateBannerShown || !document.body) return;
        updateBannerShown = true;

        const banner = document.createElement('div');
        banner.id = 'carolasAutoUpdateBanner';
        banner.style.cssText = [
            'position:fixed',
            'bottom:16px',
            'right:16px',
            'z-index:99999',
            'background:#2e4a1f',
            'color:#ffffff',
            'padding:12px 16px',
            'border-radius:10px',
            'box-shadow:0 8px 24px rgba(0,0,0,0.25)',
            'display:flex',
            'align-items:center',
            'gap:12px',
            'font-family:inherit',
            'font-size:14px',
            'max-width:calc(100vw - 32px)'
        ].join(';');

        banner.innerHTML = `
            <span>🔄 Nueva actualización disponible</span>
            <button type="button" id="btnAplicarAutoUpdate" style="background:#dbb42a;color:#1f2a13;border:none;border-radius:6px;padding:6px 12px;font-weight:700;cursor:pointer;">
                Actualizar ahora
            </button>
        `;

        document.body.appendChild(banner);
        document.getElementById('btnAplicarAutoUpdate')?.addEventListener('click', executeReload);

        // Si el usuario termina su orden/modal, aplicar automáticamente
        const waitTimer = setInterval(() => {
            if (canReloadNow()) {
                clearInterval(waitTimer);
                executeReload();
            }
        }, 3000);
    }

    function applyUpdate() {
        if (canReloadNow()) {
            executeReload();
        } else {
            showUpdateBanner();
        }
    }

    async function cleanLegacyCaches() {
        if (!('caches' in window)) return;
        try {
            const keys = await caches.keys();
            const legacyKeys = keys.filter((k) => k === 'carolas-green-v1' || k === 'carolas-green-v2');
            await Promise.all(legacyKeys.map((k) => caches.delete(k)));
        } catch (_) {
            // ignore
        }
    }

    async function fetchSignature(url) {
        try {
            let response = await fetch(url, {
                method: 'HEAD',
                cache: 'no-store',
                credentials: 'same-origin'
            });
            if (response.status === 405) {
                response = await fetch(url, {
                    method: 'GET',
                    cache: 'no-store',
                    credentials: 'same-origin'
                });
            }
            if (!response.ok) return null;
            const etag = response.headers.get('etag') || '';
            const lastModified = response.headers.get('last-modified') || '';
            const length = response.headers.get('content-length') || '';
            return `${etag}|${lastModified}|${length}`;
        } catch (_) {
            return null;
        }
    }

    async function collectSignatures() {
        const targets = [window.location.pathname, ...watchList];
        const uniqueTargets = [...new Set(targets)];
        const entries = await Promise.all(
            uniqueTargets.map(async (target) => [target, await fetchSignature(target)])
        );
        return Object.fromEntries(entries);
    }

    async function checkFilesForUpdates(force = false) {
        const now = Date.now();
        if (!force && now - lastCheckTs < MIN_VISIBILITY_CHECK_MS) {
            return;
        }
        lastCheckTs = now;

        if (swRegistration) {
            swRegistration.update().catch(() => {});
        }

        const currentSignatures = await collectSignatures();
        if (!initialSignatures) {
            initialSignatures = currentSignatures;
            return;
        }

        const changed = Object.keys(currentSignatures).some((key) => {
            const prev = initialSignatures[key];
            const next = currentSignatures[key];
            return prev && next && prev !== next;
        });

        if (changed) {
            applyUpdate();
        }
    }

    async function registerServiceWorker() {
        await cleanLegacyCaches();

        if (!('serviceWorker' in navigator)) {
            await checkFilesForUpdates(true);
            return;
        }

        const hadController = Boolean(navigator.serviceWorker.controller);

        navigator.serviceWorker.addEventListener('controllerchange', () => {
            if (hadController) {
                applyUpdate();
            }
        });

        navigator.serviceWorker.addEventListener('message', (event) => {
            if (event.data?.type === 'SW_UPDATED' && (hadController || event.data?.hadOldCaches)) {
                applyUpdate();
            }
        });

        try {
            swRegistration = await navigator.serviceWorker.register(swPath, {
                updateViaCache: 'none'
            });
            swRegistration.update().catch(() => {});
        } catch (error) {
            console.warn('No se pudo registrar el Service Worker:', error);
        }

        await checkFilesForUpdates(true);
    }

    if (document.readyState === 'loading') {
        document.addEventListener('DOMContentLoaded', registerServiceWorker);
    } else {
        registerServiceWorker();
    }

    setInterval(() => {
        if (document.visibilityState === 'visible') {
            checkFilesForUpdates(true);
        }
    }, CHECK_INTERVAL_MS);

    document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
            checkFilesForUpdates(false);
        }
    });

    window.addEventListener('online', () => {
        checkFilesForUpdates(true);
    });
})();
