import { and, eq } from 'drizzle-orm';
import { db } from '../../db/index.ts';
import {
  automationExecutions,
  automations,
  issues,
  notifications,
  pullRequests,
  releases,
} from '../../db/schema.ts';

export interface AutomationRuleEvaluationInput {
  triggerEvent: string;
  dryRun: boolean;
  repoFullName: string;
  issues: Array<{
    githubNumber: number;
    title: string;
    state: string;
    recommendedLabelsJson: string[] | null;
    labelsApproved: boolean;
    isStale: boolean;
  }>;
  pullRequests: Array<{
    githubNumber: number;
    title: string;
    state: string;
    draft: boolean;
    riskLevel: string;
  }>;
  releases: Array<{
    tagName: string;
  }>;
}

export interface AutomationRuleEvaluationResult {
  matchedCount: number;
  summary: string;
  sampleItems: string[];
  wouldNotify: boolean;
}

/**
 * Pure automation rule evaluator used by both live/dry-run execution and unit tests.
 */
export function evaluateAutomationRule(
  input: AutomationRuleEvaluationInput,
): AutomationRuleEvaluationResult {
  const { triggerEvent, dryRun, repoFullName } = input;
  const prefix = dryRun ? '[Dry run] ' : '';
  let matchedCount = 0;
  let summary = '';
  const sampleItems: string[] = [];

  if (triggerEvent === 'issue.opened' || triggerEvent === 'issue.label_recommendation') {
    const openUnlabeled = input.issues.filter(
      (i) => i.state === 'open' && (i.recommendedLabelsJson?.length ?? 0) > 0 && !i.labelsApproved,
    );
    matchedCount = openUnlabeled.length;
    sampleItems.push(...openUnlabeled.slice(0, 5).map((i) => `#${i.githubNumber}: ${i.title}`));
    summary = `${prefix}Found ${matchedCount} open issue(s) with recommended labels in ${repoFullName}.`;
  } else if (triggerEvent === 'issue.stale') {
    const stale = input.issues.filter((i) => i.state === 'open' && i.isStale);
    matchedCount = stale.length;
    sampleItems.push(...stale.slice(0, 5).map((i) => `#${i.githubNumber}: ${i.title}`));
    summary = `${prefix}Identified ${matchedCount} stale open issue(s) in ${repoFullName}.`;
  } else if (triggerEvent === 'pr.needs_review') {
    const pending = input.pullRequests.filter((p) => p.state === 'open' && !p.draft);
    matchedCount = pending.length;
    sampleItems.push(...pending.slice(0, 5).map((p) => `#${p.githubNumber}: ${p.title}`));
    summary = `${prefix}Found ${matchedCount} open non-draft PR(s) awaiting review in ${repoFullName}.`;
  } else if (triggerEvent === 'pr.risk_alert') {
    const risky = input.pullRequests.filter((p) => p.state === 'open' && p.riskLevel === 'high');
    matchedCount = risky.length;
    sampleItems.push(...risky.slice(0, 5).map((p) => `#${p.githubNumber}: ${p.title}`));
    summary = `${prefix}Detected ${matchedCount} high-risk pull request(s) in ${repoFullName}.`;
  } else if (triggerEvent === 'release.checklist') {
    const latest = input.releases[0];
    matchedCount = latest ? 1 : 0;
    if (latest) sampleItems.push(latest.tagName);
    summary = `${prefix}${
      latest
        ? `Prepared checklist reminder for release ${latest.tagName} in ${repoFullName}.`
        : `No published releases found yet for ${repoFullName}.`
    }`;
  } else {
    matchedCount = input.issues.filter((i) => i.state === 'open').length;
    summary = `${prefix}Evaluated ${matchedCount} open items in ${repoFullName}.`;
  }

  return {
    matchedCount,
    summary,
    sampleItems,
    wouldNotify: matchedCount > 0 && !dryRun,
  };
}

export async function runAutomationsForRepository(
  userId: number,
  repositoryId: number,
  repoFullName: string,
  triggerFilter?: string,
): Promise<number> {
  const activeRules = await db
    .select()
    .from(automations)
    .where(and(eq(automations.userId, userId), eq(automations.enabled, true)));

  const relevantRules = activeRules.filter((rule) => {
    if (rule.repositoryId && rule.repositoryId !== repositoryId) return false;
    if (triggerFilter && rule.triggerEvent !== triggerFilter) return false;
    return true;
  });

  if (relevantRules.length === 0) return 0;

  const [repoIssues, repoPrs, repoReleases] = await Promise.all([
    db.select().from(issues).where(eq(issues.repositoryId, repositoryId)),
    db.select().from(pullRequests).where(eq(pullRequests.repositoryId, repositoryId)),
    db.select().from(releases).where(eq(releases.repositoryId, repositoryId)),
  ]);

  let executed = 0;

  for (const rule of relevantRules) {
    const evaluation = evaluateAutomationRule({
      triggerEvent: rule.triggerEvent,
      dryRun: rule.dryRun,
      repoFullName,
      issues: repoIssues,
      pullRequests: repoPrs,
      releases: repoReleases,
    });

    await db.insert(automationExecutions).values({
      automationId: rule.id,
      repositoryId,
      status: 'success',
      dryRun: rule.dryRun,
      summary: evaluation.summary,
      matchedCount: evaluation.matchedCount,
      detailsJson: {
        trigger: rule.triggerEvent,
        sampleItems: evaluation.sampleItems,
        repository: repoFullName,
      },
    });

    await db
      .update(automations)
      .set({
        lastRunAt: new Date(),
        runCount: rule.runCount + 1,
        updatedAt: new Date(),
      })
      .where(eq(automations.id, rule.id));

    if (evaluation.wouldNotify) {
      const dayBucket = new Date().toISOString().slice(0, 10);
      const dedupeKey = `auto-${rule.id}-${repositoryId}-${dayBucket}`;
      await db
        .insert(notifications)
        .values({
          userId,
          repositoryId,
          type: rule.triggerEvent.startsWith('pr.')
            ? 'pull_request'
            : rule.triggerEvent.startsWith('release.')
              ? 'release'
              : 'issue',
          severity: rule.triggerEvent === 'pr.risk_alert' ? 'warning' : 'info',
          title: `${rule.name} (${repoFullName})`,
          message: evaluation.summary,
          dedupeKey,
        })
        .onConflictDoNothing({ target: notifications.dedupeKey });
    }

    executed += 1;
  }

  return executed;
}
