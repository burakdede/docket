# Try the file-counting example locally

[Issue #1](https://github.com/burakdede/docket-demo/issues/1#issuecomment-7714301867) asks for two things. Count both unpublished files and leave the Git staging area untouched. A count of two alone could hide a serious bug if the tool staged the user’s edits.

## Run the regression test

With Git and Node.js 24 or newer, run these commands from a fresh Docket checkout you’ve reviewed. No GitHub login, global installation or agent is needed. The test creates and removes its own temporary Git repository.

```sh
npm ci --ignore-scripts
npm run compile:tests
node --test --test-name-pattern="counts partial and untracked work" .test-dist/tests/gate/runner.test.js
```

Look for one passing test named **counts partial and untracked work without touching HEAD or the index**. [The local test](../tests/gate/runner.test.ts) exercises Docket’s verification logic. The [demo PR](https://github.com/burakdede/docket-demo/pull/3/files) tests the same behavior through the CLI.

## Read the test as a reviewer

In the demo, the contributor stages one version of `tracked.txt`, edits it again, and creates `new.txt`. A comparison of the commit with itself sees zero changes. Open [the test diff](https://github.com/burakdede/docket-demo/pull/3/files) and follow the assertions after verification.

| Question | What the test checks |
| --- | --- |
| Did the count include both files? | `report.files_changed` equals `2`. |
| Did verification rewrite the index? | The bytes of `.git/index` match the saved copy. |
| Did the two versions stay distinct? | `git show :tracked.txt` returns `staged`. Reading the working file returns `final`. |

The last two checks answer the reviewer’s question. The [author’s report](https://github.com/burakdede/docket-demo/pull/3) describes the result. Docket evaluated no CI checks in this demo.

[See how the review card works](./invitations.md#read-the-review-card) · [Inspect the live issue](../README.md#try-the-cli-on-a-live-issue) · [Try one issue in your project](./maintainers.md#first-invitation)
