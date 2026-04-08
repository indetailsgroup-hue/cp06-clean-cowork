import { spawn } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';

const includeSmoke = process.argv.includes('--include-smoke');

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

const verificationReportPath = readArgValue('--report-file')
  || process.env.PILOT_CONTROL_PLANE_EVIDENCE_PATH?.trim()
  || null;

function getErrorMessage(error) {
  return error instanceof Error ? error.message : String(error);
}

async function writeVerificationReport(report) {
  if (!verificationReportPath) {
    return null;
  }

  const resolvedPath = resolve(verificationReportPath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(report, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

function runStep(step) {
  return new Promise((resolve, reject) => {
    const startedAt = new Date().toISOString();
    console.log(`\n==> ${step.label}`);

    const child = spawn(step.command, {
      stdio: 'inherit',
      shell: true,
    });

    child.on('error', reject);
    child.on('exit', (code) => {
      if (code === 0) {
        resolve({
          key: step.key,
          label: step.label,
          command: step.command,
          status: 'passed',
          startedAt,
          completedAt: new Date().toISOString(),
          error: null,
        });
        return;
      }

      reject(new Error(`${step.label} failed with exit code ${code ?? 'unknown'}`));
    });
  });
}

async function main() {
  const verificationSteps = [
    {
      key: 'typescript_check',
      label: 'TypeScript check',
      command: 'npm run lint',
    },
    {
      key: 'focused_regressions',
      label: 'Focused control-plane regressions',
      command: 'npm run test:control-plane',
    },
    ...(includeSmoke
      ? [
        {
          key: 'smoke_preflight',
          label: 'Control-plane live smoke preflight',
          command: 'npm run preflight:control-plane:smoke',
        },
        {
          key: 'live_smoke',
          label: 'Live control-plane smoke',
          command: 'npm run supabase:smoke-control-plane',
        },
      ]
      : []),
    {
      key: 'browser_e2e_preflight',
      label: 'Control-plane browser e2e preflight',
      command: 'npm run preflight:control-plane:e2e',
    },
    {
      key: 'browser_e2e',
      label: 'Live control-plane browser e2e',
      command: 'npm run e2e:control-plane',
    },
  ];
  const cleanupStep = {
    key: 'cleanup_smoke_data',
    label: 'Cleanup smoke control-plane data',
    command: 'npm run supabase:cleanup-control-plane-smoke -- --apply',
  };
  const report = {
    schemaVersion: 1,
    startedAt: new Date().toISOString(),
    completedAt: null,
    generatedAt: null,
    mode: includeSmoke ? 'full' : 'browser-e2e',
    includeSmoke,
    overallStatus: 'passed',
    steps: [],
    cleanup: {
      attempted: false,
      key: cleanupStep.key,
      label: cleanupStep.label,
      command: cleanupStep.command,
      status: 'not_run',
      startedAt: null,
      completedAt: null,
      error: null,
    },
    verificationError: null,
    cleanupError: null,
  };
  let verificationError = null;
  let cleanupError = null;
  let reportWritePath = null;

  try {
    for (const step of verificationSteps) {
      try {
        const result = await runStep(step);
        report.steps.push(result);
      } catch (error) {
        const failedResult = {
          key: step.key,
          label: step.label,
          command: step.command,
          status: 'failed',
          startedAt: null,
          completedAt: new Date().toISOString(),
          error: getErrorMessage(error),
        };
        report.steps.push(failedResult);
        throw error;
      }
    }
  } catch (error) {
    verificationError = error;
  }

  try {
    const cleanupResult = await runStep(cleanupStep);
    report.cleanup = {
      attempted: true,
      ...cleanupResult,
    };
  } catch (cleanupFailure) {
    cleanupError = cleanupFailure;
    report.cleanup = {
      attempted: true,
      key: cleanupStep.key,
      label: cleanupStep.label,
      command: cleanupStep.command,
      status: 'failed',
      startedAt: null,
      completedAt: new Date().toISOString(),
      error: getErrorMessage(cleanupFailure),
    };
    if (verificationError) {
      console.error(getErrorMessage(cleanupFailure));
    }
  }

  report.completedAt = new Date().toISOString();
  report.generatedAt = report.completedAt;
  report.overallStatus = verificationError || cleanupError ? 'failed' : 'passed';
  report.verificationError = verificationError ? getErrorMessage(verificationError) : null;
  report.cleanupError = cleanupError ? getErrorMessage(cleanupError) : null;

  try {
    reportWritePath = await writeVerificationReport(report);
    if (reportWritePath) {
      console.log(`Wrote control-plane verification report to ${reportWritePath}`);
    }
  } catch (reportWriteError) {
    if (verificationError || cleanupError) {
      console.error(getErrorMessage(reportWriteError));
    } else {
      throw reportWriteError;
    }
  }

  if (verificationError) {
    throw verificationError;
  }

  if (cleanupError) {
    throw cleanupError;
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});