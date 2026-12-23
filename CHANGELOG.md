# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project follows [Semantic Versioning](https://semver.org).

## [0.1.0] - 2026-12-22

First version, a TypeScript port of the Rust crate
[`smitebrain-api`](https://github.com/Dat-Boi-Joe/smitebrain-api-rust).

### Added

- A typed method for every operation in the SmiteBrain API, with responses
  checked at runtime against the same definitions as their types.
- Conditional requests with `ifNoneMatch`, automatic retry (off by default) and
  an `AbortSignal` on every call.
- Media download and problem reports (feedback).

[0.1.0]: https://github.com/Dat-Boi-Joe/smitebrain-api-ts/releases/tag/v0.1.0
