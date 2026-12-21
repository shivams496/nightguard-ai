# 🌙 NightGuard AI

### You sleep. Your code gets healthier.

Autonomous overnight software maintenance powered by Future AGI Omega, Tirion and SonarQube Cloud.

![Runtime](https://img.shields.io/badge/Runtime-8%20Hours-6366f1)
![Tests](https://img.shields.io/badge/Tests-163%20Passed-22c55e)
![Cycles](https://img.shields.io/badge/Cycles-32%2F32-22c55e)
![Approval](https://img.shields.io/badge/Merge-Human%20Approval-orange)

**Built for the WeMakeDevs Night Shift Hackathon**

[Execution Evidence](docs/evidence/overnight-summary.json) |
[Verified Repair PR](https://github.com/shivams496/nightguard-demo/pull/4) |
[Demo Repository](https://github.com/shivams496/nightguard-demo)

---

## Overview

NightGuard AI monitors repositories overnight, discovers software defects,
delegates repairs to AI agents, tests candidate changes in isolation,
and prepares evidence for human review.

Developers wake up to a maintenance report containing actionable results.

## Night Shift run log

[Read the 32 timestamped monitoring cycles](runs/monitoring-cycles.json) · [Check the full eight-hour window](docs/evidence/overnight-summary.json)

The public log is an exact copy of the [original cycle export](docs/evidence/monitoring-cycles.json).
It records one repair selection followed by 31 monitoring cycles. The final cycle
finished before the scheduler closed its eight-hour window. The summary records
both endpoints. The revision check finished separately, after the overnight run.
Private agent sessions and raw working directories stay excluded from Git.

## AI tools and contributions

Tirion implemented the bounded demo repair under Omega supervision and helped
finish the offline evidence checker and its regression tests. I also used
OpenAI ChatGPT and Codex for development assistance, debugging, testing, code
review, the dashboard, documentation and demo production. I used AI-generated
artwork in the presentation and Piper (Lessac) for English narration.
The project uses Future AGI Omega for orchestration and SonarQube Cloud
for code analysis. The demo combines a recorded-run replay, Tirion session
screenshots and a separate controlled restart test.

## Interactive Morning Report

[![View Live Dashboard](https://img.shields.io/badge/View_Live_Dashboard-Open_NightGuard_AI-6366f1?style=for-the-badge)](https://singhshivu.me/nightguard-ai/)

Explore the recorded overnight execution, monitoring timeline,
repair comparison and verification evidence.

[Download Interactive Morning Report](docs/index.html)

Download the HTML file and open it in a browser.
No additional installation is required.

## Reproduce the restart test

[SonarQube project](https://sonarcloud.io/project/overview?id=shivams496_nightguard-ai) · [32 timestamped cycles](docs/evidence/monitoring-cycles.json) · [PR verification receipt](docs/evidence/reproduced-repair-verification.json) · [ISC license](LICENSE)

From a clean checkout on Linux with Node.js 24 and npm, run these commands in the repository root. The recovery test uses the real Omega workflow with controlled discovery and execution functions. It does not call a paid model or write to GitHub.

```bash
npm ci --ignore-scripts
node --test tests/autonomous-recovery.test.js
```

To inspect one restart manually, run the following in the same interactive Bash session. The first worker intentionally terminates itself with SIGKILL. A shell message saying `Killed` and exit status 137 are expected. Keep the temporary directory for the second command.

```bash
DIR=$(mktemp -d)
node tests/fixtures/autonomous-crash-worker.mjs "$DIR" after-discovery
cat "$DIR/effects.jsonl"
```

The first log should contain only `discovery`. Resume with the same directory.

```bash
node tests/fixtures/autonomous-crash-worker.mjs "$DIR" resume
cat "$DIR/effects.jsonl"
```

Expect `cycle_completed`, `mergeAllowed: false`, and exactly two log entries in order, one discovery and one execution. An interrupted execution with uncertain side effects is blocked for review. The eight-hour demonstration had no interruptions. These crash tests are separate.

Follow the implementation from [Omega checkpoints](src/workflows/durable-autonomous.js) through [repair orchestration](src/workflows/autonomous.js) to [Tirion delegation](src/services/delegation.js).

## Eight-Hour Execution Results

| Metric | Result |
|---|---|
| Execution duration | 8 hours |
| Elapsed seconds | 28,800 |
| Completed monitoring cycles | 32/32 |
| Failed cycles | 0 |
| Interrupted cycles | 0 |
| Autonomous repair attempts | 1 |
| Duplicate repair attempts | 0 |
| Tests before repair | 5/7 |
| Tests after repair | 7/7 |
| Automatic merges | 0 |

The controlled demonstration ran from December 18, 2026,
21:03 UTC to December 19, 2026, 05:03 UTC.

The first cycle generated a repair. Subsequent cycles continued
monitoring without repeating the same task.

Badges reflect recorded demonstration results.

## Architecture

```mermaid
flowchart TD
    A[Nightly Scheduler] --> B[Omega Durable Workflow]
    B --> C[Scout Agent]
    D[GitHub Issues] --> C
    E[SonarQube Cloud] --> C
    C --> F{Eligible Task}
    F -->|No| G[Monitoring Report]
    F -->|Yes| H[Repair Ledger]
    H --> I[Repair Agent]
    I --> J[Omega Supervisor]
    J --> K[Tirion]
    K --> L[Isolated Git Worktree]
    L --> M[Candidate Inspection]
    M --> N[Bubblewrap Sandbox]
    N --> O[Persistent Repair Archive]
    O --> P[Verification Agent]
    P --> Q[Morning Report]
    G --> Q
    Q --> R[Human Review]
    R --> S[Pull Request]
    S --> T[SonarQube Verification]
    T --> U[Human Merge Decision]
```

## Multi-Agent System

| Agent | Responsibility |
|---|---|
| Scout | Discover and prioritize repository issues |
| Repair | Plan and delegate bounded implementation |
| Verification | Assess candidate evidence and failed checks |

## Technology Integration

### Future AGI Omega

- Multi-agent orchestration
- Durable workflow checkpoints
- Supervised subagent execution
- Persistent execution journals
- Interrupted workflow recovery

### Tirion

- AI-generated software repairs
- Controlled implementation tasks
- Isolated Git worktree execution
- Repository-specific repair instructions

### SonarQube Cloud

- Code quality issue discovery
- Baseline quality gate inspection
- Revision-specific analysis verification
- Pull request quality gate validation

## Real Repair Demonstration

### Incorrect Percentage Discount

[GitHub Issue #3](https://github.com/shivams496/nightguard-demo/issues/3)

The demonstration repository contained an intentional percentage
discount defect.

A 10% discount on 200 incorrectly returned 190.

### Before

```javascript
export function applyDiscount(price, percentage) {
  return price - percentage;
}
```

### AI-Generated Repair

```javascript
export function applyDiscount(price, percentage) {
  return price - price * (percentage / 100);
}
```

### Regression Results

| Test | Before | After |
|---|---:|---:|
| 10% discount on 200 | 190 | 180 |
| 0% discount on 150 | 150 | 150 |
| 100% discount on 250 | 150 | 0 |
| Complete test suite | 5/7 | 7/7 |

Only src/discount.js was modified.

Existing tests and dependencies remained unchanged.

[Review Pull Request #4](https://github.com/shivams496/nightguard-demo/pull/4)

## Reproducibility

The overnight execution recorded a SHA-256 candidate fingerprint
and successful sandbox test results.

After the original temporary workspace became unavailable,
an independent autonomous execution reproduced the exact same
candidate fingerprint against the same base commit.

The reproduced repair was archived, restored into a clean
worktree and independently tested.

Final pull request verification occurred after the overnight run.

| Verification | Result |
|---|---|
| Candidate fingerprint | Exact match |
| Archived patch | 268 bytes |
| Restored tests | 7/7 passed |
| SonarQube PR gate | Passed |
| Final status | Ready for human review |
| Automatic merge | Disabled |

## Execution Evidence

| Artifact | Description |
|---|---|
| [Overnight Summary](docs/evidence/overnight-summary.json) | Eight-hour execution results |
| [Monitoring Cycles](docs/evidence/monitoring-cycles.json) | All 32 timestamped cycles |
| [Repair Patch](docs/evidence/reproduced-repair.patch) | Reproduced source change |
| [Verification Receipt](docs/evidence/reproduced-repair-verification.json) | Final candidate verification |

Run the read-only validator from the repository root:

```sh
npm run evidence:check
node --test tests/overnight-evidence.test.js
```

The validator reads only these four public artifacts. It checks the 32 cycles,
recalculates the elapsed time, reconciles the repair and test records, hashes the
archived patch, and compares the recorded SonarQube check revision with the PR
revision. It also checks that the records require human approval and disallow
merging. It reports each check and exits nonzero on failure. It does not contact
SonarQube or GitHub, rerun the repair, or recreate the original candidate fingerprint.

## Crash Recovery

Controlled recovery tests cover:

- Process interruption after discovery
- Process interruption during execution
- Process interruption after execution
- Scheduler termination between cycles
- Scheduler interruption during an active cycle
- Persistent repair reservations
- Duplicate execution prevention

## Safety Controls

| Control | Implementation |
|---|---|
| Authorization | Repository allowlist |
| Workspace isolation | Detached Git worktrees |
| Candidate testing | Bubblewrap sandbox |
| Network isolation | Separate test network namespace |
| Credential isolation | Cleared sandbox environment |
| Integrity | SHA-256 fingerprints |
| Resource limits | CPU, memory and file limits |
| Duplicate prevention | Persistent repair ledger |
| Concurrent execution | File locking |
| Merge policy | Human approval required |

## Installation

```bash
git clone https://github.com/shivams496/nightguard-ai.git
cd nightguard-ai
npm ci
mkdir -p runs
```

### Prerequisites

- Linux with user namespace support
- Node.js and npm
- Git and GitHub CLI
- Bubblewrap and util-linux
- Omega CLI
- Tirion CLI
- Configured AI provider access
- SonarQube Cloud project

### Validation

```bash
npm run check
npm test
```

### Commands

| Command | Purpose |
|---|---|
| npm start | Repository discovery |
| npm run team | Agent team assessment |
| npm run nightly:smoke | Short scheduler demonstration |
| npm run nightly | Live scheduler |
| npm run demo:discover | Controlled discovery |
| npm run demo:repair | Single repair cycle |
| npm run nightly:demo | Overnight demonstration |
| npm run nightly:resume -- RUN_DIRECTORY | Resume persisted execution |

Live execution requires authentication and authorized repository
configuration. AI provider usage may be consumed.

The demo requires an authorized local repository clone and a valid
runs/publish-path configuration.

## Current Limitations

- The reference deployment runs on Linux.
- Live execution depends on external service availability.
- The controlled demonstration uses intentionally introduced defects.
- Pull request publication requires operator intervention.
- Final merge decisions require human approval.

## Team

**Shivu Labs**

Shivam Singh — Solo Developer

[GitHub](https://github.com/shivams496) |
[LinkedIn](https://www.linkedin.com/in/singhshivam-tech)

---

**NightGuard AI — You sleep. Your code gets healthier.**
