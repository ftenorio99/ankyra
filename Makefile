.PHONY: lint test e2e screenshots db-up db-down db-migrate release-images deploy-test

# Arquitetura do servidor. O CI troca para linux/amd64 ao testar a pilha (SPEC-134).
PLATFORM ?= linux/arm64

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

# Imagem de produção para o app-publish do stoa (ADR 0013): ankyra:<TAG>, com TAG = os 12 primeiros
# caracteres do SHA do commit. A tag é validada antes de qualquer build.
release-images:
	@echo "$(TAG)" | grep -Eq '^[0-9a-f]{12}$$' || { echo "TAG obrigatória: 12 caracteres hexadecimais minúsculos (make release-images TAG=<tag>)" >&2; exit 1; }
	docker buildx build --platform $(PLATFORM) --build-arg NODE_VERSION="$$(cat .nvmrc)" --tag ankyra:$(TAG) --load .

# Sobe a pilha de deploy/prod/ no Docker local (projeto ankyra-test) e confere as regras do stoa.
# Precisa de Docker e fica fora do `make test`. Usa a imagem do commit atual, gerada para esta máquina.
deploy-test:
	$(MAKE) release-images TAG=$$(git rev-parse --short=12 HEAD) PLATFORM=linux/$$(docker version --format '{{.Server.Arch}}')
	tests/deploy/prod-stack.sh ankyra:$$(git rev-parse --short=12 HEAD)
