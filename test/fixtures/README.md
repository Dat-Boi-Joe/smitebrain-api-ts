# Test fixtures

Recorded from the live API on 2026-12-18, release `r1797556484-e85ff0bde96f4bb4`
unless noted. Never edited by hand.

- `<name>.json`: a response body as it was served.
- `<name>.trimmed.json`: the same, with fewer rows (and only the `names` those
  rows use). The rows that are left, and the counts in `meta`, are unchanged, so
  the counts do not match the number of rows.
- `<name>.synthetic.*`: made for these tests, not recorded.
- `headers.json`: the headers the API sent with each recording.
- `home.json` (release `r1797599548-5565b8c530ced61f`), `api-catalog.json`, the
  feedback receipt and the image come from the tests of the Rust crate
  `smitebrain-api`.
