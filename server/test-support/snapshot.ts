import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';

const isRecord = (value: unknown): value is Record<string, unknown> => typeof value === 'object' && value !== null && !Array.isArray(value);

export function describeDifferences(expected: unknown, actual: unknown, path = '$'): string[] {
  if (isRecord(expected) && isRecord(actual)) {
    return [...new Set([...Object.keys(expected), ...Object.keys(actual)])].flatMap((key) => {
      const childPath = `${path}[${JSON.stringify(key)}]`;
      if (!(key in actual)) return [`- ${childPath} removed: ${JSON.stringify(expected[key])}`];
      if (!(key in expected)) return [`+ ${childPath} added: ${JSON.stringify(actual[key])}`];
      return describeDifferences(expected[key], actual[key], childPath);
    });
  }
  if (Array.isArray(expected) && Array.isArray(actual) && expected.every((item) => typeof item === 'string') && actual.every((item) => typeof item === 'string')) {
    const removed = expected.filter((item) => !actual.includes(item)).map((item) => `- ${path} removed: ${item}`);
    const added = actual.filter((item) => !expected.includes(item)).map((item) => `+ ${path} added: ${item}`);
    const reordered = !removed.length && !added.length && JSON.stringify(expected) !== JSON.stringify(actual) ? [`~ ${path} same entries in a different order`] : [];
    return [...removed, ...added, ...reordered];
  }
  return JSON.stringify(expected) === JSON.stringify(actual) ? [] : [`~ ${path}: ${JSON.stringify(expected)} -> ${JSON.stringify(actual)}`];
}

export function assertMatchesSnapshot(file: string, actual: unknown) {
  const serialized = `${JSON.stringify(actual, null, 2)}\n`;
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, serialized);
    return;
  }
  assert.ok(existsSync(file), `Snapshot ausente: ${file}. Gere com UPDATE_SNAPSHOTS=1 npm test`);
  const expectedText = readFileSync(file, 'utf8');
  if (expectedText === serialized) return;
  const differences = describeDifferences(JSON.parse(expectedText), actual);
  assert.fail(`Snapshot divergente: ${file}\n${differences.join('\n') || 'Formatação diferente.'}\nSe a mudança for intencional, rode UPDATE_SNAPSHOTS=1 npm test`);
}
