# Preserve pull request templates

## Status

Accepted

## Context

Projects already use testing sections, disclosure prompts and sign-off checkboxes. An example in a code block can look like a real heading.

## Decision

Parse GitHub Flavored Markdown with remark. Find the requested heading in the document structure and insert missing evidence at its source offset. Preserve the remaining bytes. Ask the author to resolve duplicate headings.

## Consequences

The parser adds dependencies. A template can keep its own formatting and legal attestations. A contributor statement remains a report even if it says every test passed.
