import { appendFileSync, readFileSync, writeFileSync } from 'node:fs';

export function appendExecutionEvidence(path, context, entry) {
  const event = { ...entry, ...context, at: new Date().toISOString() };
  appendFileSync(path, JSON.stringify(event) + '\n', { encoding: 'utf8', flush: true });
}

export function readExecutionEvidence(path) {
  return readFileSync(path, 'utf8').trim().split(/\r?\n/).filter(Boolean).map(JSON.parse);
}

export function summarizeFixtureJournal(journal) {
  const latest = new Map(journal.map(entry => [entry.fixtureId, entry]));
  const finalJournal = [...latest.values()];
  const journalSummary = Object.create(null);
  for (const entry of finalJournal) {
    journalSummary[entry.status] = (journalSummary[entry.status] ?? 0) + 1;
  }
  return { finalJournal, journalSummary };
}

export function verifyOwnedPidAbsent(pid, exitConfirmed, probe = process.kill) {
  if (!exitConfirmed || !Number.isSafeInteger(pid) || pid <= 0) return false;
  try {
    probe(pid, 0);
    return false;
  } catch (error) {
    return error?.code === 'ESRCH';
  }
}

export function writeExecutionReport(path, buildReport) {
  const json = JSON.stringify(buildReport(), null, 2);
  writeFileSync(path, json, { encoding: 'utf8', flag: 'wx', flush: true });
}
