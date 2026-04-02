.PHONY: install build test lint format dev docker-up docker-down seed clean help

help: ## Show this help
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

install: ## Install all dependencies
	pnpm install

build: ## Build all packages
	pnpm build

test: ## Run all tests
	pnpm test

test-coverage: ## Run tests with coverage
	pnpm test:coverage

lint: ## Lint all TypeScript files
	pnpm lint

lint-fix: ## Lint and auto-fix
	pnpm lint:fix

format: ## Format all files with Prettier
	pnpm format

dev: ## Start all services in development mode
	pnpm dev

dev-api: ## Start only the API gateway
	pnpm dev:api

dev-relay: ## Start only the relay service
	pnpm dev:relay

docker-up: ## Start all Docker services
	docker-compose up -d

docker-down: ## Stop all Docker services
	docker-compose down

docker-build: ## Build Docker images
	docker-compose build

docker-logs: ## Tail Docker logs
	docker-compose logs -f

seed: ## Seed the database with sample data
	pnpm seed

clean: ## Remove all build artifacts and node_modules
	pnpm clean
	find . -name "node_modules" -type d -prune -exec rm -rf '{}' +

setup: install build ## Full project setup
	cp -n .env.example .env || true
	@echo "Setup complete. Edit .env and run 'make dev' or 'make docker-up'"
