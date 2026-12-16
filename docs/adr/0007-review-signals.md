# Separate provider checks from review decisions

## Status

Accepted

## Context

A contributor can describe a result from a different commit. Another app can publish a check with the same name. Neither establishes the configured result on the current head.

## Decision

Match app, name and commit in the GitHub adapter. Pass normalized outcomes to the review queue. Discard incomplete pages and ignore checks without an app identity. Keep the report source and unknown freshness separate from checks. Return the next actor with the decision. Give overdue blocked or missing checks precedence over author fixes.

## Consequences

The queue can be tested without GitHub identifiers or workflow events. An unavailable check list can delay review until a refresh. Incomplete paths require immediate maintainer attention. A response can return work to the reviewer while the original review remains in effect.
