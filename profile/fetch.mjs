import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const configPath = path.join(__dirname, "config.json");
const config = JSON.parse(await fs.readFile(configPath, "utf8"));

const token = process.env.GITHUB_TOKEN;
const username = config.username || "aditya2806406";
const outputDir = path.join(__dirname, "data");
const outputFile = path.join(outputDir, "github.json");

if (!token) {
  console.log("GITHUB_TOKEN not configured. Skipping live data fetch.");
  console.log("Sample data will be used by the renderer.");
  process.exit(0);
}

const PROFILE_AND_REPOS_QUERY = `
query($login: String!, $cursor: String) {
  rateLimit {
    remaining
    resetAt
  }
  user(login: $login) {
    name
    login
    avatarUrl
    bio
    location
    websiteUrl
    followers { totalCount }
    following { totalCount }

    contributionsCollection {
      totalCommitContributions
      totalPullRequestContributions
      totalIssueContributions
      contributionCalendar {
        totalContributions
        weeks {
          contributionDays {
            date
            contributionCount
            color
          }
        }
      }
    }

    repositories(
      first: 100
      after: $cursor
      ownerAffiliations: OWNER
      privacy: PUBLIC
      orderBy: { field: UPDATED_AT, direction: DESC }
    ) {
      totalCount
      pageInfo {
        hasNextPage
        endCursor
      }
      nodes {
        name
        description
        url
        isFork
        isPrivate
        updatedAt
        stargazerCount
        forkCount
        primaryLanguage { name color }
        repositoryTopics(first: 10) {
          nodes {
            topic { name }
          }
        }
        languages(first: 20, orderBy: { field: SIZE, direction: DESC }) {
          edges {
            size
            node { name color }
          }
        }
        readmeUpper: object(expression: "HEAD:README.md") {
          ... on Blob { text }
        }
        readmeLower: object(expression: "HEAD:readme.md") {
          ... on Blob { text }
        }
      }
    }
  }
}
`;

