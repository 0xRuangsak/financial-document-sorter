#!/usr/bin/env bash
# Build and start Clerkbox, print where to open it, and clean everything up on
# Ctrl+C: containers, the network, and the database and upload volumes. The
# next `make up` starts from the seeded demo again. Built images are kept so
# the next start is quick; `make clean` removes those too.
set -euo pipefail
cd "$(dirname "$0")/.."

PORT="${CLERKBOX_PORT:-8080}"
export CLERKBOX_PORT="$PORT"
BASE="http://localhost:${PORT}"

if [ -t 1 ]; then
  BOLD=$'\033[1m' DIM=$'\033[2m' BLUE=$'\033[34m' RESET=$'\033[0m'
else
  BOLD='' DIM='' BLUE='' RESET=''
fi

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is not installed. Install Docker Desktop, then run make up again." >&2
  exit 1
fi
if ! docker info >/dev/null 2>&1; then
  echo "Docker is not running. Start Docker Desktop, then run make up again." >&2
  exit 1
fi
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env from .env.example. Put a Jev key in it to turn on AI sorting."
fi
# An .env from before sign-in existed: add the demo sign-in so the app opens.
if ! grep -q '^CLERKBOX_ADMIN_EMAIL=' .env; then
  printf '\n# The firm sign-in (demo values; change before exposing this server).\nCLERKBOX_ADMIN_EMAIL=dana@fernhill-tax.example\nCLERKBOX_ADMIN_PASSWORD=clerkbox-demo\n' >> .env
  echo "Added the demo sign-in to .env."
fi
ADMIN_EMAIL=$(grep '^CLERKBOX_ADMIN_EMAIL=' .env | tail -1 | cut -d= -f2-)
ADMIN_PASSWORD=$(grep '^CLERKBOX_ADMIN_PASSWORD=' .env | tail -1 | cut -d= -f2-)

# compose.yaml names the project, so its containers, volumes, and network all
# carry this label.
PROJECT_LABEL="label=com.docker.compose.project=clerkbox"

leftovers() {
  {
    docker ps --all --quiet --filter "$PROJECT_LABEL"
    docker volume ls --quiet --filter "$PROJECT_LABEL"
    docker network ls --quiet --filter "$PROJECT_LABEL"
  } 2>/dev/null | grep -c . || true
}

started=0
cleaned=0
cleanup() {
  status=$?
  if [ "$cleaned" = 1 ] || [ "$started" = 0 ]; then
    exit "$status"
  fi
  cleaned=1
  # Keep this shell alive through more Ctrl+C presses. Docker Compose still
  # hears them, so the teardown is checked and repeated until nothing is left.
  trap '' INT TERM
  echo
  echo "${BOLD}Stopping Clerkbox.${RESET} Removing its containers, network, and data volumes..."
  left=1
  for _ in 1 2 3 4 5; do
    docker compose down --volumes --remove-orphans --timeout 5 || true
    left=$(leftovers)
    [ "$left" = 0 ] && break
    echo "${DIM}${left} left to remove, trying again...${RESET}"
    sleep 1
  done
  if [ "$left" = 0 ]; then
    echo "${BOLD}Clean.${RESET} Nothing from this run is left. Run ${BOLD}make up${RESET} to start fresh."
    # Ctrl+C is how you stop Clerkbox, so it counts as success. A failure keeps its code.
    if [ "$status" = 130 ]; then status=0; fi
    exit "$status"
  fi
  echo "Some of Clerkbox is still there (${left} containers, volumes, or networks). Run ${BOLD}make down${RESET} to finish." >&2
  exit 1
}
trap cleanup EXIT
trap 'exit 130' INT TERM

echo "${BOLD}Building Clerkbox.${RESET} ${DIM}The first build compiles the Rust API and takes a few minutes.${RESET}"
docker compose build
started=1
if ! docker compose up --detach --remove-orphans; then
  echo "Clerkbox did not start. If port ${PORT} is in use, pick another: CLERKBOX_PORT=8090 make up" >&2
  exit 1
fi

printf 'Waiting for Clerkbox to answer on %s ' "$BASE"
ready=0
for _ in $(seq 1 180); do
  if curl -fsS "${BASE}/api/health" >/dev/null 2>&1; then
    ready=1
    break
  fi
  if docker compose ps --status exited --quiet api 2>/dev/null | grep -q .; then
    break
  fi
  printf '.'
  sleep 1
done
echo

if [ "$ready" != 1 ]; then
  echo "Clerkbox did not come up. The last API log lines:" >&2
  docker compose logs --tail 40 api >&2 || true
  exit 1
fi

if curl -fsS "${BASE}/api/health" 2>/dev/null | grep -q '"jevConfigured":true'; then
  ai="on (Jev key found in .env)"
else
  ai="off, so rules and keywords sort (add JEV_API_KEY to .env to turn it on)"
fi

cat <<EOF

  ${BOLD}Clerkbox is running.${RESET}

  Sign in         ${BOLD}${ADMIN_EMAIL}${RESET} / ${BOLD}${ADMIN_PASSWORD}${RESET}   ${DIM}from .env; change it before anyone else can reach this${RESET}
  App             ${BLUE}${BASE}/${RESET}
  Demo pile       ${BLUE}${BASE}/#/ortiz/inbox${RESET}   ${DIM}Ortiz Design Studio's 13 unsorted files (US)${RESET}
  To check        ${BLUE}${BASE}/#/ortiz/review${RESET}   ${DIM}the review queue, after a sort${RESET}
  Checklist       ${BLUE}${BASE}/#/ortiz/checklist${RESET}   ${DIM}what Ortiz still owes you; Share with client is top right${RESET}
  Rules           ${BLUE}${BASE}/#/rules${RESET}   ${DIM}write a rule and see what it would match before saving${RESET}
  Pitch deck      ${BLUE}${BASE}/pitch/${RESET}   ${DIM}arrow keys move, N shows speaker notes${RESET}
  Landing page    ${BLUE}${BASE}/landing/${RESET}   ${DIM}early-access sign-up; emails go to the signups table${RESET}
  API health      ${BLUE}${BASE}/api/health${RESET}

  AI sorting      ${ai}

  ${BOLD}Press Ctrl+C to stop.${RESET} Stopping removes the containers and the database,
  so the next ${BOLD}make up${RESET} starts with the pile unsorted again.

  ${DIM}API log follows.${RESET}
EOF

docker compose logs --follow --tail 0 --no-log-prefix api || true
# The log stream ends on Ctrl+C or when the API stops by itself. Compose
# handles Ctrl+C itself, so this shell may never see the signal; whether the
# API is still running tells the two apart.
if docker compose ps --status running --quiet api 2>/dev/null | grep -q .; then
  exit 130
fi
echo "The API stopped on its own. Its last log lines are above." >&2
exit 1
