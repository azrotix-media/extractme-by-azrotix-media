(() => {
  const root = document.getElementById('cb-root');
  if (!root) return;

  // Theme persistence (light / dark)
  const savedTheme = localStorage.getItem('extractme_cb_theme');
  if (savedTheme === 'dark' || savedTheme === 'light') root.dataset.theme = savedTheme;

  const themeBtn = document.getElementById('theme-toggle');
  const sunIcon = document.getElementById('icon-sun');
  const moonIcon = document.getElementById('icon-moon');

  function syncThemeIcons() {
    const dark = root.dataset.theme === 'dark';
    if (sunIcon) sunIcon.style.display = dark ? 'block' : 'none';
    if (moonIcon) moonIcon.style.display = dark ? 'none' : 'block';
  }
  syncThemeIcons();

  if (themeBtn) {
    themeBtn.addEventListener('click', (e) => {
      const next = root.dataset.theme === 'dark' ? 'light' : 'dark';
      const apply = () => {
        root.dataset.theme = next;
        localStorage.setItem('extractme_cb_theme', next);
        syncThemeIcons();
      };
      if (!document.startViewTransition || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        apply();
        return;
      }
      const x = e.clientX || window.innerWidth / 2;
      const y = e.clientY || window.innerHeight / 2;
      const r = Math.hypot(Math.max(x, window.innerWidth - x), Math.max(y, window.innerHeight - y));
      const t = document.startViewTransition(apply);
      t.ready.then(() => {
        document.documentElement.animate(
          { clipPath: [`circle(0px at ${x}px ${y}px)`, `circle(${r}px at ${x}px ${y}px)`] },
          { duration: 460, easing: 'cubic-bezier(0.22, 1, 0.36, 1)', pseudoElement: '::view-transition-new(root)' }
        );
      });
    });
  }

  // 3-Day Flip Countdown (persisted per visitor for 3 days)
  const STORAGE_KEY = 'extractme_launch_target_ts';
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
  let targetTs = Number(localStorage.getItem(STORAGE_KEY));
  if (!targetTs || Number.isNaN(targetTs) || targetTs <= Date.now()) {
    targetTs = Date.now() + THREE_DAYS_MS;
    localStorage.setItem(STORAGE_KEY, String(targetTs));
  }

  const units = {
    days: { valEl: document.getElementById('flip-days'), cardEl: document.getElementById('card-days'), prev: '' },
    hours: { valEl: document.getElementById('flip-hours'), cardEl: document.getElementById('card-hours'), prev: '' },
    mins: { valEl: document.getElementById('flip-mins'), cardEl: document.getElementById('card-mins'), prev: '' },
    secs: { valEl: document.getElementById('flip-secs'), cardEl: document.getElementById('card-secs'), prev: '' },
  };

  function setUnit(key, num) {
    const u = units[key];
    if (!u || !u.valEl || !u.cardEl) return;
    const str = String(num).padStart(2, '0');
    if (u.prev !== str) {
      u.valEl.textContent = str;
      u.cardEl.classList.remove('is-flipping');
      void u.cardEl.offsetWidth;
      u.cardEl.classList.add('is-flipping');
      u.prev = str;
    }
  }

  function tickCountdown() {
    const diff = Math.max(0, targetTs - Date.now());
    const d = Math.floor(diff / (24 * 60 * 60 * 1000));
    const h = Math.floor((diff / (60 * 60 * 1000)) % 24);
    const m = Math.floor((diff / (60 * 1000)) % 60);
    const s = Math.floor((diff / 1000) % 60);
    setUnit('days', d);
    setUnit('hours', h);
    setUnit('mins', m);
    setUnit('secs', s);
  }
  tickCountdown();
  setInterval(tickCountdown, 1000);

  // Dashboard Sneak-Peek Dock Switcher
  const dockBtns = Array.from(document.querySelectorAll('.dash-dock-btn'));
  const dashViews = Array.from(document.querySelectorAll('[data-dash-panel]'));
  const dashTitle = document.getElementById('dash-view-title');
  const TITLES = {
    overview: 'Workspace Overview · Sneak Peek',
    discover: 'Dynamic Field Discovery · Auto-Detected',
    results: 'Editable Spreadsheet · Verified Output',
  };
  dockBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      const target = btn.getAttribute('data-dash-tab') || 'overview';
      dockBtns.forEach((b) => b.classList.toggle('is-active', b === btn));
      dashViews.forEach((p) => {
        p.style.display = p.getAttribute('data-dash-panel') === target ? 'block' : 'none';
      });
      if (dashTitle && TITLES[target]) dashTitle.textContent = TITLES[target];
    });
  });

  // Scroll Reveal
  const reveals = document.querySelectorAll('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('is-in');
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08 }
    );
    reveals.forEach((el) => io.observe(el));
  } else {
    reveals.forEach((el) => el.classList.add('is-in'));
  }

  // Toast helper
  const toastEl = document.getElementById('toast');
  let toastTimer = null;
  function showToast(msg) {
    if (!toastEl) return;
    toastEl.textContent = msg;
    toastEl.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastEl.classList.remove('is-visible'), 3200);
  }

  // Copy email button
  const copyBtn = document.getElementById('copy-email-btn');
  if (copyBtn) {
    copyBtn.addEventListener('click', async () => {
      try {
        await navigator.clipboard.writeText('contact@azrotixmedia.in');
        showToast('Copied contact@azrotixmedia.in');
      } catch {
        showToast('Email: contact@azrotixmedia.in');
      }
    });
  }

  // Contact form submission
  const contactForm = document.getElementById('contact-form');
  if (contactForm) {
    contactForm.addEventListener('submit', (e) => {
      e.preventDefault();
      const name = (document.getElementById('c-name')?.value || '').trim();
      const email = (document.getElementById('c-email')?.value || '').trim();
      const subject = (document.getElementById('c-subject')?.value || 'ExtractMe Launch Inquiry').trim();
      const message = (document.getElementById('c-message')?.value || '').trim();
      if (!name || !email || !message) {
        showToast('Please fill in your name, email, and message.');
        return;
      }
      const mailto = `mailto:contact@azrotixmedia.in?subject=${encodeURIComponent(`[ExtractMe] ${subject}`)}&body=${encodeURIComponent(`From: ${name} (${email})\n\n${message}`)}`;
      window.location.href = mailto;
      showToast('Opening your email client to send message...');
      contactForm.reset();
    });
  }
})();
