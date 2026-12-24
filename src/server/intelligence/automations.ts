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
    let matchedCount = 0;
    let summary = '';
    const sampleItems: string[] = [];

    if (rule.triggerEvent === 'issue.opened' || rule.triggerEvent === 'issue.label_recommendation') {
      const openUnlabeled = repoIssues.filter(
        (i) => i.state === 'open' && (i.recommendedLabelsJson?.length ?? 0) > 0 && !i.labelsApproved,
      );
      matchedCount = openUnlabeled.length;
      sampleItems.push(...openUnlabeled.slice(0, 5).map((i) => `#${i.githubNumber}: ${i.title}`));
      summary = `${rule.dryRun ? '[Dry run] ' : ''}Found ${matchedCount} open issue(s) with recommended labels in ${repoFullName}.`;
    } else if (rule.triggerEvent === 'issue.stale') {
      const stale = repoIssues.filter((i) => i.state === 'open' && i.isStale);
      matchedCount = stale.length;
      sampleItems.push(...stale.slice(0, 5).map((i) => `#${i.githubNumber}: ${i.title}`));
      summary = `${rule.dryRun ? '[Dry run] ' : ''}Identified ${matchedCount} stale open issue(s) in ${repoFullName}.`;
    } else if (rule.triggerEvent === 'pr.needs_review') {
      const pending = repoPrs.filter((p) => p.state === 'open' && !p.draft);
      matchedCount = pending.length;
      sampleItems.push(...pending.slice(0, 5).map((p) => `#${p.githubNumber}: ${p.title}`));
      summary = `${rule.dryRun ? '[Dry run] ' : ''}Found ${matchedCount} open non-draft PR(s) awaiting review in ${repoFullName}.`;
    } else if (rule.triggerEvent === 'pr.risk_alert') {
      const risky = repoPrs.filter((p) => p.state === 'open' && p.riskLevel === 'high');
      matchedCount = risky.length;
      sampleItems.push(...risky.slice(0, 5).map((p) => `#${p.githubNumber}: ${p.title}`));
      summary = `${rule.dryRun ? '[Dry run] ' : ''}Detected ${matchedCount} high-risk pull request(s) in ${repoFullName}.`;
    } else if (rule.triggerEvent === 'release.checklist') {
      const latest = repoReleases[0];
      matchedCount = latest ? 1 : 0;
      if (latest) sampleItems.push(latest.tagName);
      summary = `${rule.dryRun ? '[Dry run] ' : ''}${
        latest
          ? `Prepared checklist reminder for release ${latest.tagName} in ${repoFullName}.`
          : `No published releases found yet for ${repoFullName}.`
      }`;
    } else {
      matchedCount = repoIssues.filter((i) => i.state === 'open').length;
      summary = `${rule.dryRun ? '[Dry run] ' : ''}Evaluated ${matchedCount} open items in ${repoFullName}.`;
    }

    await db.insert(automationExecutions).values({
      automationId: rule.id,
      repositoryId,
      status: 'success',
      dryRun: rule.dryRun,
      summary,
      matchedCount,
      detailsJson: { trigger: rule.triggerEvent, sampleItems, repository: repoFullName },
    });

    await db
      .update(automations)
      .set({
        lastRunAt: new Date(),
        runCount: rule.runCount + 1,
        updatedAt: new Date(),
      })
      .where(eq(automations.id, rule.id));

    if (matchedCount > 0 && !rule.dryRun) {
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
          message: summary,
          dedupeKey,
        })
        .onConflictDoNothing({ target: notifications.dedupeKey });
    }

    executed += 1;
  }

  return executed;
}
