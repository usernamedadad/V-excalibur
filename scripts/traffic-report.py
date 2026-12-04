#!/usr/bin/env python3
"""Read private Caddy JSON logs; report HTML loads, not authenticated people.

Runs with Python 3.6+ on the Docker host. Never changes logs or Redis counters.
"""
import argparse
import collections
import datetime
import gzip
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import urlsplit

BEIJING = datetime.timezone(datetime.timedelta(hours=8))
BOTS = re.compile(r'bot|spider|crawler|slurp|headless|facebookexternalhit|preview|curl/|python-|go-http-client', re.I)
OPS_AGENT = 'V-excalibur-ops-check/'


def url_part(value, field):
    try:
        return getattr(urlsplit(str(value)), field)
    except ValueError:
        return None


def log_directory(container):
    result = subprocess.check_output(['docker', 'inspect', container])
    mounts = json.loads(result)[0]['Mounts']
    for mount in mounts:
        if mount['Destination'] == '/data':
            return Path(mount['Source']) / 'access-logs'
    raise SystemExit('Caddy persistent /data mount not found')


def records(directory):
    for path in sorted(directory.glob('*.log*')):
        opener = gzip.open if path.suffix == '.gz' else open
        try:
            with opener(str(path), 'rt', encoding='utf-8', errors='replace') as stream:
                for line in stream:
                    try:
                        yield json.loads(line)
                    except ValueError:
                        continue  # An active file may end with a partially written line.
        except FileNotFoundError:
            continue  # Rotation may remove a file after the directory was listed.


def summarize(entries, date, hosts):
    counts = collections.Counter()
    pages, sources, errors, hourly = (collections.Counter() for _ in range(4))
    visitors, last_seen = set(), None
    for entry in entries:
        timestamp = entry.get('ts')
        if not isinstance(timestamp, (int, float)):
            continue
        at = datetime.datetime.fromtimestamp(timestamp, BEIJING)
        request = entry.get('request') or {}
        if at.date() != date or request.get('host', '').split(':')[0] not in hosts:
            continue
        last_seen = max(last_seen, at) if last_seen else at
        agent = str(entry.get('user_agent') or '')
        if agent.startswith(OPS_AGENT):
            counts['operator_checks_excluded'] += 1
            continue
        counts['requests'] += 1
        status = int(entry.get('status') or 0)
        path = url_part(request.get('uri') or '/', 'path') or '/'
        if status >= 400:
            counts['server_errors' if status >= 500 else 'client_errors'] += 1
            errors['{} {}'.format(status, path)] += 1
        if BOTS.search(agent):
            counts['known_bot_requests'] += 1
            continue
        content_type = str(entry.get('content_type') or '').lower()
        if request.get('method') != 'GET' or not 200 <= status < 300 or 'text/html' not in content_type:
            continue
        if entry.get('rsc') == '1' or (entry.get('fetch_dest') or '') not in ('document', ''):
            continue
        counts['html_page_views'] += 1
        pages[path] += 1
        hourly[at.strftime('%H:00')] += 1
        fingerprint = request.get('remote_ip') or request.get('client_ip')
        if fingerprint:
            visitors.add((fingerprint, agent))
        source = url_part(entry.get('referer') or '', 'hostname')
        sources[source if source and source not in hosts else 'direct_or_internal'] += 1
    return {
        'date_beijing': date.isoformat(), 'hosts': sorted(hosts),
        'counts': {key: counts[key] for key in ('requests', 'html_page_views', 'known_bot_requests',
                  'operator_checks_excluded', 'client_errors', 'server_errors')},
        'approximate_visitors_ip_ua': len(visitors), 'popular_pages': pages.most_common(10),
        'referrer_hosts': sources.most_common(10), 'page_views_by_hour': dict(sorted(hourly.items())),
        'error_paths': errors.most_common(10), 'latest_request_beijing': last_seen.isoformat() if last_seen else None,
        'limitations': 'HTML loads only; excludes known bots and operator checks. IP+UA is not a person. SPA navigation and unknown bots may be miscounted.',
    }


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--date', default=datetime.datetime.now(BEIJING).date().isoformat())
    parser.add_argument('--log-dir', type=Path)
    parser.add_argument('--container', default='v-excalibur-gateway-1')
    parser.add_argument('--host', action='append', help='Repeat to include additional hosts')
    args = parser.parse_args()
    try:
        date = datetime.datetime.strptime(args.date, '%Y-%m-%d').date()
    except ValueError:
        parser.error('--date must use YYYY-MM-DD')
    directory = args.log_dir or log_directory(args.container)
    if not directory.is_dir():
        raise SystemExit('Access log directory not found; enable access logging first')
    hosts = set(args.host or ['v-excalibur.top', 'www.v-excalibur.top'])
    print(json.dumps(summarize(records(directory), date, hosts), ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
