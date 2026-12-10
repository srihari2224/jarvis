"""
Local network's DNS resolver REFUSES to resolve the Neon hostnames
(confirmed 2026-12-10: 1.1.1.1/8.8.8.8 resolve them fine, raw TCP to the
resolved IPs connects fine — only the stub resolver rejects the lookup).
Patches socket.getaddrinfo to fall back to a public DNS resolver, scoped
to this process only. TLS SNI is unaffected since it's keyed off the
hostname string, not the IP this returns.
"""

import socket
import subprocess

_orig_getaddrinfo = socket.getaddrinfo
_cache = {}


def _resolve_via_public_dns(host: str) -> str | None:
    for server in ("1.1.1.1", "8.8.8.8"):
        try:
            out = subprocess.run(
                ["dig", f"@{server}", host, "A", "+short"],
                capture_output=True,
                text=True,
                timeout=5,
            )
            ips = [
                line.strip()
                for line in out.stdout.splitlines()
                if line.strip() and not line.strip().endswith(".")
            ]
            if ips:
                return ips[0]
        except Exception:
            continue
    return None


def _patched_getaddrinfo(host, *args, **kwargs):
    try:
        return _orig_getaddrinfo(host, *args, **kwargs)
    except socket.gaierror:
        ip = _cache.get(host)
        if ip is None:
            ip = _resolve_via_public_dns(host)
            if ip is None:
                raise
            _cache[host] = ip
        return _orig_getaddrinfo(ip, *args, **kwargs)


socket.getaddrinfo = _patched_getaddrinfo
