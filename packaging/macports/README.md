<!-- SPDX-License-Identifier: LicenseRef-PolyForm-Internal-Use-1.0.0 -->
<!-- Copyright (C) 2006-2026 DIY Accounting Limited -->
# MacPorts port for diya-gl

`devel/diya-gl/Portfile` installs the `@diy-accounting-uk/diya-gl` npm package with MacPorts. It uses the MacPorts `npm` port group with `nodejs24` and `npm11`. The group runs `npm install --global` on the registry tarball, which links the nine commands into `${prefix}/bin`. A `post-destroot` step points each command's shebang at `${prefix}/bin/node`.

## Check the port without sudo

1. Run `cd packaging/macports/devel/diya-gl`.
2. Run `port lint --nitpick`. It must print `0 errors and 0 warnings found.`
3. Run `cd ../.. && portindex`. It must print `Ports failed: 0`.

## Install the port from this tree

Steps 1, 3 and 5 need sudo. The install runs `npm install`, so it needs network access.

1. Add `file://<absolute path to packaging/macports>` on a line above the rsync line in `/opt/local/etc/macports/sources.conf`.
2. Run `cd packaging/macports && portindex`.
3. Run `sudo port install diya-gl`.
4. Run `diya-gl --version`. It prints the version in the Portfile.
5. Run `sudo port uninstall diya-gl`.
6. Remove the `file://` line from `sources.conf`.

## Update the checksums for a new version

1. Set `version` in the Portfile and set `revision` to 0.
2. Download the tarball from `https://registry.npmjs.org/@diy-accounting-uk/diya-gl/-/diya-gl-<version>.tgz`.
3. Run `openssl dgst -rmd160`, `shasum -a 256` and `stat -f %z` on it.
4. Put the three values in `checksums`.
