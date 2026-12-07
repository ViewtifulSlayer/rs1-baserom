const useColor = process.stdout.isTTY && !process.env.NO_COLOR;

const codes = {
  reset: '\x1b[0m',
  dim: '\x1b[2m',
  red: '\x1b[31m',
  green: '\x1b[32m',
  yellow: '\x1b[33m',
  cyan: '\x1b[36m',
  bold: '\x1b[1m'
};

function paint(code, text) {
  return useColor ? `${codes[code]}${text}${codes.reset}` : text;
}

export function heading(text) {
  console.log(`\n${paint('bold', text)}`);
}

export function rule() {
  console.log(paint('dim', '-'.repeat(72)));
}

export function kv(key, value, width = 24) {
  console.log(`  ${String(key).padEnd(width)} ${value}`);
}

export function bullet(text) {
  console.log(`  - ${text}`);
}

export function ok(text) {
  console.log(`${paint('green', 'OK')}    ${text}`);
}

export function warn(text) {
  console.log(`${paint('yellow', 'WARN')}  ${text}`);
}

export function fail(text) {
  console.log(`${paint('red', 'FAIL')}  ${text}`);
}

export function blocked(text) {
  console.log(`${paint('yellow', 'BLOCKED')} ${text}`);
}

export function info(text) {
  console.log(`${paint('cyan', 'INFO')}  ${text}`);
}

export function dim(text) {
  console.log(paint('dim', `  ${text}`));
}

export function printJson(value) {
  console.log(JSON.stringify(value, null, 2));
}

export function exitCodeFor(result) {
  if (result.blocked) return 2;
  if (!result.ok) return 1;
  return 0;
}
