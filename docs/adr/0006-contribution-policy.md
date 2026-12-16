# Keep contribution rules separate from ownership

## Status

Accepted

## Context

Projects can reserve selected invitations for manual work. Label data can be missing and older readers reject unfamiliar settings. Docket hashes the selected policy with each invitation.

## Decision

Keep contribution rules optional in the shared v1 file. A pure access check can deny assistance but never assign work. With exclusions configured, missing labels stop assisted operations. Manual work still follows the existing ownership decision. Description and disclosure rules ask authors for input without inferring authorship.

Omit default additions from the invitation hash. Include explicit restrictions so changed terms follow the existing acceptance process. Preserve the public issue shape.

## Consequences

Upgrading alone keeps active invitations intact. Upgrade all readers before adding keys and remove them before reverting. Invalid settings suspend decisions. Diagnostics identify the setting without printing rejected values.
