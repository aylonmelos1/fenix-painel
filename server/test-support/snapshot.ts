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
    return [...removed, ...added];
  }
  return JSON.stringify(expected) === JSON.stringify(actual) ? [] : [`~ ${path}: ${JSON.stringify(expected)} -> ${JSON.stringify(actual)}`];
}

export function canonicalize(value: unknown): unknown {
  if (Array.isArray(value) && value.every((item) => typeof item === 'string')) return [...value].sort();
  if (isRecord(value)) return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
  return value;
}

export function assertMatchesSnapshot(file: string, input: unknown) {
  const actual = canonicalize(input);
  const serialized = `${JSON.stringify(actual, null, 2)}\n`;
  if (process.env.UPDATE_SNAPSHOTS === '1') {
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, serialized);
    return;
  }
  assert.ok(existsSync(file), `Snapshot ausente: ${file}. Gere com UPDATE_SNAPSHOTS=1 npm test`);
  const expectedText = readFileSync(file, 'utf8');
  const expected = JSON.parse(expectedText);
  if (`${JSON.stringify(canonicalize(expected), null, 2)}\n` === serialized) return;
  const differences = describeDifferences(expected, actual);
  assert.fail(`Snapshot divergente: ${file}\n${differences.join('\n') || 'Formatação diferente.'}\nSe a mudança for intencional, rode UPDATE_SNAPSHOTS=1 npm test`);
}
