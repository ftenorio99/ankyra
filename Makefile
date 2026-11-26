.PHONY: lint test e2e screenshots db-up db-down db-migrate

lint:
	npm run lint
	npm run typecheck

test:
	npm test

e2e:
	npm run e2e

# Screenshots das telas em screenshots/ (sobe o banco e o app, como o e2e).
screenshots:
	node tests/e2e/run.mjs telas

# Banco local (Postgres do Compose). O volume permanece depois do db-down.
db-up:
	docker compose up -d --wait db

db-down:
	docker compose down

db-migrate:
	npm run db:migrate -w @ankyra/web
