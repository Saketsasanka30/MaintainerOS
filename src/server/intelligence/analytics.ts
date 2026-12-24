export interface MetricDefinition {
  key: string;
  label: string;
  formula: string;
  unit: string;
}

export const HEALTH_METRIC_DEFINITIONS: MetricDefinition[] = [
  {
    key: 'staleIssuePct',
    label: 'Stale issue rate',
    formula: '(Open issues with no update in > threshold days / Total open issues) × 100',
    unit: '%',
  },
  {
    key: 'stalePrPct',
    label: 'Stale PR rate',
    formula: '(Open PRs with no update in > threshold days / Total open PRs) × 100',
    unit: '%',
  },
  {
    key: 'avgIssueResolutionHours',
    label: 'Avg issue resolution time',
    formula: 'Mean(closedAt - createdAt) across closed issues within the selected range',
    unit: 'hrs',
  },
  {
    key: 'avgPrMergeHours',
    label: 'Avg PR merge time',
    formula: 'Mean(mergedAt - createdAt) across merged pull requests within the selected range',
    unit: 'hrs',
  },
  {
    key: 'docsCompletenessPct',
    label: 'Documentation completeness',
    formula: '(Present standard files among README, CONTRIBUTING, SECURITY, CODE_OF_CONDUCT, LICENSE / 5) × 100',
    unit: '%',
  },
  {
    key: 'ciReliabilityPct',
    label: 'CI reliability',
    formula: '(PRs with passing CI status / PRs with known CI status) × 100',
    unit: '%',
  },
  {
    key: 'releasesPerQuarter',
    label: 'Release cadence',
    formula: 'Count of published releases in the last 90 days',
    unit: 'releases / 90d',
  },
  {
    key: 'firstTimeContributorSharePct',
    label: 'New contributor share',
    formula: '(Contributors with exactly 1 recorded contribution / Total synced contributors) × 100',
    unit: '%',
  },
];

export function computeHoursAverage(
  items: Array<{ createdAt: Date; endedAt: Date | null }>,
): number | null {
  const durations: number[] = [];
  for (const item of items) {
    if (!item.endedAt) continue;
    const hours = (item.endedAt.getTime() - item.createdAt.getTime()) / (1000 * 60 * 60);
    if (hours >= 0 && Number.isFinite(hours)) {
      durations.push(hours);
    }
  }
  if (durations.length === 0) return null;
  const sum = durations.reduce((acc, v) => acc + v, 0);
  return Number((sum / durations.length).toFixed(1));
}

export function computePercentage(numerator: number, denominator: number): number | null {
  if (denominator <= 0) return null;
  return Number(((numerator / denominator) * 100).toFixed(1));
}

export function toCsv(rows: Array<Record<string, string | number | boolean | null>>): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  const escapeCell = (val: string | number | boolean | null): string => {
    if (val === null || val === undefined) return '';
    const str = String(val);
    if (/[",\n\r]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };
  const lines = [headers.map(escapeCell).join(',')];
  for (const row of rows) {
    lines.push(headers.map((h) => escapeCell(row[h] ?? null)).join(','));
  }
  return lines.join('\n');
}
