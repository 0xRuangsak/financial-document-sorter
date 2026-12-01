.PHONY: up down test

up:
	@test -f .env || cp .env.example .env
	docker compose up --build

down:
	docker compose down

test:
	cargo test --manifest-path backend/Cargo.toml --locked
