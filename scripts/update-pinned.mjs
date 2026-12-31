import fs from "node:fs";
import path from "node:path";

const USERNAME = process.env.GITHUB_USERNAME || "richard-thiongo";
const TOKEN = process.env.GITHUB_TOKEN;
const README_PATH = path.resolve(process.cwd(), "README.md");

const START_MARKER = "<!-- PINNED-PROJECTS:START -->";
const END_MARKER = "<!-- PINNED-PROJECTS:END -->";

if (!TOKEN) {
  console.error("Missing GITHUB_TOKEN environment variable.");
  process.exit(1);
}

async function fetchPinnedRepos(username) {
  const query = `
    query ($login: String!) {
      user(login: $login) {
        pinnedItems(first: 6, types: REPOSITORY) {
          nodes {
            ... on Repository {
              name
              description
              url
            }
          }
        }
      }
    }
  `;

  const response = await fetch("https://api.github.com/graphql", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      "Content-Type": "application/json",
      "User-Agent": "update-pinned-readme-action",
    },
    body: JSON.stringify({ query, variables: { login: username } }),
  });

  if (!response.ok) {
    throw new Error(`GitHub GraphQL API error: ${response.status} ${response.statusText}`);
  }

  const json = await response.json();
  if (json.errors?.length) {
    throw new Error(`GraphQL errors: ${JSON.stringify(json.errors)}`);
  }

  return (json.data?.user?.pinnedItems?.nodes || []).filter(Boolean);
}

function buildList(repos) {
  return repos
    .map((repo) => {
      const description = repo.description?.trim() || "No description provided.";
      return `- **[${repo.name}](${repo.url})** — ${description}`;
    })
    .join("\n");
}

async function main() {
  const repos = await fetchPinnedRepos(USERNAME);

  if (repos.length === 0) {
    console.log(`No pinned repositories found for ${USERNAME}. Leaving README.md unchanged.`);
    return;
  }

  const readme = fs.readFileSync(README_PATH, "utf8");
  const startIdx = readme.indexOf(START_MARKER);
  const endIdx = readme.indexOf(END_MARKER);

  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error(`Could not find ${START_MARKER} ... ${END_MARKER} markers in README.md.`);
  }

  const listMarkdown = buildList(repos);
  const updated =
    readme.slice(0, startIdx + START_MARKER.length) +
    "\n" +
    listMarkdown +
    "\n" +
    readme.slice(endIdx);

  if (updated === readme) {
    console.log("README.md pinned projects are already up to date.");
    return;
  }

  fs.writeFileSync(README_PATH, updated, "utf8");
  console.log(`Updated README.md with ${repos.length} pinned repo(s): ${repos.map((r) => r.name).join(", ")}`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
