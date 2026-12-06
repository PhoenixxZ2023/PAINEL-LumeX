(() => {
  const key = 'lumex.panel.appearance';
  const choices = ['system', 'light', 'dark'];
  const system = window.matchMedia('(prefers-color-scheme: dark)');
  let preference = 'system';

  function readPreference() {
    try {
      const stored = localStorage.getItem(key);
      return choices.includes(stored) ? stored : 'system';
    } catch {
      return 'system';
    }
  }

  function applyTheme() {
    document.documentElement.dataset.panelTheme = preference === 'system'
      ? (system.matches ? 'dark' : 'light')
      : preference;
  }

  preference = readPreference();
  applyTheme();
  system.addEventListener('change', applyTheme);
  document.addEventListener('DOMContentLoaded', () => {
    const select = document.getElementById('panelAppearance');
    if (!select) return;
    select.value = preference;
    select.addEventListener('change', () => {
      if (!choices.includes(select.value)) return;
      preference = select.value;
      applyTheme();
      try {
        localStorage.setItem(key, preference);
      } catch {
        // A escolha ainda vale nesta página se o navegador bloquear o armazenamento.
      }
    });
    window.addEventListener('storage', (event) => {
      if (event.key !== key && event.key !== null) return;
      preference = readPreference();
      select.value = preference;
      applyTheme();
    });
  });
})();
