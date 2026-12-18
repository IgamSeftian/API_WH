'use strict';

const menuToggle = document.getElementById('menuToggle');
const mainMenu = document.getElementById('mainMenu');
const sessionInfo = document.getElementById('sessionInfo');

function setMenuOpen(open) {
  if (!mainMenu || !menuToggle) return;
  mainMenu.hidden = !open;
  menuToggle.setAttribute('aria-expanded', String(open));
  menuToggle.classList.toggle('is-open', open);
  try { localStorage.setItem('scanwh-menu-open', open ? '1' : '0'); } catch { /* abaikan */ }
}

if (menuToggle && mainMenu) {
  let initiallyOpen = false;
  try { initiallyOpen = localStorage.getItem('scanwh-menu-open') === '1'; } catch { /* abaikan */ }
  setMenuOpen(initiallyOpen);
  menuToggle.addEventListener('click', () => setMenuOpen(mainMenu.hidden));
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape' && !mainMenu.hidden) setMenuOpen(false);
  });
}

// Sub menu "Tools Admin": hover sudah ditangani CSS; klik untuk buka/tutup
// (berguna di perangkat sentuh / keyboard).
const menuGroupToggle = document.querySelector('.menu-group-toggle');
if (menuGroupToggle) {
  menuGroupToggle.addEventListener('click', () => {
    const group = menuGroupToggle.closest('.menu-group');
    const open = group.classList.toggle('is-open');
    menuGroupToggle.setAttribute('aria-expanded', String(open));
  });
}

// Sesuaikan menu & aksi dengan Level hak akses sesi:
// 1 = Full Akses, 2 = Full Akses tanpa menu User, 5 = hanya view tanpa menu User.
if (sessionInfo) {
  fetch('/api/session', { headers: { Accept: 'application/json' }, cache: 'no-store' })
    .then((response) => response.json())
    .then((body) => {
      if (!body || !body.loggedIn) {
        sessionInfo.textContent = 'Belum login';
        return;
      }
      const level = Number(body.level) || 1;
      sessionInfo.textContent = `${body.userId} · ${body.levelLabel || `Level ${level}`}`;
      document.body.dataset.level = String(level);
      if (level !== 1) {
        document.querySelectorAll(
          '.main-menu a[href="/MasterUsers"], .main-menu a[href="/TraceLog"], .main-menu a[href="/BrowserQuery"], .main-menu a[href="/Control"]',
        ).forEach((link) => {
          link.hidden = true;
          link.style.display = 'none';
        });
        // Seluruh isi Tools Admin hanya untuk level 1: sembunyikan sub menunya.
        const toolsGroup = document.querySelector('.main-menu .menu-group');
        if (toolsGroup) {
          toolsGroup.hidden = true;
          toolsGroup.style.display = 'none';
        }
      }
      if (level === 5) {
        document.body.classList.add('view-only');
      }
    })
    .catch(() => { sessionInfo.textContent = ''; });
}
