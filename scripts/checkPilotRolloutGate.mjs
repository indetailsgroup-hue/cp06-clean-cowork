import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { config as loadEnv } from 'dotenv';

import { DEFAULT_PILOT_PACKET_JSON_PATH } from './lib/pilotRolloutPacket.mjs';
import {
  buildPilotRolloutApprovalUpdatesTemplate,
  evaluatePilotRolloutGate,
  renderPilotRolloutGateSummary,
} from './lib/pilotRolloutGate.mjs';

loadEnv();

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

function hasFlag(flagName) {
  return process.argv.includes(flagName);
}

function parseJsonFileContents(raw) {
  return JSON.parse(raw.replace(/^\uFEFF/, ''));
}

async function writeJsonFile(filePath, value) {
  const resolvedPath = resolve(filePath);
  await mkdir(dirname(resolvedPath), { recursive: true });
  await writeFile(resolvedPath, `${JSON.stringify(value, null, 2)}\n`, 'utf8');
  return resolvedPath;
}

async function main() {
  const packetPath = readArgValue('--packet') || DEFAULT_PILOT_PACKET_JSON_PATH;
  const mode = readArgValue('--mode') || 'go-no-go';
  const jsonOutput = hasFlag('--json');
  const updatesTemplateOutputPath = readArgValue('--updates-template-output');
  const raw = await readFile(packetPath, 'utf8');
  const packet = parseJsonFileContents(raw);
  const result = evaluatePilotRolloutGate(packet, { mode });

  if (updatesTemplateOutputPath) {
    const templatePath = await writeJsonFile(
      updatesTemplateOutputPath,
      buildPilotRolloutApprovalUpdatesTemplate(result),
    );
    console.log(`Wrote pending approval updates template to ${templatePath}`);
  }

  if (jsonOutput) {
    console.log(JSON.stringify(result, null, 2));
  } else {
    console.log(renderPilotRolloutGateSummary(result));
  }

  if (!result.ready) {
    process.exit(1);
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});