# Where contributors encounter friction

A missing assignment and an overlapping PR call for different responses. One project might want contributors to wait for an invitation. Another might want them to compare approaches. Both decisions are easier when contributors can see the project’s expectations before coding.

## What we counted

The 14 December 2026 sample covers 100 recently created pull requests per project, across all states. [Inspect the 300 records](./pr_sample.csv) with links to GitHub, timestamps, inclusion flags, issue numbers, and assignment notices.

| Project | External PRs | With a closing link | Shared issues | With overlap |
| --- | ---: | ---: | ---: | ---: |
| LangChain | 55 | 39 | 5 | 0 |
| Apache DataFusion | 90 | 47 | 4 | 4 |
| pandas | 69 | 38 | 0 | 0 |
| **Total** | **214** | **124** | **9** | **4** |

The first two columns of counts refer to PRs. The last two refer to issues. Only 124 of 214 external PRs had a closing link we could match, so the table can miss work coordinated elsewhere.

## Missing assignment

LangChain’s bot cited missing assignment on **37 of 55 external PRs (67%)**. That share uses all external PRs as the denominator, including those still open. See the project’s [contribution discussion](https://github.com/langchain-ai/langchain/discussions/35700).

Twelve PRs targeted five issues across multiple authors. None of those issues had overlapping open PRs. For example, [#42438](https://github.com/langchain-ai/langchain/pull/42438#issuecomment-7645890206) closed on December 12. [#42459](https://github.com/langchain-ai/langchain/pull/42459#issuecomment-7673027647) opened the next day for the same issue. Both authors received a missing-assignment notice.

**Before coding**, contributors need to see whether the maintainer wants a fix and how to get assigned.

## Parallel work

At Apache DataFusion, [#28305](https://github.com/apache/datafusion/pull/28305) and [#28306](https://github.com/apache/datafusion/pull/28306) both referenced issue #28293 and were open together. Seven distinct authors opened the eight PRs across the four shared issues. All four had overlapping attempts. DataFusion’s [contributor guide](https://github.com/apache/datafusion/blob/main/docs/source/contributor-guide/index.md) allows parallel work.

**Before starting another patch**, contributors need to see existing attempts so they can decide whether to test one, review it, or try a different approach.

## When existing tools suffice

[pandas already coordinates assignments](https://github.com/pandas-dev/pandas/blob/main/doc/source/development/contributing.rst). We found no shared issues among 38 external PRs with a closing link. This sample cannot establish why. If your current workflow answers these questions, keep it.

## How to check the counts

1. **Select the sample.** Use the [CSV](./pr_sample.csv) to keep the same PRs. The number ranges were LangChain #42318–42478, DataFusion #28150–28306, and pandas #72905–73070. Issue numbers share the sequence, so gaps are expected.
2. **Filter external authors.** Keep rows with `external` equal to 1. These were GitHub User accounts excluding owners, members, and collaborators. Each `author_key` identifies one author within a project.
3. **Match issues.** Strip HTML comments from PR descriptions and look for same-repository closing keywords such as `Fixes #42`. Split `closing_issues` on spaces. Count each PR once for link coverage and each issue once per project when two or more distinct authors targeted it.
4. **Compare timestamps.** For a pair of different authors on one issue, check whether the later PR opened before the earlier one closed. A blank closure time means the PR was still open at observation. Count each overlapping issue once.
5. **Check notices.** For closed, unmerged LangChain PRs in scope, inspect the first five comments for a bot citing missing assignment. Each nonempty `assignment_notice` links to the qualifying comment.

The CSV reconstructs the sample from public GitHub records. Subsequent edits, reopens, manual links, and coordination outside GitHub can change the picture. These observations cannot establish an industry-wide rate, AI authorship, duplicated code, or hours lost. The [pilot](./pilot.md) describes how to measure review effort.
