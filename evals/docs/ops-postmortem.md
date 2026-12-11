# Incident Postmortem

## Summary

On 2026-03-04 the export service returned errors for 27 minutes. 340 requests failed and no data was lost.

## Timeline

The first alert fired at 14:02 after 5 failed health checks. The on-call engineer rolled back release 8.4 at 14:19. Service recovered at 14:29.

## Cause

A configuration change reduced the worker pool from 16 to 2 processes. The change passed review because the test environment used 4 workers.

## Actions

Increase the minimum worker count check, add a load test with 200 concurrent exports and require a second reviewer for capacity changes. Owner: platform team, due in 30 days.

## Notes

Reviewers flagged document 2 for a follow-up in Q3. The owner will confirm the figures with finance before the next cycle. Any correction is logged in the appendix for traceability.
