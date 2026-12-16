const assert = require('node:assert/strict');
const os = require('node:os');
const path = require('node:path');
const fs = require('node:fs');
const test = require('node:test');
const { setConfig } = require('../src/config');
const { ALPHA } = require('./fixtures/profile');

setConfig(ALPHA);
const DocsMonitor = require('../src/monitor-docs');
const { summaryMaxPerRun } = DocsMonitor;

function monitorWithFakeModel(maxPerRun) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'summary-cap-'));
  const monitor = new DocsMonitor({ websiteDir: dir, reportsDir: path.join(dir, 'reports') });
  monitor.openAISummaryEnabled = true;
  monitor.openAIClient = {};
  monitor.openAISummaryMaxPerRun = maxPerRun;
  const calls = [];
  monitor.generateDiffEnglishSummary = async file => {
    calls.push(file.filename);
    return { generatedBy: 'openai', filename: file.filename };
  };
  return { monitor, calls };
}

function changes(count) {
  return Array.from({ length: count }, (_, index) => ({ filename: `docs/page-${index}.md`, status: 'modified' }));
}

test('summaryMaxPerRun defaults to 250 and reads a positive number', () => {
  assert.equal(summaryMaxPerRun(undefined), 250);
  assert.equal(summaryMaxPerRun(''), 250);
  assert.equal(summaryMaxPerRun('0'), 250);
  assert.equal(summaryMaxPerRun('abc'), 250);
  assert.equal(summaryMaxPerRun('40'), 40);
});

test('a run within the limit asks the model for every change', async () => {
  const { monitor, calls } = monitorWithFakeModel(3);
  const files = changes(3);
  await monitor.generateDiffEnglishSummaries({ newFiles: [], modifiedFiles: files, deletedFiles: [] });
  assert.equal(calls.length, 3);
  assert.ok(files.every(file => file.englishSummary.generatedBy === 'openai'));
});

test('a run over the limit makes no model calls and uses fallbacks', async () => {
  const { monitor, calls } = monitorWithFakeModel(3);
  const files = changes(4);
  await monitor.generateDiffEnglishSummaries({ newFiles: [], modifiedFiles: files, deletedFiles: [] });
  assert.equal(calls.length, 0);
  assert.ok(files.every(file => file.englishSummary.generatedBy === 'fallback'));
});

test('the recovery path can go over the limit on purpose', async () => {
  const { monitor, calls } = monitorWithFakeModel(3);
  const files = changes(4);
  await monitor.generateDiffEnglishSummaries({}, files, { cap: false });
  assert.equal(calls.length, 4);
});
