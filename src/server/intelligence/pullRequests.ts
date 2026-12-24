export interface RawPullRequestInput {
  githubNumber: number;
  title: string;
  body: string;
  state: 'open' | 'closed' | 'merged';
  authorLogin: string;
  draft: boolean;
  labels: string[];
  additions: number | null;
  deletions: number | null;
  changedFiles: number | null;
  changedFilenames: string[];
  ciStatus: string;
  createdAt: Date;
  updatedAt: Date;
}

export interface ReviewRulesConfig {
  requireDescription: boolean;
  requireTests: boolean;
  maxFilesBeforeRisk: number;
  maxLinesBeforeRisk: number;
  riskyPaths: string[];
}

export interface PullRequestIntelligenceResult {
  missingDescription: boolean;
  missingTests: boolean;
  isStale: boolean;
  riskLevel: 'low' | 'medium' | 'high';
  riskReasons: string[];
  recommendedReviewers: string[];
  summaryText: string;
}

const TEST_FILE_PATTERN = /(\.test\.|\.spec\.|__tests__|\/tests?\/|_test\.go|_test\.py)/i;
const DOC_ONLY_PATTERN = /(\.md$|^docs\/|LICENSE|CHANGELOG)/i;

export function analyzePullRequest(
  pr: RawPullRequestInput,
  rules: ReviewRulesConfig,
  stalePrDays: number,
  contributorLogins: string[],
  now: Date = new Date(),
): PullRequestIntelligenceResult {
  const cleanBody = (pr.body || '').trim();
  const missingDescription = rules.requireDescription && cleanBody.length < 30;
  const staleCutoffMs = now.getTime() - stalePrDays * 24 * 60 * 60 * 1000;
  const isStale = pr.state === 'open' && pr.updatedAt.getTime() < staleCutoffMs;

  const filenames = pr.changedFilenames || [];
  const onlyDocs = filenames.length > 0 && filenames.every((f) => DOC_ONLY_PATTERN.test(f));
  const hasTests = filenames.some((f) => TEST_FILE_PATTERN.test(f));
  const missingTests =
    rules.requireTests && filenames.length > 0 && !onlyDocs && !hasTests;

  const riskReasons: string[] = [];
  let riskScore = 0;

  if (pr.changedFiles !== null && pr.changedFiles >= rules.maxFilesBeforeRisk) {
    riskScore += 2;
    riskReasons.push(`Touches ${pr.changedFiles} files (threshold: ${rules.maxFilesBeforeRisk}).`);
  }

  const totalLines =
    pr.additions !== null && pr.deletions !== null ? pr.additions + pr.deletions : null;
  if (totalLines !== null && totalLines >= rules.maxLinesBeforeRisk) {
    riskScore += 2;
    riskReasons.push(`Modifies ${totalLines} total lines (threshold: ${rules.maxLinesBeforeRisk}).`);
  }

  const matchedPaths = filenames.filter((file) =>
    rules.riskyPaths.some((pattern) => file.toLowerCase().includes(pattern.toLowerCase())),
  );
  if (matchedPaths.length > 0) {
    riskScore += 2;
    riskReasons.push(`Modifies sensitive paths: ${matchedPaths.slice(0, 3).join(', ')}.`);
  }

  if (pr.ciStatus === 'failure') {
    riskScore += 2;
    riskReasons.push('CI checks are currently failing.');
  }

  if (missingTests) {
    riskScore += 1;
    riskReasons.push('Code changes detected without corresponding test file updates.');
  }

  if (missingDescription) {
    riskScore += 1;
    riskReasons.push('PR description is missing or under 30 characters.');
  }

  const riskLevel: 'low' | 'medium' | 'high' =
    riskScore >= 4 ? 'high' : riskScore >= 2 ? 'medium' : 'low';

  const recommendedReviewers = contributorLogins
    .filter((login) => login.toLowerCase() !== pr.authorLogin.toLowerCase())
    .slice(0, 3);

  const summaryParts = [
    `${pr.draft ? 'Draft pull request' : 'Pull request'} #${pr.githubNumber} by ${pr.authorLogin}.`,
  ];
  if (pr.changedFiles !== null && totalLines !== null) {
    summaryParts.push(
      `Changes ${pr.changedFiles} file(s) (+${pr.additions ?? 0} / -${pr.deletions ?? 0}).`,
    );
  }
  if (pr.ciStatus && pr.ciStatus !== 'unknown') {
    summaryParts.push(`CI status: ${pr.ciStatus}.`);
  }
  if (riskReasons.length > 0) {
    summaryParts.push(`Attention points: ${riskReasons.join(' ')}`);
  } else {
    summaryParts.push('No automated risk flags detected under current review rules.');
  }

  return {
    missingDescription,
    missingTests,
    isStale,
    riskLevel,
    riskReasons,
    recommendedReviewers,
    summaryText: summaryParts.join(' '),
  };
}
