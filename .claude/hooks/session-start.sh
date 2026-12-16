#!/bin/bash
set -euo pipefail

# Hanya untuk sesi cloud
if [ "${CLAUDE_CODE_REMOTE:-}" != "true" ]; then
  exit 0
fi

# Container cloud mengaktifkan penandatanganan commit dengan kunci yang tidak
# terdaftar di akun GitHub, sehingga commit tampil "Unverified". Matikan.
git config --global commit.gpgsign false
