# Measuring the sidebar

When you switch conversations, the question is how soon you can see the right branch and its first commit. When a commit lands, the question is how soon the new dot and subject appear. Both timings include rendering.

| Local test | Samples | Median | 95th percentile | Slowest |
| --- | ---: | ---: | ---: | ---: |
| Recognized chat to matching graph | 200 | 32 ms | 34 ms | 48 ms |
| Branch delivered to renderer to matching graph | 200 | 31 ms | 33 ms | 44 ms |
| New commit to matching row | 100 | 23 ms | 25 ms | 33 ms |
| First hover to subject | 10 | 1 ms | 1 ms | 1 ms |
| First hover to file statistics | 10 | 26 ms | 39 ms | 39 ms |
| Repeat hover to cached statistics | 10 | 1 ms | 1 ms | 1 ms |

These are observations from one warm run on an Apple M4 with macOS 26.5.1, Node.js 22.21.1, Chrome 159 and the Git 2.56.1 reader built for the Mac package. Git 2.52.0 on the shell path created the fixture and wrote the commits. The two first opens took 43 and 45 ms from branch delivery. Two samples are insufficient to characterize cold starts. Device load, filesystem, Git storage format, repository history and client behavior all matter.

Two additional stress runs after the stalled-read fix used the same reader. With Git 2.52.0 as the writer, median commit visibility was 22 ms. With Git 2.56.1 writing the fixture, it was 28 ms. Both had a 32 ms median for recognized chats. The second run started with packed branch references and took the ordinary Git path on switches. The different runs illustrate variability. They do not isolate the effect of the writer version.

## What the test does

1. Create an isolated local repository with 5,000 seed commits, 334 remote-tracking references, two topic branches and a separate local profile. No fetch or model call is involved.
2. Load the production `/rail` page in Chrome. Feed the real resolver two alternating sample window titles. A temporary SQLite database contains the corresponding thread, working directory and branch fields.
3. For each switch, watch for the matching branch and a rendered row. For new commits, run a local empty commit and wait for its unique subject on the highlighted row. Stop after two animation frames. This approximates visibility. It does not measure physical display latency.
4. Move the pointer over ten rows, then revisit them. Record when the subject and the complete preview enter the DOM. Hover values exclude the time to expand a collapsed panel.
5. Verify all fixture commit messages, the unchanged checkout and the absence of browser errors. Delete the fixture.

The first row includes metadata lookup and the test transport. The second starts at renderer delivery, inside that same measurement. The OS and the agent may take additional time to expose a new title or persist a chat selection. Commit timing begins when the local Git command returns, excluding the time to generate code, write files or make the commit itself. Empty commits isolate the update path. They say little about computing a diff for a large file.

## Compare with 1.2.0

Two paired runs used the same Git 2.56.1 binary, Chrome and fixture, with version order reversed on the second pair. Each run included 60 warm branch switches and 30 new commits. The measurements below are the two run medians.

| Operation | 1.2.0 | 1.3.0 |
| --- | ---: | ---: |
| Branch request to matching graph | 66 / 65 ms | 32 / 31 ms |
| New local commit to matching row | 98 / 99 ms | 22 / 22 ms |

The older UI switches manually and includes the comparison branch. The new chat view loads the selected ancestry first. This compares the two user workflows. It does not isolate a single Git command or measure a native desktop client's reaction time.

## Reproduce

Use Node.js 22.12 or later, a current Git installation and Google Chrome. Run these commands in a source checkout.

```sh
npm ci
npm run bench -- --stress
```

The default run uses 60 switches and 30 commits. `--short` runs 20 switches and 10 commits. `--stress` runs 200 switches and 100 commits. A source checkout normally uses the local Git executable. To match the bundled binary on a clean Apple silicon checkout, run `node scripts/build-git.js` first and place its executable at `node_modules/dugite/git/bin/git` in that disposable checkout. Use `node -p "require('./git').GIT"` to check which executable the reader selected.

## What happens if a read stalls?

Run `node scripts/check-follow.js` after installing the test dependencies. The browser test holds back one history response until the sidebar cancels it. It then writes a real commit to the same branch. The timer runs from the end of that write to the matching row in the browser. This is a fault injection test, separate from the frame timings above.

Before the fix, a local run waited 12.6 seconds for a background check to time out and retry. After the fix, the same test showed the commit in 13 ms during a blocked verification and 116 ms during a blocked automatic refresh. A change event can interrupt a verification immediately. An ordinary automatic read gets 96 ms to finish. Additional writes wait for the replacement read to finish so that a stream of commits cannot keep cancelling every request.

The test also writes another commit during that replacement, hides the sidebar with a read pending and checks the latest tip when it returns. An unresponsive filesystem or a Git process that repeatedly fails can still slow a refresh.

## What keeps it responsive

- A focused view reads 128 commits first. It starts the branch walk and ref lookup together and checks the resulting tip. A slow open can display the verified leading commits up to the first merge while Git orders the full graph.
- A visible sidebar listens for changes to local Git metadata. It checks the selected reference separately to catch a lost filesystem event. Ordinary working files and the object store are outside the directory watch.
- A previously verified loose tip can often reopen without spawning Git. A new loose commit with the expected single parent can appear immediately. Git rechecks the graph in the background. Merges, unusual encodings, packed references and uncertain reads use the normal Git path.
- Changing chats cancels outstanding history work. A failed read retains the last graph for that selection and retries. A successful check that confirms the same data preserves the hovered row.
