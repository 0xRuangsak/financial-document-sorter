FROM rust:1.100-bookworm AS build
WORKDIR /src
COPY backend/Cargo.toml backend/Cargo.lock ./
COPY backend/src ./src
COPY backend/migrations ./migrations
RUN cargo build --release --locked

FROM debian:bookworm-slim
RUN apt-get update \
  && apt-get install -y --no-install-recommends ca-certificates \
  && rm -rf /var/lib/apt/lists/*
COPY --from=build /src/target/release/clerkbox-api /usr/local/bin/clerkbox-api
COPY samples /samples
ENV SAMPLES_DIR=/samples \
    DATA_DIR=/data \
    RUST_LOG=clerkbox_api=info
WORKDIR /app
EXPOSE 3000
CMD ["clerkbox-api"]
