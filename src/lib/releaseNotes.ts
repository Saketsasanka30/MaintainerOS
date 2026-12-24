export interface ReleaseNoteInput {
  name: string;
  tagName: string;
  breakingChanges: string[];
  mergedPrs: Array<{
    title: string;
    githubNumber: number;
    authorLogin: string;
  }>;
  maxPrs?: number;
}

/**
 * Generates deterministic, editable markdown draft release notes from synced merged PRs.
 */
export function generateReleaseNotesDraft(input: ReleaseNoteInput): string {
  const maxPrs = input.maxPrs ?? 12;
  const heading = input.name.trim() || input.tagName.trim();
  const selectedPrs = input.mergedPrs.slice(0, maxPrs);

  const lines = [
    `# ${heading}`,
    '',
    '## Merged Pull Requests',
    ...(selectedPrs.length > 0
      ? selectedPrs.map((pr) => `- ${pr.title} (#${pr.githubNumber}) by @${pr.authorLogin}`)
      : ['- No merged pull requests synced for this repository yet.']),
  ];

  if (input.breakingChanges.length > 0) {
    lines.push('', '## Breaking Changes', ...input.breakingChanges.map((line) => `- ${line}`));
  }

  return lines.join('\n');
}