function extractReadmeExcerpt(rawText) {
  if (!rawText) return "";
  const lines = rawText
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/<[^>]+>/g, " ")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(
      (l) =>
        l &&
        !l.startsWith("#") &&
        !l.startsWith("!") &&
        !l.startsWith("[!") &&
        !l.startsWith("---") &&
        !l.startsWith("===") &&
        !l.startsWith(">") &&
        l.length > 20
    );
  const first = lines[0] || "";
  return first.replace(/\[([^\]]+)\]\([^)]+\)/g, "$1").replace(/[*_`]/g, "").slice(0, 180).trim();
}

async function graphqlRequest(query, variables) {
  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
      "User-Agent": `${username}-profile-readme`
    },
    body: JSON.stringify({ query, variables })
  });

  if (response.status === 403 || response.status === 429) {
    const reset = response.headers.get("x-ratelimit-reset");
    throw new Error(`GitHub API rate limit exceeded (HTTP ${response.status}, reset: ${reset || "unknown"}).`);
  }
  if (!response.ok) {
    throw new Error(`GitHub API returned HTTP ${response.status}`);
  }

  const result = await response.json();
  if (result.errors?.length) {
    throw new Error(result.errors.map((e) => e.message).join("; "));
  }
  return result.data;
}

async function fetchGitHubData() {
  console.log(`Fetching GitHub data for ${username}...`);

  let cursor = null;
  let user = null;
  const allRepoNodes = [];
  let totalPublicRepoCount = 0;

  while (true) {
    const payload = await graphqlRequest(PROFILE_AND_REPOS_QUERY, { login: username, cursor });
    if (payload?.rateLimit?.remaining !== undefined && payload.rateLimit.remaining < 5) {
      console.warn(`Warning: GitHub GraphQL rate limit low (${payload.rateLimit.remaining} remaining).`);
    }
    const u = payload?.user;
    if (!u) {
      throw new Error(`GitHub user "${username}" was not found.`);
    }
    if (!user) user = u;
    totalPublicRepoCount = u.repositories.totalCount;
    allRepoNodes.push(...(u.repositories.nodes || []));

    if (!u.repositories.pageInfo?.hasNextPage) break;
    cursor = u.repositories.pageInfo.endCursor;
  }

  const collection = user.contributionsCollection;
  const calendar = collection.contributionCalendar;
  const days = calendar.weeks.flatMap((week) => week.contributionDays);

  let longestStreak = 0;
  let currentStreak = 0;
  let runningStreak = 0;
  let runningStart = null;
  let longestStreakStart = null;
  let longestStreakEnd = null;
  let currentStreakStart = null;
  let currentStreakEnd = null;

  for (const day of days) {
    if (day.contributionCount > 0) {
      if (runningStreak === 0) runningStart = day.date;
      runningStreak++;
      if (runningStreak > longestStreak) {
        longestStreak = runningStreak;
        longestStreakStart = runningStart;
        longestStreakEnd = day.date;
      }
    } else {
      runningStreak = 0;
      runningStart = null;
    }
  }

  for (let i = days.length - 1; i >= 0; i--) {
    if (days[i].contributionCount > 0) {
      if (currentStreak === 0) currentStreakEnd = days[i].date;
      currentStreakStart = days[i].date;
      currentStreak++;
    } else if (i !== days.length - 1) {
      break;
    }
  }

  // Aggregate language bytes across original (non-fork) public repositories.
  const languageMap = new Map();
  for (const repo of allRepoNodes) {
    if (repo.isFork) continue;
    for (const edge of repo.languages?.edges || []) {
      const language = edge.node.name;
      const existing = languageMap.get(language) || {
        name: language,
        color: edge.node.color,
        size: 0
      };
      existing.size += edge.size;
      languageMap.set(language, existing);
    }
  }

  const languages = [...languageMap.values()].sort((a, b) => b.size - a.size);
  const totalLanguageBytes = languages.reduce((sum, language) => sum + language.size, 0);
  const formattedLanguages = languages.map((language) => ({
    ...language,
    percentage: totalLanguageBytes ? Number(((language.size / totalLanguageBytes) * 100).toFixed(2)) : 0
  }));

  const repositories = allRepoNodes.map((repo) => {
    const topics = (repo.repositoryTopics?.nodes || []).map((t) => t.topic?.name).filter(Boolean);
    const repoLanguages = (repo.languages?.edges || []).map((e) => e.node?.name).filter(Boolean);
    const readmeText = repo.readmeUpper?.text || repo.readmeLower?.text || "";
    const readmeExcerpt = extractReadmeExcerpt(readmeText);
    return {
      name: repo.name,
      description: repo.description || "",
      readmeExcerpt,
      url: repo.url,
      isFork: Boolean(repo.isFork),
      isPrivate: Boolean(repo.isPrivate),
      updatedAt: repo.updatedAt,
      stars: repo.stargazerCount || 0,
      forks: repo.forkCount || 0,
      language: repo.primaryLanguage?.name || null,
      languageColor: repo.primaryLanguage?.color || null,
      topics,
      languages: repoLanguages
    };
  });

  const totalStars = repositories.reduce((sum, repo) => sum + repo.stars, 0);

  const data = {
    fetchedAt: new Date().toISOString(),
    username: user.login,
    name: user.name,
    avatarUrl: user.avatarUrl,
    bio: user.bio,
    location: user.location,
    websiteUrl: user.websiteUrl,
    followers: user.followers.totalCount,
    following: user.following.totalCount,

    stats: {
      commits: collection.totalCommitContributions,
      pullRequests: collection.totalPullRequestContributions,
      issues: collection.totalIssueContributions,
      repositories: totalPublicRepoCount,
      stars: totalStars
    },

    contributions: {
      total: calendar.totalContributions,
      days
    },

    streak: {
      current: currentStreak,
      currentStreakStart,
      currentStreakEnd,
      longest: longestStreak,
      longestStreakStart,
      longestStreakEnd
    },

    languages: formattedLanguages,
    repositories
  };

  await fs.mkdir(outputDir, { recursive: true });
  await fs.writeFile(outputFile, JSON.stringify(data, null, 2), "utf8");

  console.log("GitHub data fetched successfully!");
  console.log(`Public repositories fetched: ${repositories.length} (totalCount: ${totalPublicRepoCount})`);
  console.log(`Stars: ${totalStars}`);
  console.log(`Contributions: ${calendar.totalContributions}`);
  console.log(`Saved: ${outputFile}`);
}

fetchGitHubData().catch((error) => {
  console.error("GitHub data fetch failed:", error.message);
  process.exitCode = 1;
});
