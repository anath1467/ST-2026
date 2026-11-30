// Choose a test command and save its output.
const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const projectRoot = path.resolve(__dirname, '../../..');
// The first argument selects the command. The rest select its options.
const mode = process.argv[2];
const options = process.argv.slice(3);
const command = chooseCommand();

if (options.includes('--check')) {
  // The check option verifies the script exists without running it.
  if (!fs.existsSync(command.args[0])) throw new Error('Missing executable: ' + command.args[0]);
  console.log(mode + ': command and dependencies ready');
} else {
  runCommand(command);
}

function chooseCommand() {
  // Start the local site at the address the storage tests use.
  if (mode === 'site') {
    const viteScript = path.join(path.dirname(require.resolve('vite/package.json')), 'bin/vite.js');
    const args = [viteScript, '--host', '127.0.0.1', '--port', '5175', '--strictPort', '--mode', 'lo2-evidence'];
    return { args };
  }

  if (mode === 'browser') {
    const browserScriptName = options.includes('timing') ? 'browser-timing' : 'browser-storage';
    return { args: [path.join(__dirname, browserScriptName + '.cjs')], logName: browserScriptName + '.txt' };
  }

  if (mode === 'all') {
    const vitestScript = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
    return { args: [vitestScript, 'run', '--config', 'software-testing-tests/vitest.all.config.ts'], logName: 'all-vitest.txt' };
  }

  if (mode === 'tools') {
    const vitestScript = path.join(path.dirname(require.resolve('vitest/package.json')), 'vitest.mjs');
    const runPersistenceChecks = options.includes('persistence');
    const testFileName = runPersistenceChecks ? 'persistence-follow-up.test.ts' : 'stub-controls.test.ts';
    const reportFileName = runPersistenceChecks ? 'persistence-follow-up.json' : 'browser/stub-controls.json';
    const outputFolder = process.env.NOODLE_TEST_OUTPUT_DIR || 'submission/test-outputs';
    const args = [
      vitestScript, 'run', '--config', 'software-testing-tests/tests/validation/vitest.config.ts',
      // Show the individual tests even when the single-file run is piped to a log.
      testFileName, '--reporter=tree', '--reporter=json', '--outputFile.json=' + path.join(outputFolder, reportFileName),
    ];
    return { args, logName: testFileName.replace('.test.ts', '.txt') };
  }

  console.error('Use npm run dev:testing, npm run test:browser or npm run test:tools.');
  process.exit(1);
}

function runCommand(command) {
  const env = { ...process.env };
  if (mode === 'site' || options.includes('timing')) {
    // Clear the account settings so this run uses local storage.
    env.VITE_SUPABASE_URL = '';
    env.VITE_SUPABASE_ANON_KEY = '';
  }

  const logFolder = path.join(projectRoot, mode === 'all' ? 'submission/test-outputs' : '.tmp/browser-check-logs');
  fs.mkdirSync(logFolder, { recursive: true });
  if (process.platform === 'win32') {
    // Keep temporary test files inside the project on Windows.
    env.TEMP = path.join(projectRoot, '.tmp');
    env.TMP = env.TEMP;
  }

  const logStream = command.logName ? fs.createWriteStream(path.join(logFolder, command.logName)) : null;
  const childProcess = spawn(process.execPath, command.args, { cwd: projectRoot, env, stdio: ['inherit', 'pipe', 'pipe'] });
  copyOutput(childProcess.stdout, process.stdout, logStream);
  copyOutput(childProcess.stderr, process.stderr, logStream);
  childProcess.on('error', (error) => console.error(error.message));
  childProcess.on('close', (exitCode) => {
    // Return the test's exit code so a failure reaches the caller.
    process.exitCode = exitCode ?? 1;
    if (logStream) {
      logStream.end();
      console.log('Log: ' + path.relative(projectRoot, path.join(logFolder, command.logName)));
    }
  });

  // Stop the child process when the user stops this command.
  process.on('SIGINT', () => childProcess.kill('SIGINT'));
  process.on('SIGTERM', () => childProcess.kill('SIGTERM'));
}

function copyOutput(input, terminal, logStream) {
  input.on('data', (message) => {
    terminal.write(message);
    if (logStream) logStream.write(message);
  });
}
