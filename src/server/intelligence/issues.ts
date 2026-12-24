export interface RawIssueInput {
  githubNumber: number;
  title: string;
  body: string;
  state: 'open' | 'closed';
  labels: string[];
  commentsCount: number;
  reactionsCount: number;
  createdAt: Date;
  updatedAt: Date;
}

export interface IssueIntelligenceResult {
  category:
    | 'Bug'
    | 'Feature request'
    | 'Documentation'
    | 'Security'
    | 'Performance'
    | 'Question'
    | 'Enhancement'
    | 'Maintenance';
  categoryReason: string;
  urgency: 'critical' | 'high' | 'normal' | 'low';
  urgencyReason: string;
  missingInfo: string[];
  recommendedLabels: string[];
  duplicateOfNumber: number | null;
  duplicateConfidence: number | null;
  duplicateReason: string | null;
  isAwaitingResponse: boolean;
  isAwaitingRepro: boolean;
  isStale: boolean;
  isBeginnerFriendly: boolean;
  beginnerReason: string;
  recommendedAssignee: string | null;
}

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'have', 'when', 'what',
  'your', 'into', 'are', 'not', 'but', 'can', 'will', 'was', 'were', 'been',
  'has', 'had', 'does', 'did', 'should', 'could', 'would', 'issue', 'bug',
  'error', 'please', 'help', 'using', 'used', 'use', 'also', 'after', 'before',
]);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s-]/g, ' ')
    .split(/\s+/)
    .filter((token) => token.length >= 3 && !STOP_WORDS.has(token));
}

