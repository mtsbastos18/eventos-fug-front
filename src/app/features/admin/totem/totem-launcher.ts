/**
 * Atalho do totem para Windows (.bat), gerado no navegador com o evento já embutido.
 *
 * Uma página não consegue pular a janela de impressão do Windows; quem pula é o
 * Chrome/Edge aberto com `--kiosk-printing`, que manda tudo direto para a
 * impressora padrão. Este .bat abre a tela do totem desse jeito, num perfil
 * próprio (assim a flag vale mesmo com outra janela do navegador aberta e o
 * login do totem fica salvo). Guia completo: eventos_fug/deploy/totem/LEIA-ME.md.
 */

/** O `cmd` lê o .bat na página de código do console: acentos e símbolos especiais viram lixo ou comando. */
function toBatchSafe(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^A-Za-z0-9 .,:()\-_/]/g, '')
    .trim();
}

export function buildTotemLauncher(totemUrl: string, eventId: number, eventTitle: string): string {
  const title = toBatchSafe(eventTitle) || `Evento ${eventId}`;
  const lines = [
    '@echo off',
    'REM ============================================================================',
    'REM  Storia Eventos - Modo Totem',
    `REM  Evento: ${title} (id ${eventId})`,
    'REM',
    'REM  Abre a tela do totem em tela cheia e IMPRIME DIRETO na impressora padrao',
    'REM  do Windows, sem a janela de impressao (--kiosk-printing).',
    'REM',
    'REM  Antes: a impressora da etiqueta precisa ser a IMPRESSORA PADRAO do Windows',
    'REM  e o papel no driver precisa ser o da etiqueta (ex.: 29 x 90 mm).',
    'REM  Para sair do totem: Alt+F4.',
    'REM ============================================================================',
    '',
    `set "URL=${totemUrl}"`,
    'set "PERFIL=%LOCALAPPDATA%\\StoriaTotem"',
    '',
    'set "CHROME="',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME=%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined CHROME if exist "%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME=%ProgramFiles(x86)%\\Google\\Chrome\\Application\\chrome.exe"',
    'if not defined CHROME if exist "%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe" set "CHROME=%LOCALAPPDATA%\\Google\\Chrome\\Application\\chrome.exe"',
    '',
    'if defined CHROME (',
    '  start "" "%CHROME%" --user-data-dir="%PERFIL%" --kiosk --kiosk-printing --disable-pinch --overscroll-history-navigation=0 --no-first-run "%URL%"',
    '  exit /b 0',
    ')',
    '',
    'REM Sem Chrome: Microsoft Edge (ja vem no Windows), que aceita as mesmas opcoes.',
    'set "EDGE=%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if not exist "%EDGE%" set "EDGE=%ProgramFiles%\\Microsoft\\Edge\\Application\\msedge.exe"',
    'if exist "%EDGE%" (',
    '  start "" "%EDGE%" --user-data-dir="%PERFIL%" --kiosk --kiosk-printing --edge-kiosk-type=fullscreen --no-first-run "%URL%"',
    '  exit /b 0',
    ')',
    '',
    'echo Nao encontrei o Google Chrome nem o Microsoft Edge neste computador.',
    'pause',
    'exit /b 1',
  ];
  // O cmd do Windows exige CRLF; com LF puro alguns blocos ( ... ) quebram.
  return lines.join('\r\n') + '\r\n';
}

/** Gera e baixa o .bat do evento. A URL respeita o domínio/base href em que o admin está aberto. */
export function downloadTotemLauncher(eventId: number, eventTitle: string): void {
  const totemUrl = new URL(`admin/events/${eventId}/totem`, document.baseURI).href;
  const content = buildTotemLauncher(totemUrl, eventId, eventTitle);
  const blob = new Blob([content], { type: 'application/octet-stream' });
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = `totem-evento-${eventId}.bat`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}
