const { spawnSync } = require('node:child_process');
const { readdirSync, statSync } = require('node:fs');
const path = require('node:path');

function findTests(directory) {
  return readdirSync(directory).flatMap((name) => {
    const file = path.join(directory, name);
    if (statSync(file).isDirectory()) return findTests(file);
    return name.endsWith('.test.js') ? [file] : [];
  });
}

const selected = process.argv.slice(2);
const files = selected.length ? selected : findTests('test').sort();
const result = spawnSync(process.execPath, ['--env-file-if-exists=.env.local', '--test', '--test-concurrency=1', ...files], {
  cwd: path.resolve(__dirname, '..'),
  stdio: 'inherit',
});
process.exitCode = result.status ?? 1;
