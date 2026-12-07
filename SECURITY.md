# Security policy

## Reporting a vulnerability
Please report security issues privately through GitHub's
[private vulnerability reporting](https://github.com/yvesdlf/HospitalityCoreOS/security/advisories/new).
Do not open a public issue. You should get a first reply within 5 working days.

## Supported versions
HCOS is pre-release. Only the latest `main` is supported.

## How the project protects data
- Data access is enforced in Postgres with row-level security, not only in the UI.
- Only the public Supabase URL and anon key reach the browser; every other secret
  lives in Supabase function secrets or the CI secret store, never in the repo.
- Every pull request runs a secret scan (gitleaks) and fails if a credential is found.
- HCOS never processes card payments, which keeps it out of PCI scope.
- Every third-party package and its licence is listed in [docs/DEPENDENCIES.md](docs/DEPENDENCIES.md);
  CI fails if a direct dependency is missing from that register.

## If a secret is committed
Rotate it first, then remove it from history. Treat any secret that reached GitHub as leaked,
even if the commit was removed.
