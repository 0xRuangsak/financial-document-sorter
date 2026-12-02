.PHONY: up down clean test

# Build, start, print the URLs, follow the API log. Ctrl+C stops everything
# and removes the containers, network, and data volumes.
up:
	@scripts/up.sh

# Stop a stack started some other way (for example `docker compose up -d`)
# and remove its containers, network, and data volumes.
down:
	docker compose down --volumes --remove-orphans

# Everything `down` removes, plus the images this project built.
clean:
	docker compose down --volumes --remove-orphans --rmi local

test:
	cargo test --manifest-path backend/Cargo.toml --locked
	cd frontend && { [ -d node_modules ] || npm ci; } && npm run build
	cd site && { [ -d node_modules ] || npm ci; } && npm run build
