// Keep native media contexts out of local test runs, including single-file invocations.
export const hostedTransport =
  process.platform === "linux" &&
  process.env.GITHUB_ACTIONS === "true" &&
  process.env.RUNNER_ENVIRONMENT === "github-hosted";
