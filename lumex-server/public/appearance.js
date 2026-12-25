(() => {
  const key = 'lumex.panel.appearance';
  const choices = ['carbono', 'orbita', 'essencial'];
  function readPreference() {
    try {
      const saved = localStorage.getItem(key);
      if (choices.includes(saved)) return saved;
      if (saved === 'light' || (saved === 'system' && window.matchMedia('(prefers-color-scheme: light)').matches)) return 'essencial';
    } catch { /* Armazenamento indisponível. */ }
    return 'carbono';
  }
  function apply(value) {
    const root = document.documentElement;
    root.dataset.panelSkin = value;
    root.dataset.panelTheme = value === 'essencial' ? 'light' : 'dark';
  }
  apply(readPreference());
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('panelAppearance');
    if (select) {
      select.value = document.documentElement.dataset.panelSkin;
      select.addEventListener('change', () => {
        if (!choices.includes(select.value)) return;
        apply(select.value);
        try { localStorage.setItem(key, select.value); } catch { /* Só nesta página. */ }
      });
    }
    window.addEventListener('storage', event => {
      if (event.key !== key && event.key !== null) return;
      const value = readPreference();
      apply(value);
      if (select) select.value = value;
    });
  });
})();
