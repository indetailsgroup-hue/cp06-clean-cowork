import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const DEFAULT_PROJECT = 'chromium';
const DEFAULT_SPEC_PATH = 'e2e/runtimeTabs.smoke.spec.ts';

function readArgValue(flagName) {
  const exactIndex = process.argv.findIndex((argument) => argument === flagName);
  if (exactIndex >= 0) {
    return process.argv[exactIndex + 1]?.trim() || null;
  }

  const prefix = `${flagName}=`;
  const inlineArgument = process.argv.find((argument) => argument.startsWith(prefix));
  if (inlineArgument) {
    return inlineArgument.slice(prefix.length).trim() || null;
  }

  return null;
}

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

const project = readArgValue('--project') || DEFAULT_PROJECT;
const specPath = readArgValue('--spec') || DEFAULT_SPEC_PATH;
const runtimeSmokeReportPath = readArgValue('--report-file')
  || process.env.PILOT_RUNTIME_SMOKE_EVIDENCE_PATH?.trim()
  || null;
const smokeCommandArgs = ['playwright', 'test', specPath, `--project=${project}`];
const smokeCommand = `npx ${smokeCommandArgs.join(' ')}`;

async function writeRuntimeSmokeReport(report) {
  if (!runtimeSmokeReportPath) {
    return null;
  }

  const resolvedPath = resolve(runtimeSmokeReportPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

function runRuntimeSmoke() {
  return new Promise((resolve, reject) => {
    console.log('\n==> Runtime browser smoke');

    const child = spawn('npx', smokeCommandArgs, {
      stdio: 'inherit',
      shell: true,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`Runtime browser smoke failed with exit code ${code ?? 'unknown'}`));
    });
  });
}

async function main() {
  const report = {
    schemaVersion: 1,
    startedAt: new Date().toISOString(),
    completedAt: null,
    generatedAt: null,
    project,
    spec: specPath,
    command: smokeCommand,
    overallStatus: 'passed',
    error: null,
  };
  let verificationError = null;
  let reportWritePath = null;

  try {
    await runRuntimeSmoke();
  } catch (error) {
    verificationError = error;
  }

  report.completedAt = new Date().toISOString();
  report.generatedAt = report.completedAt;
  report.overallStatus = verificationError ? 'failed' : 'passed';
  report.error = verificationError ? getErrorMessage(verificationError) : null;

  try {
    reportWritePath = await writeRuntimeSmokeReport(report);
    if (reportWritePath) {
      console.log(`Wrote runtime smoke report to ${reportWritePath}`);
    }
  } catch (reportWriteError) {
    if (verificationError) {
      console.error(getErrorMessage(reportWriteError));
    } else {
      throw reportWriteError;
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