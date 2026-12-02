# QoreChain Build Before Q-Day — Hybrid Activation Window + Sealed Bounty Pocket
#
# `make verify` is the gate: fully offline (no key, no chain, no secrets).
# `make probe` is live and NON-BLOCKING: diana re-genesis can invalidate
# live state while the repo is still correct.
# First run needs network once so npx can fetch solc@0.8.24 (cached after).

.PHONY: verify manifest probe test typecheck

verify: typecheck test
	@echo "--- artifact byte-identity + manifest ---"
	node scripts/verify-artifact.mjs
	node scripts/make-manifest.mjs
	@echo "VERIFY OK: typecheck clean, tests green, artifact byte-identical, manifest matches."

manifest:
	node scripts/make-manifest.mjs

probe:
	npx tsx scripts/probe.ts

test:
	npm test

typecheck:
	npm run typecheck
