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

// O seletor nativo continua disponível em navegadores sem diálogo modal.
document.addEventListener('DOMContentLoaded', () => {
  const picker = document.getElementById('skinPicker');
  if (!picker || typeof picker.showModal !== 'function') return;
  const trigger = document.getElementById('skinButton');
  const select = document.getElementById('panelAppearance');
  const buttons = picker.querySelectorAll('[data-skin]');
  function sync() {
    const name = select.selectedOptions[0].textContent;
    trigger.querySelector('span').textContent = name;
    trigger.setAttribute('aria-label', 'Tema do painel, atual ' + name);
    trigger.title = name;
    for (const button of buttons) button.setAttribute('aria-pressed', String(button.dataset.skin === select.value));
  }
  sync();
  select.parentElement.hidden = true;
  trigger.hidden = false;
  select.addEventListener('change', sync);
  window.addEventListener('storage', sync);
  trigger.addEventListener('click', () => {
    picker.showModal();
    picker.querySelector('[aria-pressed=true]').focus({preventScroll:true});
  });
  picker.addEventListener('keydown', event => event.stopPropagation());
  picker.addEventListener('click', event => {
    const choice = event.target.closest('[data-skin]');
    if (choice) {
      select.value = choice.dataset.skin;
      select.dispatchEvent(new Event('change'));
    } else if (event.target === picker) {
      const r = picker.getBoundingClientRect();
      if (event.clientX >= r.left && event.clientX <= r.right && event.clientY >= r.top && event.clientY <= r.bottom) return;
    } else if (event.target.id !== 'skinClose') return;
    picker.close();
  });
});
