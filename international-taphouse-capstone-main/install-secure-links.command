#!/bin/bash
# Double-click once to install cloudflared, which start-website.command uses to
# make secure https:// links that work on every phone (including Safari with
# HTTPS-Only / Lockdown Mode). Uses Homebrew if it's installed; otherwise it
# downloads Cloudflare's official build into tools/ in this folder.
cd "$(dirname "$0")" || exit 1
done_msg() { printf '\n\033[1;32m%s\033[0m\nYou can close this window.\n' "$1"; }

if command -v cloudflared >/dev/null || [ -x tools/cloudflared ]; then
  done_msg "cloudflared is already installed."; exit 0
fi

if command -v brew >/dev/null; then
  echo "Installing cloudflared with Homebrew..."
  brew install cloudflared && { done_msg "Done: cloudflared installed."; exit 0; }
  echo "Homebrew couldn't install it; downloading Cloudflare's build instead."
fi

case "$(uname -m)" in
  arm64) FILE=cloudflared-darwin-arm64.tgz ;;
  *)     FILE=cloudflared-darwin-amd64.tgz ;;
esac
echo "Downloading $FILE from Cloudflare's official GitHub releases..."
mkdir -p tools
if curl -fL --progress-bar -o "tools/$FILE" "https://github.com/cloudflare/cloudflared/releases/latest/download/$FILE" \
   && tar -xzf "tools/$FILE" -C tools && chmod +x tools/cloudflared && rm -f "tools/$FILE" \
   && tools/cloudflared --version; then
  done_msg "Done: cloudflared is in tools/cloudflared."
else
  printf '\n\033[1;31mThe download failed. Check the internet connection and try again.\033[0m\n'
fi
