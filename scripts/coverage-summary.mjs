// Appends the coverage totals of `pnpm test:cov` to the GitHub Actions job
// summary. Reports only: the 70% gate starts at S9-01 (test-plan.md OQ-T4).
import { appendFileSync, existsSync, readFileSync } from 'node:fs';

const file = 'coverage/coverage-summary.json';
const out = process.env.GITHUB_STEP_SUMMARY;
if (!existsSync(file) || !out) {
  process.exit(0);
}

const { total } = JSON.parse(readFileSync(file, 'utf8'));
const rows = ['lines', 'statements', 'functions', 'branches'].map(
  (k) => `| ${k} | ${total[k].pct}% | ${total[k].covered}/${total[k].total} |`,
);
appendFileSync(
  out,
  [
    '### Coverage (`*.service.ts`, `*.processor.ts`)',
    '',
    '| Metric | % | Covered |',
    '|---|---|---|',
    ...rows,
    '',
  ].join('\n'),
);
