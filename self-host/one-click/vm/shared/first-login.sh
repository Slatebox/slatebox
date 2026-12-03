#!/bin/bash
# Slatebox's first-login prompt on a server made by a 1-Click image or a server script
# (self-host/one-click/vm). Runs at each interactive login until Slatebox is installed, then never
# again. It only hands over to the installer (`slatebox install`), which asks where your team opens
# Slatebox, shows a plan, and installs:
#   - a free team address, https://<name>.slatebox.team: no DNS, no open ports, no certificates.
#     You approve one code in a browser (a QR code is shown for your phone).
#   - your own domain: point its DNS at this server first; Slatebox gets its own certificate.
# Set SLATEBOX_SKIP_FIRST_LOGIN=1 to log in without the prompt.
DONE=/var/lib/slatebox-host/installed

[ -e "$DONE" ] && exit 0
[ -t 0 ] && [ -t 1 ] || exit 0
[ -n "${SLATEBOX_SKIP_FIRST_LOGIN:-}" ] && exit 0

if [ "$(id -u)" = 0 ]; then as_root() { "$@"; }; quiet_root() { "$@"; }
else as_root() { sudo -H "$@"; }; quiet_root() { sudo -n -H "$@"; }; fi

# Installed by hand already (`slatebox install` run directly): remember, and stay quiet. Never asks
# for a sudo password just to check.
if [ "$(quiet_root docker inspect -f '{{.State.Running}}' slatebox 2>/dev/null)" = true ]; then
  quiet_root touch "$DONE" 2>/dev/null
  exit 0
fi

cat <<'EOF'

  Welcome. This server is ready to run Slatebox, the open-source whiteboard for your team
  and agents. Setting it up takes about two minutes:

    1. Pick where your team opens it: a free address like https://your-team.slatebox.team
       (nothing else to set up), or your own domain.
    2. For a team address, approve one code in your browser.
    3. Open the one-time setup link it prints to create the first admin account.

  The installer shows its plan and asks before it changes anything.

EOF
read -r -p "  Set up Slatebox now? [Y/n] " answer
case "$answer" in
  n*|N*)
    echo "  Fine. Run 'sudo slatebox install' when you're ready; this asks again at your next login."
    exit 0 ;;
esac

if as_root slatebox install; then
  as_root touch "$DONE"
  echo
  echo "  Done. 'sudo slatebox status' shows the address; 'sudo slatebox setup-link' prints a new setup link."
else
  echo
  echo "  Slatebox isn't installed yet. Run 'sudo slatebox install' to try again; this asks again at your next login."
fi
