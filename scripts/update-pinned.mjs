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
              owner {
                login
              }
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

function buildCardCell(repo, colspan = 1) {
  const owner = repo.owner.login;
  const name = repo.name;
  const repoUrl = `https://github.com/${owner}/${name}`;
  const cardUrl =
    `https://github-readme-stats.vercel.app/api/pin/` +
    `?username=${encodeURIComponent(owner)}` +
    `&repo=${encodeURIComponent(name)}` +
    `&bg_color=0f233a` +
    `&title_color=2dd4bf` +
    `&text_color=e2e8f0` +
    `&icon_color=2dd4bf` +
    `&border_color=1e3a5f` +
    `&border_radius=8`;
  const widthAttr = colspan === 2 ? '50%' : '100%';
  const colspanAttr = colspan > 1 ? ` colspan="${colspan}"` : "";

  return [
    `    <td align="center" width="${colspan === 2 ? "100%" : "50%"}"${colspanAttr}>`,
    `      <a href="${repoUrl}">`,
    `        <img width="${widthAttr}" src="${cardUrl}" alt="${name}" />`,
    `      </a>`,
    `    </td>`,
  ].join("\n");
}

function buildTable(repos) {
  const rows = [];
  for (let i = 0; i < repos.length; i += 2) {
    const first = repos[i];
    const second = repos[i + 1];
    if (second) {
      rows.push(["  <tr>", buildCardCell(first), buildCardCell(second), "  </tr>"].join("\n"));
    } else {
      rows.push(["  <tr>", buildCardCell(first, 2), "  </tr>"].join("\n"));
    }
  }
  return ["<table>", ...rows, "</table>"].join("\n");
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

  const tableHtml = buildTable(repos);
  const updated =
    readme.slice(0, startIdx + START_MARKER.length) +
    "\n" +
    tableHtml +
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
