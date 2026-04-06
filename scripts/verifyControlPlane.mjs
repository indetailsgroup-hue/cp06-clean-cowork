import { spawn } from 'node:child_process';

const includeSmoke = process.argv.includes('--include-smoke');

function runStep(label, command) {
  return new Promise((resolve, reject) => {
    console.log(`\n==> ${label}`);

    const child = spawn(command, {
      stdio: 'inherit',
      shell: true,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${label} failed with exit code ${code ?? 'unknown'}`));
    });
  });
}

async function main() {
  let verificationError = null;

  try {
    await runStep('TypeScript check', 'npm run lint');
    await runStep('Focused control-plane regressions', 'npm run test:control-plane');
    if (includeSmoke) {
      await runStep('Control-plane live smoke preflight', 'npm run preflight:control-plane:smoke');
      await runStep('Live control-plane smoke', 'npm run supabase:smoke-control-plane');
    }
    await runStep('Control-plane browser e2e preflight', 'npm run preflight:control-plane:e2e');
    await runStep('Live control-plane browser e2e', 'npm run e2e:control-plane');
  } catch (error) {
    verificationError = error;
  }

  try {
    await runStep('Cleanup smoke control-plane data', 'npm run supabase:cleanup-control-plane-smoke -- --apply');
  } catch (cleanupError) {
    if (verificationError) {
      console.error(cleanupError instanceof Error ? cleanupError.message : cleanupError);
    } else {
      throw cleanupError;
    }
  }

  if (verificationError) {
    throw verificationError;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});