#!/bin/sh
# docker-entrypoint: load docker secrets (if present) into env vars, then exec the CMD

# If secret files exist at /run/secrets/<name>, and the corresponding env var is not set,
# read the file and export it.

load_secret_if_missing() {
  env_name="$1"
  # check for uppercase and lowercase secret filenames
  file_upper="/run/secrets/${env_name}"
  file_lower="/run/secrets/$(echo ${env_name} | tr 'A-Z' 'a-z')"

  if [ -z "$(printenv "$env_name")" ]; then
    if [ -f "$file_upper" ]; then
      export "$env_name"="$(cat "$file_upper")"
    elif [ -f "$file_lower" ]; then
      export "$env_name"="$(cat "$file_lower")"
    fi
  fi
}

# load JWT secrets
load_secret_if_missing JWT_SECRET
load_secret_if_missing JWT_REFRESH_SECRET

# finally exec the provided command
exec "$@"
