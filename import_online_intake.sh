#!/bin/bash
set -e
shopt -s nullglob

exec &> >(gawk '{ print strftime("[%Y-%m-%d %H:%M:%S]"), $0; fflush(); }')

SCRIPT_DIR=$(cd "$(dirname "$0")" && pwd)

set -a
source "$SCRIPT_DIR/.env"
source "$SCRIPT_DIR/.env.import"
set +a

LOCAL_DIR=$SCRIPT_DIR/arrestee_intake
IMPORT_DIR="${LOCAL_DIR}/import"
IMPORTED_DIR="${LOCAL_DIR}/imported"
ERROR_DIR="${LOCAL_DIR}/error"

run_intake() {
  docker compose --progress quiet --project-directory "$SCRIPT_DIR" run --rm -T \
    -v "${IMPORT_DIR}:/import:ro" \
    -e IMPORT_USERNAME -e IMPORT_PASSWORD -e PRIVATE_KEY \
    --entrypoint node_modules/.bin/cedar \
    console exec --prisma=false -s process_intake "/import/$1"
}

if [ -z "$REMOTE_HOST" ]; then
  echo "REMOTE_HOST is not set"
  exit 1
fi

echo "### Starting intake process ###"
for d in $LOCAL_DIR $IMPORT_DIR $IMPORTED_DIR $ERROR_DIR; do
  mkdir -p "$d"
done

echo "Syncing files to ${IMPORT_DIR}"
if ssh -qT "$REMOTE_USER@$REMOTE_HOST" "find '${REMOTE_DIR}' -mindepth 1 -print -quit | grep -q ."; then
  scp -Cpr "$REMOTE_USER@$REMOTE_HOST:$REMOTE_DIR/*" "$IMPORT_DIR/"
else
  echo "No files to transfer."
fi

# Check for .lock files in the local directory and delete them along with the corresponding files
find "$IMPORT_DIR" -type f -name '*.lock' -print0 | while IFS= read -r -d $'\0' lockfile; do
  echo "Found lock file: $lockfile"

  # Determine the base file name by stripping '.lock'
  basefile="${lockfile%.lock}"

  # Check if the corresponding file exists
  if [ -f "$basefile" ]; then
    echo "Deleting file: $basefile"
    rm -f "$basefile"
  fi

  # Delete the lock file
  echo "Deleting lock file: $lockfile"
  rm -f "$lockfile"
done

for path in "$IMPORT_DIR"/*.json; do
  echo "Processing file: $path"
  file=$(basename "$path")
  echo "Shredding remote file ${file}"
  ssh -qT "$REMOTE_USER@$REMOTE_HOST" "if [ -f ${REMOTE_DIR}/${file} ]; then shred -u ${REMOTE_DIR}/${file}; fi"
done

for path in "$IMPORT_DIR"/*.json; do
  file=$(basename "$path")
  echo "importing ${file}"
  if run_intake "${file}"; then
    mv "${IMPORT_DIR}/${file}" "${IMPORTED_DIR}/${file}"
  else
    echo "import failed - moving file to ${ERROR_DIR}"
    mv "${IMPORT_DIR}/${file}" "${ERROR_DIR}/${file}"
  fi
done

echo "### Intake process complete ###"
