// Runs once before the tests: builds the web app and the program, and makes a database with two accounts that every test starts from a copy of.
import { mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { MADE, PROGRAM, START, password, run, zone } from './fitplate.js';

export default () => {
  mkdirSync(MADE, { recursive: true });
  execFileSync('npm', ['run', 'build', '--silent'], { cwd: new URL('../web/app', import.meta.url), stdio: ['ignore', 'ignore', 'inherit'] });
  execFileSync('go', ['build', '-o', PROGRAM, './cmd/fitplate'], { cwd: new URL('..', import.meta.url), stdio: 'inherit' });
  for (const end of ['', '-wal', '-shm']) rmSync(START + end, { force: true });
  for (const name of ['Ama', 'Kofi']) run(START, ['user', 'add', '-name', name, '-email', `${name.toLowerCase()}@example.com`, '-timezone', zone], `${password}\n${password}\n`);
};
