'use strict';

const fs = require('node:fs');
const path = require('node:path');

const USERNAME = /^[a-zA-Z0-9][a-zA-Z0-9._-]{2,31}$/;

function readRegular(file) {
  const stat = fs.lstatSync(file);
  if (!stat.isFile()) throw new Error('Arquivo de configuração inválido.');
  return { contents: fs.readFileSync(file, 'utf8'), stat };
}

function loadCustom(file) {
  let regular;
  try { regular = readRegular(file); }
  catch (error) { if (error.code === 'ENOENT') return null; throw error; }
  const data = JSON.parse(regular.contents);
  if (!data || !/^[a-f0-9]{32}$/i.test(data.salt ?? '') || !/^[a-f0-9]{128}$/i.test(data.hash ?? '')) {
    throw new Error('A senha personalizada não pôde ser validada; nada foi alterado.');
  }
  return { ...regular, data };
}

function writeAtomic(file, contents, stat) {
  const dir = fs.mkdtempSync(path.join(path.dirname(file), '.lumex-user-'));
  const temp = path.join(dir, 'credential');
  try {
    const fd = fs.openSync(temp, 'wx', 0o600);
    try {
      fs.fchownSync(fd, stat.uid, stat.gid);
      fs.writeFileSync(fd, contents, 'utf8');
      fs.fsyncSync(fd);
    } finally { fs.closeSync(fd); }
    fs.renameSync(temp, file);
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

function changePanelUsername(envFile, authFile, username) {
  if (!USERNAME.test(username ?? '')) throw new Error('Use de 3 a 32 letras, números, pontos, hífens ou sublinhados; comece com letra ou número.');
  const config = readRegular(envFile);
  const custom = loadCustom(authFile);
  const retained = config.contents.replace(/^[\t ]*(?:export[\t ]+)?DT_PANEL_USER[\t ]*=.*(?:\r?\n|$)/gm, '');
  if (custom) {
    writeAtomic(authFile, JSON.stringify({ ...custom.data, user: username }, null, 2) + '\n', custom.stat);
  }
  writeAtomic(envFile, retained.replace(/\n?$/, '\n') + `DT_PANEL_USER=${username}\n`, config.stat);
}

if (require.main === module) {
  try {
    const [operation, first, second, third] = process.argv.slice(2);
    if (operation === 'change' && first && second && third) changePanelUsername(first, second, third);
    else if (operation === 'show' && first) process.stdout.write(loadCustom(first)?.data.user || '');
    else throw new Error('Operação de usuário inválida.');
  } catch (error) {
    console.error('Usuário do painel:', error instanceof SyntaxError ? 'arquivo de credenciais inválido' : error.message);
    process.exitCode = 1;
  }
}

module.exports = { changePanelUsername };
