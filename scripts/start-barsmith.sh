#!/usr/bin/env bash
# Barsmith one-click launcher for macOS and Linux. When barsmith-proxy.cjs is already next to this file and Node 20+
# runs it, it is started at once. Otherwise it finds Node 20+, installs a private copy in ./node-runtime when missing
# (no sudo), downloads barsmith-proxy.cjs from the site, then runs it.
cd "$(dirname "$0")" || exit 1

have_node() {
  command -v node >/dev/null 2>&1 && node -e 'process.exit(+process.versions.node.split(".")[0]>=20?0:1)'
}
fail() {
  echo "$1"
  read -r -p 'Press Enter to close...' _
  exit 1
}
run_proxy() {
  # the proxy opens the browser itself (port 24730, or 24731 when taken)
  # the device sync hub is a second file next to the proxy; without it the proxy still runs, only sync is off
  [ -f sync-hub.cjs ] || node -e "fetch(process.env.BARSMITH_SITE+'sync-hub.cjs').then(r=>r.ok?r.text():Promise.reject()).then(t=>{if(t.trimStart().startsWith('<'))throw 0;require('fs').writeFileSync('sync-hub.cjs',t)}).catch(()=>{})"
  node barsmith-proxy.cjs "$@"
  echo
  read -r -p 'The proxy stopped. Press Enter to close...' _
  exit 0
}

PATH="$PWD/node-runtime/bin:$PATH"
export BARSMITH_SITE='__SITE__'
# Termux (Android): Node comes from pkg, the private glibc build cannot run there
if [ -n "$PREFIX" ] && [ -x "$PREFIX/bin/pkg" ]; then
  have_node || { echo 'Installing Node.js with pkg...'; pkg install -y nodejs || fail 'pkg install nodejs failed. Run: pkg update, then try again.'; }
  # Android has no xdg-open: open the browser from here once the proxy is up
  (sleep 4; termux-open-url http://localhost:24730 >/dev/null 2>&1) &
fi
# a leftover file that is not the proxy script (such as an HTML page) is removed and downloaded again
if [ -f barsmith-proxy.cjs ] && ! grep -q 'Barsmith offline server' barsmith-proxy.cjs; then
  rm -f barsmith-proxy.cjs
fi
# proxy present: run it right away when a usable Node is on the PATH
if [ -f barsmith-proxy.cjs ] && have_node; then
  run_proxy "$@"
fi

if ! have_node; then
  echo 'Node.js 20 or newer was not found. Downloading a private copy (no sudo needed)...'
  case "$(uname -s)" in
    Darwin) os=darwin ;;
    Linux) os=linux ;;
    *) fail 'Unsupported system. Install Node 20+ from https://nodejs.org and run this file again.' ;;
  esac
  case "$(uname -m)" in
    x86_64 | amd64) arch=x64 ;;
    arm64 | aarch64) arch=arm64 ;;
    *) fail 'Unsupported CPU. Install Node 20+ from https://nodejs.org and run this file again.' ;;
  esac
  command -v curl >/dev/null 2>&1 || fail 'curl is required to download Node.js.'
  base=https://nodejs.org/dist/latest-v22.x
  file=$(curl -fsSL "$base/SHASUMS256.txt" | grep -o "node-v[0-9.]*-$os-$arch\.tar\.gz" | head -1)
  [ -n "$file" ] || fail 'Could not find a Node.js download. Check your internet connection.'
  tmp=$(mktemp -d)
  rm -rf node-runtime
  mkdir -p node-runtime
  if curl -fSL "$base/$file" -o "$tmp/node.tgz" && tar -xzf "$tmp/node.tgz" -C node-runtime --strip-components=1; then
    rm -rf "$tmp"
  else
    rm -rf "$tmp" node-runtime
    fail 'Node.js download failed.'
  fi
fi
have_node || fail 'Node.js could not be started. Install Node 20+ from https://nodejs.org and run this file again.'
if [ ! -f barsmith-proxy.cjs ]; then
  echo "Downloading the proxy from $BARSMITH_SITE ..."
  node -e "fetch(process.env.BARSMITH_SITE+'barsmith-proxy.cjs').then(r=>{if(!r.ok)throw new Error('HTTP '+r.status);return r.text()}).then(t=>{if(t.trimStart().startsWith('<')||!t.includes('Barsmith offline server'))throw new Error('the site did not serve the proxy file');require('fs').writeFileSync('barsmith-proxy.cjs',t)}).catch(e=>{console.error(e.message);process.exit(1)})" || fail 'Could not download barsmith-proxy.cjs. Check your internet connection and run this file again.'
fi
run_proxy "$@"
