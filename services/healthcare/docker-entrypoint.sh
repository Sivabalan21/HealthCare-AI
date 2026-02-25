#!/bin/sh
# docker-entrypoint: load docker secrets for healthcare service

load_secret_if_missing() {
  env_name="$1"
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

load_secret_if_missing JWT_SECRET
load_secret_if_missing JWT_REFRESH_SECRET
load_secret_if_missing PHI_ENCRYPTION_KEY

exec "$@"
