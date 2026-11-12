.PHONY: lint test e2e

lint:
	npm run lint
	npm run typecheck

test:
	npm test

e2e:
	npm run e2e:smoke
