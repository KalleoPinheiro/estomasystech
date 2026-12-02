#!/bin/sh
NODE_BIN=""

if [ -x /usr/local/lib/nodejs/bin/node ]; then
  NODE_BIN="/usr/local/lib/nodejs/bin/node"
elif command -v node >/dev/null 2>&1; then
  NODE_BIN="$(command -v node)"
elif [ -d "$HOME/.nvm/versions/node" ]; then
  for candidate in $(ls -1d "$HOME/.nvm/versions/node"/v24*/bin/node 2>/dev/null | sort -V -r); do
    if [ -x "$candidate" ]; then NODE_BIN="$candidate"; break; fi
  done
  if [ -z "$NODE_BIN" ]; then
    for candidate in $(ls -1d "$HOME/.nvm/versions/node"/v*/bin/node 2>/dev/null | sort -V -r); do
      if [ -x "$candidate" ]; then NODE_BIN="$candidate"; break; fi
    done
  fi
fi

if [ -z "$NODE_BIN" ] && [ -x "$HOME/.fnm/current/bin/node" ]; then
  NODE_BIN="$HOME/.fnm/current/bin/node"
elif [ -z "$NODE_BIN" ] && [ -x "$HOME/.volta/bin/node" ]; then
  NODE_BIN="$HOME/.volta/bin/node"
fi

if [ -z "$NODE_BIN" ]; then
  printf '{"decision":"deny","reason":"BLOCKED: binário node não encontrado no PATH, /usr/local/lib/nodejs/bin ou ~/.nvm."}\n'
  exit 0
fi

export PATH="$(dirname "$NODE_BIN"):$PATH"
exec "$NODE_BIN" "$@"
