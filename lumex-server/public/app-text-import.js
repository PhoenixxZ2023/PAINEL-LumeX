'use strict';

(function (global) {
  const labels = Object.freeze({
    LBL_BTN_START: 'Conectar',
    LBL_BTN_STOP: 'Desconectar',
    LBL_RECORD: 'Registros',
    LBL_USERNAME: 'Usuário',
    LBL_PASSWORD: 'Senha',
    LBL_STATE_CONNECTED: 'Conectado',
    LBL_STATE_DISCONNECTED: 'Desconectado',
    LBL_STATE_CONNECTING: 'Conectando',
    LBL_SERVERS: 'Servidores',
    LBL_REFRESH: 'Atualizar',
  });

  const trim = s => s.replace(/^[\x00-\x20]+|[\x00-\x20]+$/g, '');

  function prepare(payload, existing) {
    const input = Array.isArray(payload) ? payload : payload?.data ?? payload?.texts;
    if (!Array.isArray(input)) throw new Error('O arquivo não contém uma lista de textos.');
    const present = new Set(existing.map(row => typeof row?.label === 'string' ? trim(row.label) : ''));
    const additions = [];
    let skipped = 0;
    let preserved = 0;
    for (const row of input) {
      const label = typeof row?.label === 'string' ? trim(row.label) : '';
      const raw = typeof row?.text === 'string' ? row.text : '';
      const text = trim(raw);
      if (!Object.hasOwn(labels, label) || !text || text.length > 80 || /[<>{}%\x00-\x1f\x7f-\x9f\u2028\u2029]/u.test(raw)) {
        skipped++;
      } else if (present.has(label)) {
        preserved++;
      } else {
        additions.push({ label, text });
        present.add(label);
      }
    }
    return { additions, skipped, preserved };
  }

  const api = Object.freeze({ labels, prepare });
  if (typeof module === 'object' && module.exports) module.exports = api;
  else global.LumeXTextImport = api;
})(globalThis);
