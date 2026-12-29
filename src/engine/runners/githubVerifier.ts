export interface GitHubVerificationResult {
  verified: boolean;
  summary: string;
  sha?: string;
  filesChanged?: number;
  additions?: number;
  deletions?: number;
}

const GITHUB_API_TIMEOUT_MS = 7000;
const PRIVATE_REPO_HINT =
  'For private repos, use Local AGY Repo Verify or the Hardcore Timed Challenge to earn the Gold Seal.';

const COMMIT_URL_RE =
  /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/commits?\/([0-9a-fA-F]{7,40})(?:\/|\?|#|$)/;
const PULL_URL_RE =
  /^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/pull\/(\d+)(?:\/|\?|#|$)/;

interface GitHubCommitApiResponse {
  sha?: string;
  commit?: { message?: string };
  stats?: { additions?: number; deletions?: number; total?: number };
  files?: Array<{ filename?: string }>;
}

interface GitHubPullApiResponse {
  number?: number;
  title?: string;
  state?: string;
  merged?: boolean;
  additions?: number;
  deletions?: number;
  changed_files?: number;
  head?: { sha?: string };
}

export async function verifyGitHubProofUrl(url: string): Promise<GitHubVerificationResult> {
  const trimmed = url.trim();
  if (!trimmed) {
    return {
      verified: false,
      summary: `Enter a public GitHub commit or PR URL. ${PRIVATE_REPO_HINT}`,
    };
  }

  const commitMatch = trimmed.match(COMMIT_URL_RE);
  const pullMatch = commitMatch ? null : trimmed.match(PULL_URL_RE);

  if (!commitMatch && !pullMatch) {
    return {
      verified: false,
      summary:
        'Invalid GitHub proof URL. Expected https://github.com/{owner}/{repo}/commit/{sha} or https://github.com/{owner}/{repo}/pull/{number}.',
    };
  }

  const apiUrl = commitMatch
    ? `https://api.github.com/repos/${commitMatch[1]}/${commitMatch[2]}/commits/${commitMatch[3]}`
    : `https://api.github.com/repos/${pullMatch![1]}/${pullMatch![2]}/pulls/${pullMatch![3]}`;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), GITHUB_API_TIMEOUT_MS);

  try {
    const response = await fetch(apiUrl, {
      headers: {
        Accept: 'application/vnd.github+json',
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      return {
        verified: false,
        summary: `GitHub returned 404 (not found or private repository). ${PRIVATE_REPO_HINT}`,
      };
    }
    if (response.status === 403 || response.status === 429) {
      return {
        verified: false,
        summary: `GitHub API rate limit or access denied (HTTP ${response.status}). Try again later, or use Local AGY Repo Verify / Hardcore Timed Challenge.`,
      };
    }
    if (!response.ok) {
      return {
        verified: false,
        summary: `GitHub API returned HTTP ${response.status}. ${PRIVATE_REPO_HINT}`,
      };
    }

    if (commitMatch) {
      const data = (await response.json()) as GitHubCommitApiResponse;
      const additions = Number(data.stats?.additions ?? 0);
      const deletions = Number(data.stats?.deletions ?? 0);
      const filesChanged = Array.isArray(data.files) ? data.files.length : 0;
      const sha = typeof data.sha === 'string' ? data.sha : commitMatch[3];
      const firstLine = (data.commit?.message ?? 'Commit').split(/\r?\n/)[0].trim();

      if (additions + deletions <= 0) {
        return {
          verified: false,
          sha,
          filesChanged,
          additions,
          deletions,
          summary: `Commit ${sha.slice(0, 7)} has 0 changed lines (+0/-0). Submit a commit with real implementation changes.`,
        };
      }

      return {
        verified: true,
        sha,
        filesChanged,
        additions,
        deletions,
        summary: `Verified commit ${sha.slice(0, 7)}: "${firstLine}" (${filesChanged} file${filesChanged === 1 ? '' : 's'}, +${additions}/-${deletions})`,
      };
    }

    const data = (await response.json()) as GitHubPullApiResponse;
    const additions = Number(data.additions ?? 0);
    const deletions = Number(data.deletions ?? 0);
    const filesChanged = Number(data.changed_files ?? 0);
    const sha = typeof data.head?.sha === 'string' ? data.head.sha : undefined;
    const prNumber = data.number ?? Number(pullMatch![3]);
    const status = data.merged ? 'merged' : data.state ?? 'open';
    const title = (data.title ?? 'Pull Request').trim();

    if (additions + deletions <= 0) {
      return {
        verified: false,
        sha,
        filesChanged,
        additions,
        deletions,
        summary: `PR #${prNumber} has 0 changed lines (+0/-0). Submit a PR with real implementation changes.`,
      };
    }

    return {
      verified: true,
      sha,
      filesChanged,
      additions,
      deletions,
      summary: `Verified PR #${prNumber} (${status}): "${title}" (${filesChanged} file${filesChanged === 1 ? '' : 's'}, +${additions}/-${deletions})`,
    };
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      verified: false,
      summary: isAbort
        ? `GitHub verification timed out after 7s. ${PRIVATE_REPO_HINT}`
        : `Could not reach GitHub API (${err instanceof Error ? err.message : String(err)}). ${PRIVATE_REPO_HINT}`,
    };
  } finally {
    clearTimeout(timer);
  }
}
