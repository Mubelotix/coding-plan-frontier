"""Import the public Subvalue catalog without running page JavaScript."""

import json
import math
import re
from datetime import date, datetime, timezone
from pathlib import Path
from urllib.request import Request, urlopen

URL = 'https://subvalue.app/'
OUTPUT = Path(__file__).resolve().parents[1] / 'site' / 'plans.json'
EFFORTS = ['none', 'low', 'medium', 'high', 'xhigh', 'max']


def extract(html):
    chunks = re.findall(r'self\.__next_f\.push\((\[[^<]+?\])\)</script>', html)
    stream = ''.join(c[1] for c in map(json.loads, chunks) if c[0] == 1)
    start = stream.index('{"catalog":{"plans"')
    catalog = json.JSONDecoder().raw_decode(stream[start:])[0]['catalog']

    # Next.js reuses model arrays and dollar ranges by reference. Only follow
    # references rooted in this catalog; all other strings are plain data.
    def resolve(value):
        if isinstance(value, str) and value.startswith('$') and ':catalog:' in value:
            target = catalog
            for key in value.split(':catalog:', 1)[1].split(':'):
                target = target[int(key)] if isinstance(target, list) else target[key]
            return resolve(target)
        if isinstance(value, list):
            return [resolve(item) for item in value]
        if isinstance(value, dict):
            return {k: resolve(v) for k, v in value.items()}
        return value

    return resolve(catalog)


def number(x, *, score=False):
    if type(x) not in (int, float) or not math.isfinite(x):
        raise ValueError(f'Invalid number: {x!r}')
    if (score and not 0 <= x <= 100) or (not score and x <= 0):
        raise ValueError(f'Out of range: {x}')
    return x


def text(value):
    if not isinstance(value, str) or not value.strip() or len(value) > 120 or value.startswith('$'):
        raise ValueError(f'Invalid label: {value!r}')
    return value


def eligible(variants):
    # Match the Coding Plan Index's eligibility rule, before quality weighting.
    coded = [v for v in variants if v.get('code')]
    measured = [v for v in coded if v['code']['basis'] == 'measured']
    if measured or not coded:
        return measured

    def distance(v):
        rank = EFFORTS.index(v['effort'])
        return abs(rank - EFFORTS.index('high')), -rank

    return [min(coded, key=distance)]


def normalize(catalog):
    rows = {}
    for plan in catalog['plans']:
        slug = plan['slug']
        # Subvalue still lists this discontinued tier.
        if slug == 'mistral-vibe-student':
            continue
        # Always model the student discount on the current regular Pro tier.
        if slug == 'google-ai-pro-student':
            continue
        if not re.fullmatch('[a-z0-9-]+', slug):
            raise ValueError('Unexpected plan slug')
        for model in plan['models']:
            if not model.get('usd'):
                continue
            low, high = map(number, model['usd'])
            if high < low:
                raise ValueError(f'Inverted allowance: {slug}')
            quota = 'assumed' if model.get('assumed') else text(plan['evidence'])
            if quota not in ('published', 'measured', 'assumed', 'anecdotal', 'derived', 'estimated'):
                raise ValueError(f'Unknown allowance basis: {quota}')
            for v in eligible(model['variants']):
                code = v['code']
                if code['basis'] not in ('moved', 'estimated', 'measured'):
                    raise ValueError('Unknown benchmark basis')
                row = dict(slug=slug, plan=text(plan['name']), fee=number(plan['price']),
                           special=bool(plan.get('special')), model=text(model['short']),
                           effort=text(v['effort']) if v['stated'] else 'default',
                           score=number(code['score'], score=True), apiCost=number(code['cost']),
                           usd=[low, high], quota=quota, benchmark=code['basis'])
                key = (slug, row['model'], row['effort'])
                if rows.setdefault(key, row) != row:
                    raise ValueError(f'Conflicting rows for {key}')

    # Prefer a native yearly plan if Subvalue starts publishing one. Round the
    # discounted annual bill to cents before computing its monthly equivalent.
    # https://help.mistral.ai/en/articles/455205-how-can-i-upgrade-or-cancel-my-subscription
    # https://one.google.com/intl/en_us/about/google-ai-plans/
    yearly = {
        'mistral-vibe-pro': lambda fee: round(fee * 12 * .8, 2),
        'google-ai-pro': lambda fee: 199.99,
    }
    supplied = {key[0] for key in rows}
    # Keep Pro's quota basis so all prices use identical monthly task counts.
    # https://one.google.com/intl/en_us/about/articles/google-ai-for-students
    for (slug, model, effort), row in list(rows.items()):
        annual = slug + '-yearly'
        if slug in yearly and annual not in supplied:
            rows[annual, model, effort] = dict(row, slug=annual,
                plan=row['plan'] + ' yearly', fee=yearly[slug](row['fee']) / 12, special=True)
        if slug == 'google-ai-pro':
            student = dict(row, slug='google-ai-pro-student',
                           plan='Google AI Pro Student', fee=4.99, special=True)
            rows[student['slug'], model, effort] = student

    checked = date.fromisoformat(catalog['meta']['plansChecked'])
    return {'asOf': checked.isoformat(), 'rows': [rows[k] for k in sorted(rows)]}


def validate(snapshot, previous):
    age = (datetime.now(timezone.utc).date() - date.fromisoformat(snapshot['asOf'])).days
    if not -1 <= age <= 7:
        raise ValueError('Source date is over a week old or more than one day ahead of UTC')
    rows = snapshot['rows']
    slugs = {r['slug'] for r in rows}
    if len(rows) < 300 or len(slugs) < 25:
        raise ValueError('Unexpectedly small catalog')
    if previous:
        if snapshot['asOf'] < previous['asOf']:
            raise ValueError('Source is older than the committed snapshot')
        before = previous['rows']
        old_slugs = {r['slug'] for r in before}
        if len(rows) < .9 * len(before) or len(slugs) < .9 * len(old_slugs):
            raise ValueError('Coverage dropped by more than 10%; inspect the source')
        for slug in ('claude-pro', 'chatgpt-plus', 'google-ai-pro', 'opencode-go', 'mistral-vibe-pro'):
            if slug in old_slugs and slug not in slugs:
                raise ValueError(f'Missing default plan: {slug}')


def save(snapshot, output=OUTPUT):
    previous = json.loads(output.read_text()) if output.exists() else None
    validate(snapshot, previous)
    # One row per line for useful Git diffs. No local timestamps.
    lines = ',\n'.join('    ' + json.dumps(row, ensure_ascii=False, allow_nan=False)
                      for row in snapshot['rows'])
    contents = '{\n  "asOf": "' + snapshot['asOf'] + '",\n  "rows": [\n' + lines + '\n  ]\n}\n'
    tmp = output.with_suffix('.tmp')
    tmp.write_text(contents, encoding='utf-8')
    tmp.replace(output)


if __name__ == '__main__':
    request = Request(URL, headers={'User-Agent': 'subscription-pareto/1.0 (six-hour catalog refresh)'})
    with urlopen(request, timeout=30) as response:
        html = response.read(4_000_000).decode()
    data = normalize(extract(html))
    save(data)
    print(f"{data['asOf']}: {len(data['rows'])} configurations")
