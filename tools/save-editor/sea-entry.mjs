// Single-executable entry point for the portable Windows editor build.

import { runCli } from './cli.mjs';
import { runServer } from './server.mjs';

const CLI_COMMANDS = new Set(['inspect', 'patch', 'copy']);

async function main() {
  const argv = process.argv.slice(2);
  if (CLI_COMMANDS.has(argv[0])) {
    await runCli(argv);
    return;
  }
  await runServer(argv);
}

main().catch((error) => {
  console.error(`Error: ${error.message}`);
  process.exitCode = 1;
});
