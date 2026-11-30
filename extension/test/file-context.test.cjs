const test = require('node:test');
const assert = require('node:assert/strict');
const { fileContexts, fileContextText, tierText, byReviewTier } = require('../out/fileContext.js');

const priority = { 'a.py': { rank: 1, top: true }, 'b.py': { rank: 2, top: true }, 'c.py': { rank: 3, top: false },
  'd.py': { rank: 4, top: false }, 'tests/test_x.py': { rank: 5, top: false } };
const ml = { files: { 'a.py': { rank: 3, top: false, top_factor: 'churn' }, 'b.py': { rank: 1, top: true, top_factor: 'executable_loc' },
  'c.py': { rank: 2, top: true, top_factor: 'commits_365d' }, 'd.py': { rank: 4, top: false, top_factor: 'churn' } } };

test('file context repeats the review tier, churn rank and experimental ML rank, and says it is file-level', () => {
  const contexts = fileContexts(priority, ml);
  assert.equal(fileContextText(contexts.get('b.py')),
    'File-level context (ranks the whole file, not this line): Tier 1 (churn + ML agree) · churn rank #2 (top 20%) · ML rank #1 (experimental) · main ML factor: code size');
  assert.equal(tierText(contexts.get('a.py')), 'Tier 2 (churn only)');
  assert.equal(tierText(contexts.get('c.py')), 'Tier 2 (ML only)');
  assert.equal(tierText(contexts.get('d.py')), 'Tier 3');
  // A test file the model does not rank keeps its churn rank but gets no tier.
  assert.equal(fileContextText(contexts.get('tests/test_x.py')), 'File-level context (ranks the whole file, not this line): churn rank #5');
  assert.equal(fileContextText(undefined), undefined);
});

test('without the ML ranking there is no tier, only the churn rank', () => {
  const contexts = fileContexts(priority, undefined);
  assert.equal(contexts.get('a.py').tier, null);
  assert.equal(fileContextText(contexts.get('a.py')), 'File-level context (ranks the whole file, not this line): churn rank #1 (top 20%)');
});

test('the file picker order is Tier 1, Tier 2, Tier 3, no tier; churn order inside a tier', () => {
  const files = ['tests/test_x.py', 'd.py', 'c.py', 'a.py', 'b.py', 'new.py'].map(path => ({ path }));
  assert.deepEqual(byReviewTier(files, fileContexts(priority, ml)).map(f => f.path), ['b.py', 'a.py', 'c.py', 'd.py', 'tests/test_x.py', 'new.py']);
  assert.deepEqual(byReviewTier(files, new Map()).map(f => f.path), ['a.py', 'b.py', 'c.py', 'd.py', 'new.py', 'tests/test_x.py']);
});
