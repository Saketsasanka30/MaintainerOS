import { eq } from 'drizzle-orm';
import { db } from './index.ts';
import { aiProviderConfigs, auditLogs, automations, users } from './schema.ts';

export async function getOrCreateUser(uid: string, email: string, displayName = '') {
  try {
    const [user] = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName || email.split('@')[0] || 'Maintainer',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email, updatedAt: new Date() },
      })
      .returning();

    // Ensure AI provider config row exists (defaults to zero-cost local heuristic engine)
    await db
      .insert(aiProviderConfigs)
      .values({
        userId: user.id,
        activeProvider: 'builtin-heuristic',
        model: 'gemini-helium',
        allowExternalContentSend: false,
      })
      .onConflictDoNothing({ target: aiProviderConfigs.userId });

    // Seed transparent starter automation templates once if user has none
    const existingAutos = await db
      .select({ id: automations.id })
      .from(automations)
      .where(eq(automations.userId, user.id));

    if (existingAutos.length === 0) {
      await db.insert(automations).values([
        {
          userId: user.id,
          name: 'Triage new issue labels',
          description: 'Analyzes newly synced open issues and proposes labels for maintainer review.',
          triggerEvent: 'issue.label_recommendation',
          conditionsJson: { state: 'open' },
          actionsJson: ['recommend_labels', 'record_audit'],
          enabled: true,
          dryRun: true,
        },
        {
          userId: user.id,
          name: 'Stale issue digest',
          description: 'Flags open issues inactive past the configured repository stale threshold.',
          triggerEvent: 'issue.stale',
          conditionsJson: { state: 'open' },
          actionsJson: ['notify_maintainers'],
          enabled: true,
          dryRun: true,
        },
        {
          userId: user.id,
          name: 'High-risk PR review alert',
          description: 'Notifies maintainers when an open PR touches sensitive paths or fails CI checks.',
          triggerEvent: 'pr.risk_alert',
          conditionsJson: { riskLevel: 'high' },
          actionsJson: ['notify_maintainers'],
          enabled: true,
          dryRun: true,
        },
      ]);
    }

    return user;
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Database query failed. Please try again later.', { cause: error });
  }
}

export async function recordAuditLog(
  userId: number,
  action: string,
  resourceType: string,
  resourceId?: string,
  details: Record<string, unknown> = {},
) {
  try {
    await db.insert(auditLogs).values({
      userId,
      action,
      resourceType,
      resourceId: resourceId ?? null,
      detailsJson: details,
    });
  } catch (error) {
    console.error('Audit log insert failed:', error);
  }
}
