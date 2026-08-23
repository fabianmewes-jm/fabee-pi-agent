# `fabee-pi-agent`

`fabee-pi-agent` is a Bee Dance speaking worker runtime. It executes
coding-agent turns over a local Unix socket and is distributed as a container
image.

It is intended to sit behind `@jobmatchme/bee-worker-sidecar`: the agent speaks
Bee Dance envelopes locally, while the sidecar handles NATS-facing transport and
subject routing.

## What this runtime does

- listens on a Unix socket for framed Bee Dance envelopes
- responds to `protocol.hello` with `protocol.welcome`
- accepts `turn.start` and `turn.cancel` commands
- executes turns with the familiar `pi-*` coding-agent tool stack
- emits Bee Dance event envelopes such as `run.started`, `item.appended`,
  `item.updated`, `run.completed`, and `run.failed`

## What this runtime does not do

- no direct NATS connection
- no Slack transport or gateway responsibilities
- no generic Slack ingress/response handling; individual tools may still return Slack-ready Markdown

## Design intent

The package is the local execution half of a two-container pod shape:

- `bee-pi-agent` owns agent execution and local state
- `bee-worker-sidecar` owns NATS connectivity and Bee subject routing

## Upstream provenance

This package is derived in part from
[`pi-mom`](https://github.com/badlogic/pi-mono/tree/main/packages/mom) by Mario
Zechner. The upstream package is MIT licensed, and selected files in this
package were copied or adapted under that license.

See [UPSTREAM.md](./UPSTREAM.md) for file-level provenance details.

## Socket protocol

`bee-pi-agent` exchanges framed Bee Dance envelopes over a Unix socket. The
expected local flow is:

- sidecar sends `protocol.hello`
- agent replies with `protocol.welcome`
- sidecar sends `turn.start`
- agent streams event envelopes back on the same socket
- sidecar may send `turn.cancel`

### Tool lifecycle events

Each Pi tool execution becomes a transport-neutral Bee Dance action lifecycle
for every transport. The Pi `toolCallId` is preserved as the action item ID.
`item.appended` contains the built-in or extension tool's static user-facing
title, the optional dynamic `args.label`, and `in_progress`; the matching
`item.updated` appends only `complete` or `error`. Tool results, arguments, and
raw errors are never included in these action envelopes. Extension titles fall
back from `tool.label` to `tool.name`.

The default socket path is `/var/run/bee/worker.sock`.

## Run locally

```bash
npm install
npm run build
BEE_PI_AGENT_WORKSPACE_ROOT=/workspace \
BEE_PI_AGENT_SOCKET=/tmp/fabee-pi-agent.sock \
node dist/main.js
```

## Environment

Primary variables:

- `BEE_PI_AGENT_WORKSPACE_ROOT` required workspace root for this worker instance
- `BEE_PI_AGENT_WORKSPACE_CWD` optional working directory inside the workspace
- `BEE_PI_AGENT_STATE_DIR` optional worker state directory
- `BEE_PI_AGENT_MEMORY_FILE` optional memory file path
- `BEE_PI_AGENT_SKILLS_DIR` optional skills directory path
- `BEE_PI_AGENT_SANDBOX` optional `host` or `docker:<container>`
- `BEE_PI_AGENT_DOCKER_WORKSPACE_ROOT` optional visible workspace root inside docker, default `/workspace`
- `BEE_PI_AGENT_SYSTEM_PROMPT_APPEND` optional additional fixed instructions
- `BEE_PI_AGENT_BLOB_STORE_ROOT` optional blob-store root for attachments and artifacts
- `BEE_PI_AGENT_ARTIFACT_INLINE_MAX_BYTES` optional max artifact size embedded into Bee Dance `artifactRef.uri` for downstream uploads; default `5000000` (5 MB). Because inline artifacts are base64-encoded in Bee Dance events, the NATS/server transport payload limit must allow roughly 1.4x this size plus envelope overhead.
- `BEE_PI_AGENT_AUTH_FILE` optional auth file override
- `BEE_PI_AGENT_MODEL_PROVIDER` optional provider override
- `BEE_PI_AGENT_MODEL_ID` optional model override
- `BEE_PI_AGENT_THINKING_LEVEL` optional reasoning level: `off`, `minimal`, `low`, `medium`, `high`, or `xhigh`; default `medium`
- `BEE_PI_AGENT_RETRY_MAX_RETRIES` optional number of automatic retries for transient model errors; default `6`
- `BEE_PI_AGENT_RETRY_BASE_DELAY_MS` optional initial retry delay in milliseconds; default `2000` (exponential backoff)
- `BEE_PI_AGENT_TOOL_MODULES` optional comma-separated extra tool modules
- `BEE_PI_AGENT_MARKET_INSIGHTS_BASE_URL` optional POST Salary Market Insights API route; enables aggregated salary-statistics `market_insights` when set with its token
- `BEE_PI_AGENT_MARKET_INSIGHTS_CONTRACT_URL` optional published entity-facets URL; defaults to `/internal/entity-facets` on the salary API origin
- `BEE_PI_AGENT_MARKET_INSIGHTS_TOKEN` salary API bearer token; never expose this value in prompts, logs, or artifacts
- `BEE_PI_AGENT_NOMINATIM_URL` optional Nominatim search endpoint override for location geocoding
- `BEE_PI_AGENT_COMPANY_BRIEFING_DBT_TARGET` optional dbt target for `company_briefing`, defaulting to `prod`
- `BEE_PI_AGENT_COMPANY_BRIEFING_QUERY_TIMEOUT_SECONDS` optional BI query timeout for `company_briefing`, default `45`
- `BEE_PI_AGENT_DBT_PROJECT_DIR` optional dbt project directory for the built-in `dbt` tool
- `BEE_PI_AGENT_DBT_PROFILES_DIR` optional dbt profiles directory for the built-in `dbt` tool
- `BEE_PI_AGENT_DBT_COMMAND` optional dbt executable path or command name for the built-in `dbt` tool
- `BEE_PI_AGENT_DBT_TARGET` optional default dbt target for the built-in `dbt` tool
- `BEE_PI_AGENT_SOCKET` optional Unix socket path, default `/var/run/bee/worker.sock`
- `OTEL_SERVICE_NAME` OpenTelemetry service name, default `fabee-pi-agent`
- `OTEL_EXPORTER_OTLP_ENDPOINT` OTLP/HTTP collector base URL, default `http://alloy-telemetry.observability.svc.cluster.local:4318`
- `OTEL_EXPORTER_OTLP_TRACES_ENDPOINT` optional full trace endpoint override
- `OTEL_RESOURCE_ATTRIBUTES` optional standard OpenTelemetry resource attributes
- `OTEL_SDK_DISABLED=true` disables trace export
- `FABEE_LOG_INCLUDE_DETAILS=true` opts into diagnostic log details; details are omitted by default to reduce accidental disclosure

Tracing records identifiers, timing, provider/model names, tool names, success, and errors. Prompts, full responses, tool arguments, command text, SQL results, and tool output are not recorded as span attributes.

For OAuth-backed OpenAI usage with a `pi-ai` `auth.json`, use
`BEE_PI_AGENT_MODEL_PROVIDER=openai-codex`. Plain `openai` expects an API key
based provider flow instead.

For migration convenience, the older `PI_AGENT_WORKER_*` variables are still
accepted as fallbacks.

## Market Insights

When configured, `market_insights` is a typed wrapper for the POST Salary Market
Insights route. It returns aggregated salary distributions, not reverse or
candidate matching and not individual job-offer lookup. At startup it loads the
entity-facets contract; the tool description and input schema expose the current
market IDs and projected filters. Boolean filters use `true`/`false`, string
filters use `{ "eq": string }` or `{ "contains": string }`, and number filters
use `{ "eq": number }`, `{ "gt": number }`, or `{ "lt": number }`.

Each slice uses exactly one geography: radius (coordinates or one geocoded
location), county, state, or country. `radiusKm` is sent only when the user
explicitly states a radius; otherwise the wrapper resolves the entity-facets
contract rule and uses 50 km only if no rule exists. The model-visible result includes the
normalized market, geography, filters, timeframe/default assumptions, and
`sampleSize`, `p25`, `median`, `p75`, and `mean`. `joboffer_id` is deliberately
not a projected Market Insights filter because the route is aggregate-only.

## Built-in dbt tool

The worker now includes a built-in `dbt` tool so the agent can:

- list models and analyses via `dbt list`
- preview model output via `dbt show --select ...`
- execute inline SQL via `dbt show --inline ...`
- run targeted `dbt compile`, `test`, and `parse`

The tool intentionally does not expose `dbt build` or `dbt run`; analytics answers should query already-built prod models rather than building models from Slack-triggered turns.

For reliable operation outside a dbt repo, set:

```bash
BEE_PI_AGENT_DBT_PROJECT_DIR=/path/to/dbt-project
BEE_PI_AGENT_DBT_PROFILES_DIR=/path/to/dbt-profiles-dir
BEE_PI_AGENT_DBT_COMMAND=/path/to/dbt
BEE_PI_AGENT_DBT_TARGET=dev
```

If `BEE_PI_AGENT_DBT_COMMAND` is not set, the tool tries a local `.venv/bin/dbt` first and then falls back to `dbt` on `PATH`.

## Built-in Company Briefing tool

The image includes the `company_briefing` worker tool for JobMatch Company Briefings. It is available by default and may also be reused as an extension module.

The tool contract is `companyId`. It queries already-built Analytics/dbt models with the prod target by default, and returns Slack-ready Markdown plus structured non-raw signal details. Company Briefings should use this tool and should not be reconstructed through arbitrary dbt/BI queries in the agent prompt path.

Required operational configuration:

```bash
BEE_PI_AGENT_DBT_PROJECT_DIR=/path/to/dbt-project
BEE_PI_AGENT_DBT_PROFILES_DIR=/path/to/dbt-profiles-dir
```

In JobMatch Kubernetes deployments, Analytics dbt credentials are provided by
Flux infrastructure (for example via `analytics-db-credentials`); the
deployment chart does not create them.

The older `PI_AGENT_WORKER_*` variable names are accepted as fallbacks for the Company Briefing settings as well.

## Docker image

A Dockerfile is included for runtime image builds. Build it locally with:

```bash
docker build -t fabee-pi-agent:local .
```

The Docker image is built directly from the repository source and published to
GHCR. The version in `package.json` remains the source for the image tag; no npm
package is published.

The image is designed to be paired with `bee-worker-sidecar` in the same pod.

## Deployment

The reusable Helm chart is maintained in
[`flux-infrastructure`](https://gitlab.com/jobmatchme/backend/flux-infrastructure/-/tree/main/k8s/ai-agents/charts/fabee-pi-agent).
Cluster-specific image tags and configuration are maintained in
[`flux-clusters-dev`](https://gitlab.com/jobmatchme/backend/flux-clusters-dev/-/tree/main/clusters/bici/ai-agents).

For the one-time Shared Desk rollout cleanup, first review a dry run and then
execute it explicitly. The script only selects legacy `fabee-pi-agent:web:*`
session directories and run logs whose `run.requested.sessionId` has that prefix:

```bash
node scripts/cleanup-legacy-web-sessions.mjs /workspace/.fabee-pi-agent
node scripts/cleanup-legacy-web-sessions.mjs /workspace/.fabee-pi-agent --execute
```

## License

MIT