export function jaccardSimilarity(a: Set<string>, b: Set<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let intersection = 0;
  for (const item of a) {
    if (b.has(item)) intersection += 1;
  }
  const union = a.size + b.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function classifyIssueCategory(title: string, body: string, labels: string[]): {
  category: IssueIntelligenceResult['category'];
  reason: string;
} {
  const haystack = `${title} ${body}`.toLowerCase();
  const labelSet = labels.map((l) => l.toLowerCase());

  const rules: Array<{
    category: IssueIntelligenceResult['category'];
    labelMatches: string[];
    keywords: string[];
  }> = [
    {
      category: 'Security',
      labelMatches: ['security', 'cve', 'vulnerability', 'advisory'],
      keywords: ['vulnerability', 'xss', 'csrf', 'sql injection', 'ssrf', 'cve-', 'exploit', 'privilege escalation', 'secret leak', 'bypass auth'],
    },
    {
      category: 'Performance',
      labelMatches: ['performance', 'perf', 'memory', 'benchmark'],
      keywords: ['memory leak', 'slow', 'latency', 'cpu usage', 'high memory', 'timeout', 'benchmark', 'oom', 'bottleneck'],
    },
    {
      category: 'Documentation',
      labelMatches: ['docs', 'documentation', 'typo'],
      keywords: ['documentation', 'readme', 'typo', 'broken link', 'guide', 'example missing', 'jsdoc', 'docs site'],
    },
    {
      category: 'Bug',
      labelMatches: ['bug', 'regression', 'defect', 'crash'],
      keywords: ['bug', 'crash', 'exception', 'stack trace', 'typeerror', 'referenceerror', 'throws', 'fails', 'broken', 'regression', 'cannot read', '500 error', 'unexpected'],
    },
    {
      category: 'Feature request',
      labelMatches: ['feature', 'feature request', 'feat', 'proposal', 'rfc'],
      keywords: ['feature request', 'would be nice', 'add support', 'proposal', 'ability to', 'please add', 'allow users', 'new option'],
    },
    {
      category: 'Enhancement',
      labelMatches: ['enhancement', 'improvement', 'dx', 'ux'],
      keywords: ['improve', 'enhancement', 'refactor', 'better error', 'ergonomics', 'usability', 'polish'],
    },
    {
      category: 'Maintenance',
      labelMatches: ['chore', 'maintenance', 'dependencies', 'ci', 'build'],
      keywords: ['upgrade', 'bump', 'dependency', 'ci failure', 'eslint', 'typescript', 'migration', 'deprecat', 'release'],
    },
  ];

  for (const rule of rules) {
    const matchedLabel = labelSet.find((lbl) =>
      rule.labelMatches.some((m) => lbl.includes(m)),
    );
    if (matchedLabel) {
      return {
        category: rule.category,
        reason: `Matched existing repository label "${matchedLabel}".`,
      };
    }
    const matchedKeyword = rule.keywords.find((kw) => haystack.includes(kw));
    if (matchedKeyword) {
      return {
        category: rule.category,
        reason: `Detected keyword signal "${matchedKeyword}" in issue title or description.`,
      };
    }
  }

  return {
    category: 'Question',
    reason: 'No specific bug, security, performance, or feature label/keyword signal detected; defaulted to Question for manual triage.',
  };
}

export function detectUrgency(
  title: string,
  body: string,
  labels: string[],
  category: IssueIntelligenceResult['category'],
  reactionsCount: number,
): { urgency: IssueIntelligenceResult['urgency']; reason: string } {
  const haystack = `${title} ${body}`.toLowerCase();
  const labelLower = labels.map((l) => l.toLowerCase());

  if (
    category === 'Security' ||
    labelLower.some((l) => l.includes('critical') || l.includes('p0') || l.includes('blocker')) ||
    /production down|data loss|remote code execution|auth bypass|critical regression/.test(haystack)
  ) {
    return {
      urgency: 'critical',
      reason: 'Security or critical production-impacting signal detected.',
    };
  }

  if (
    labelLower.some((l) => l.includes('high') || l.includes('p1') || l.includes('urgent')) ||
    (category === 'Bug' && (reactionsCount >= 15 || /regression|crash|panic|segfault|unusable/.test(haystack)))
  ) {
    return {
      urgency: 'high',
      reason:
        reactionsCount >= 15
          ? `High community signal (${reactionsCount} reactions) on a bug report.`
          : 'High-priority label or crash/regression keywords detected.',
    };
  }

  if (category === 'Documentation' || category === 'Question' || labelLower.some((l) => l.includes('low') || l.includes('p3'))) {
    return {
      urgency: 'low',
      reason: `Categorized as ${category} with no urgent impact signals.`,
    };
  }

  return {
    urgency: 'normal',
    reason: 'Standard priority based on current labels and content.',
  };
}

export function analyzeMissingInfo(
  category: IssueIntelligenceResult['category'],
  body: string,
): string[] {
  const missing: string[] = [];
  const lower = (body || '').trim().toLowerCase();

  if (lower.length < 40) {
    missing.push('Detailed description (under 40 characters)');
    return missing;
  }

  if (category === 'Bug') {
    if (!/repro|steps to|how to|minimal|codesandbox|stackblitz|```/.test(lower)) {
      missing.push('Reproduction steps or minimal example');
    }
    if (!/expected|should/.test(lower)) {
      missing.push('Expected behavior');
    }
    if (!/actual|instead|happens|error|throws/.test(lower)) {
      missing.push('Actual behavior or error output');
    }
    if (!/version|node|browser|os|chrome|firefox|linux|macos|windows|\d+\.\d+/.test(lower)) {
      missing.push('Environment or version information');
    }
  } else if (category === 'Feature request') {
    if (!/problem|use case|why|motivation|because/.test(lower)) {
      missing.push('Problem statement or use case');
    }
  }

  return missing;
}

export function detectDuplicates(
  target: RawIssueInput,
  candidates: RawIssueInput[],
): { duplicateOfNumber: number | null; confidence: number | null; reason: string | null } {
  const targetTitleTokens = new Set(tokenize(target.title));
  const targetFullTokens = new Set(tokenize(`${target.title} ${target.body.slice(0, 600)}`));
  const targetLabels = new Set(target.labels.map((l) => l.toLowerCase()));

  let best: { number: number; score: number; titleSim: number; bodySim: number; sharedLabels: string[] } | null = null;

  for (const cand of candidates) {
    if (cand.githubNumber === target.githubNumber) continue;
    // Prefer linking newer issues to older issues when timestamps differ
    if (cand.createdAt.getTime() > target.createdAt.getTime()) continue;

    const candTitleTokens = new Set(tokenize(cand.title));
    const candFullTokens = new Set(tokenize(`${cand.title} ${cand.body.slice(0, 600)}`));
    const candLabels = new Set(cand.labels.map((l) => l.toLowerCase()));

    const titleSim = jaccardSimilarity(targetTitleTokens, candTitleTokens);
    const bodySim = jaccardSimilarity(targetFullTokens, candFullTokens);
    const sharedLabels = [...targetLabels].filter((lbl) => candLabels.has(lbl));
    const labelBoost = sharedLabels.length > 0 ? Math.min(0.15, sharedLabels.length * 0.05) : 0;

    const combined = titleSim * 0.6 + bodySim * 0.35 + labelBoost;
    if (combined >= 0.42 && (!best || combined > best.score)) {
      best = {
        number: cand.githubNumber,
        score: Number(Math.min(0.98, combined).toFixed(2)),
        titleSim: Math.round(titleSim * 100),
        bodySim: Math.round(bodySim * 100),
        sharedLabels,
      };
    }
  }

  if (!best) {
    return { duplicateOfNumber: null, confidence: null, reason: null };
  }

  const parts = [
    `Title token overlap ${best.titleSim}%`,
    `text similarity ${best.bodySim}%`,
  ];
  if (best.sharedLabels.length > 0) {
    parts.push(`shared labels (${best.sharedLabels.join(', ')})`);
  }

  return {
    duplicateOfNumber: best.number,
    confidence: best.score,
    reason: `Potential match with #${best.number}: ${parts.join(', ')}.`,
  };
}

export function analyzeIssuesBatch(
  rawIssues: RawIssueInput[],
  staleIssueDays: number,
  topMaintainerLogins: string[] = [],
  now: Date = new Date(),
): Map<number, IssueIntelligenceResult> {
  const results = new Map<number, IssueIntelligenceResult>();
  const staleCutoffMs = now.getTime() - staleIssueDays * 24 * 60 * 60 * 1000;

  for (const issue of rawIssues) {
    const { category, reason: categoryReason } = classifyIssueCategory(
      issue.title,
      issue.body,
      issue.labels,
    );
    const { urgency, reason: urgencyReason } = detectUrgency(
      issue.title,
      issue.body,
      issue.labels,
      category,
      issue.reactionsCount,
    );
    const missingInfo = analyzeMissingInfo(category, issue.body);
    const dup = detectDuplicates(issue, rawIssues);

    const existingLower = new Set(issue.labels.map((l) => l.toLowerCase()));
    const recommendedLabels: string[] = [];
    const catLabelMap: Record<IssueIntelligenceResult['category'], string> = {
      Bug: 'bug',
      'Feature request': 'enhancement',
      Documentation: 'documentation',
      Security: 'security',
      Performance: 'performance',
      Question: 'question',
      Enhancement: 'enhancement',
      Maintenance: 'maintenance',
    };
    const catLabel = catLabelMap[category];
    if (!existingLower.has(catLabel)) {
      recommendedLabels.push(catLabel);
    }
    if (missingInfo.length >= 2 && !existingLower.has('needs-info')) {
      recommendedLabels.push('needs-info');
    }
    if (urgency === 'critical' && !existingLower.has('priority: critical')) {
      recommendedLabels.push('priority: critical');
    } else if (urgency === 'high' && !existingLower.has('priority: high')) {
      recommendedLabels.push('priority: high');
    }

    const isStale = issue.state === 'open' && issue.updatedAt.getTime() < staleCutoffMs;
    const isAwaitingResponse = issue.state === 'open' && issue.commentsCount === 0;
    const isAwaitingRepro =
      issue.state === 'open' &&
      category === 'Bug' &&
      missingInfo.some((item) => item.toLowerCase().includes('reproduction'));

    const hasExplicitBeginnerLabel = issue.labels.some((lbl) =>
      /good first issue|beginner|starter|easy|help wanted/i.test(lbl),
    );
    const isBeginnerHeuristic =
      issue.state === 'open' &&
      (category === 'Documentation' || category === 'Enhancement') &&
      urgency === 'low' &&
      missingInfo.length === 0;
    const isBeginnerFriendly = hasExplicitBeginnerLabel || isBeginnerHeuristic;
    const beginnerReason = hasExplicitBeginnerLabel
      ? 'Carries an existing beginner-friendly or help-wanted label.'
      : isBeginnerHeuristic
        ? 'Low-urgency documentation or scoped enhancement with clear description.'
        : '';

    if (isBeginnerFriendly && !hasExplicitBeginnerLabel && !existingLower.has('good first issue')) {
      recommendedLabels.push('good first issue');
    }

    const recommendedAssignee =
      topMaintainerLogins.length > 0
        ? topMaintainerLogins[issue.githubNumber % topMaintainerLogins.length]
        : null;

    results.set(issue.githubNumber, {
      category,
      categoryReason,
      urgency,
      urgencyReason,
      missingInfo,
      recommendedLabels,
      duplicateOfNumber: dup.duplicateOfNumber,
      duplicateConfidence: dup.confidence,
      duplicateReason: dup.reason,
      isAwaitingResponse,
      isAwaitingRepro,
      isStale,
      isBeginnerFriendly,
      beginnerReason,
      recommendedAssignee,
    });
  }

  return results;
}
