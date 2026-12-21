# The Slatebox 1-Click Droplet image for the DigitalOcean Marketplace, after
# https://github.com/digitalocean/marketplace-partners (its cleanup and image check run last, from
# a pinned commit, checked by SHA-256).
#
#   export DIGITALOCEAN_TOKEN=...      # a token of the account that holds the vendor listing
#   packer init slatebox.pkr.hcl
#   packer build slatebox.pkr.hcl
#
# The build makes a snapshot in that account; submit it in the Vendor Portal
# (https://cloud.digitalocean.com/vendorportal). See README.md beside this file.

packer {
  required_plugins {
    digitalocean = {
      version = ">= 1.4.0"
      source  = "github.com/digitalocean/digitalocean"
    }
  }
}

variable "do_token" {
  type      = string
  default   = env("DIGITALOCEAN_TOKEN")
  sensitive = true
}

# The slatebox installer this image carries; it pins the Slatebox image by digest.
variable "cli_version" {
  type    = string
  default = "0.8.12"
}

variable "region" {
  type    = string
  default = "nyc3"
}

# digitalocean/marketplace-partners at a reviewed commit, and the SHA-256 of the two scripts used
# from it. Bump all three together after reading the diff.
variable "partners_commit" {
  type    = string
  default = "fb9f872e7ade13b530da5ef2b7a3e7938c0f3774"
}
variable "cleanup_sha256" {
  type    = string
  default = "5e2fe7ce30892a26ed2731238d9f26c40ae8b1084b070ce095f3b99ab1a2cc81"
}
variable "img_check_sha256" {
  type    = string
  default = "91ff2b1880439c97ccdc49554c5ed8901b89ef250c8ac5fffe52811c68abac49"
}

locals {
  snapshot_name = "slatebox-${var.cli_version}-ubuntu-24-04-${formatdate("YYYYMMDDhhmm", timestamp())}"
  partners_raw  = "https://raw.githubusercontent.com/digitalocean/marketplace-partners/${var.partners_commit}/scripts"
}

source "digitalocean" "slatebox" {
  api_token = var.do_token
  image     = "ubuntu-24-04-x64"
  region    = var.region
  # The smallest disk, so the image fits every Droplet size (DigitalOcean's guidance).
  size          = "s-1vcpu-1gb"
  ssh_username  = "root"
  snapshot_name = local.snapshot_name
  tags          = ["slatebox-image-build"]
}

build {
  sources = ["source.digitalocean.slatebox"]

  provisioner "shell" {
    inline = ["cloud-init status --wait", "install -d -m 0755 /opt/slatebox-host"]
  }

  provisioner "file" {
    source      = "${path.root}/../shared/first-login.sh"
    destination = "/opt/slatebox-host/first-login.sh"
  }
  provisioner "file" {
    source      = "${path.root}/../shared/motd.sh"
    destination = "/opt/slatebox-host/motd.sh"
  }
  provisioner "file" {
    source      = "${path.root}/../shared/install-host.sh"
    destination = "/opt/slatebox-host/install-host.sh"
  }

  # All updates first: the image check refuses pending security updates.
  provisioner "shell" {
    environment_vars = ["DEBIAN_FRONTEND=noninteractive", "LC_ALL=C"]
    inline = [
      "apt-get -qq update",
      "apt-get -qqy -o Dpkg::Options::=--force-confdef -o Dpkg::Options::=--force-confold full-upgrade",
      "apt-get -qqy autoremove",
    ]
  }

  provisioner "shell" {
    environment_vars = ["SLATEBOX_CLI_VERSION=${var.cli_version}", "DEBIAN_FRONTEND=noninteractive", "LC_ALL=C"]
    inline           = ["bash /opt/slatebox-host/install-host.sh"]
  }

  # DigitalOcean's cleanup, then its image check, which fails the build on anything the Marketplace
  # review would refuse.
  provisioner "shell" {
    inline = [
      "set -e",
      # Not /tmp: the cleanup empties it before the check runs.
      "install -d -m 0700 /var/cache/slatebox-build",
      "cd /var/cache/slatebox-build",
      "curl -fsSL -o 90-cleanup.sh ${local.partners_raw}/90-cleanup.sh",
      "curl -fsSL -o 99-img-check.sh ${local.partners_raw}/99-img-check.sh",
      "echo '${var.cleanup_sha256}  90-cleanup.sh' | sha256sum -c -",
      "echo '${var.img_check_sha256}  99-img-check.sh' | sha256sum -c -",
      "bash 90-cleanup.sh",
      "bash 99-img-check.sh",
      "cd / && rm -rf /var/cache/slatebox-build",
    ]
  }
}
