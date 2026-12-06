import { pathToFileURL } from "node:url";

/** @param {{repo:string, sha:string, token:string, fetcher?:typeof fetch}} input */
export async function verifyReleaseCandidate({ repo, sha, token, fetcher = fetch }) {
  if (!/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(repo) ||
      !/^[a-f0-9]{40}$/.test(sha) || !token)
    throw new Error("Supply a repository, exact candidate commit and read-only Actions token.");
  const root = "https://api.github.com/repos/" + repo;
  async function json(path) {
    const response = await fetcher(root + path, {
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2022-11-28",
      },
      redirect: "error", signal: AbortSignal.timeout(15000),
    });
    if (!response.ok) throw new Error("GitHub release evidence is unavailable.");
    return response.json();
  }
  const { workflow_runs: runs } = await json(
    "/actions/workflows/check.yml/runs?branch=main&event=push&per_page=20&head_sha=" + sha,
  );
  const run = (Array.isArray(runs) ? runs : []).find(item =>
    item.head_sha === sha && item.head_branch === "main" && item.event === "push" &&
    item.head_repository?.full_name?.toLowerCase() === repo.toLowerCase(),
  );
  if (!run || run.status !== "completed" || run.conclusion !== "success" ||
      !Number.isSafeInteger(run.id) || run.id <= 0 ||
      !Number.isSafeInteger(run.run_attempt) || run.run_attempt <= 0)
    throw new Error("The exact main commit does not have a current passing Booking checks run.");
  const { jobs } = await json("/actions/runs/" + run.id + "/attempts/" + run.run_attempt + "/jobs?per_page=50");
  const required = (Array.isArray(jobs) ? jobs : []).filter(job => job.name === "verify");
  if (required.length !== 1 || required[0].head_sha !== sha ||
      required[0].status !== "completed" || required[0].conclusion !== "success")
    throw new Error("The required verify job did not pass for that exact commit.");
  const steps = Array.isArray(required[0].steps) ? required[0].steps : [];
  for (const needed of ["Booking lifecycle, guest recovery and clinic isolation", "Published and patient routes"]) {
    if (!steps.some(step => step.name === needed && step.status === "completed" && step.conclusion === "success"))
      throw new Error("The exact commit is missing successful critical test evidence.");
  }
  return "https://github.com/" + repo + "/actions/runs/" + run.id;
}

async function main() {
  try {
    if (process.env.GITHUB_ACTIONS === "true" && process.env.GITHUB_REF !== "refs/heads/main")
      throw new Error("Run release preflight from the main branch.");
    const url = await verifyReleaseCandidate({
      repo:process.env.GITHUB_REPOSITORY ?? "",
      sha:process.env.MEDBOOK_RELEASE_SHA ?? "",
      token:process.env.GH_TOKEN ?? "",
    });
    console.log("Exact-commit release checks passed:",url);
    console.log("This is evidence only. No migration, promotion or booking switch was run.");
  } catch (error) {
    console.error(error instanceof Error ? error.message : "Release evidence check failed.");
    process.exitCode = 1;
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) void main();
