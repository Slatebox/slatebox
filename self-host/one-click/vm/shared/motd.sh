#!/bin/sh
# Slatebox's login message (/etc/update-motd.d/99-slatebox), on a server made by a 1-Click image
# or a server script (self-host/one-click/vm).
if [ -e /var/lib/slatebox-host/installed ]; then
  cat <<'EOF'

Slatebox runs on this server.
  sudo slatebox status       its address, health and last backup
  sudo slatebox setup-link   a new one-time link to create the first admin
  sudo slatebox upgrade      the newest release
Guide: https://docs.slatebox.com/installation/self-hosting/

EOF
else
  cat <<'EOF'

Slatebox is ready to set up on this server: run 'sudo slatebox install'.
It gives your team a free address like https://your-team.slatebox.team, or uses your own domain.
Guide: https://docs.slatebox.com/installation/self-hosting/

EOF
fi
