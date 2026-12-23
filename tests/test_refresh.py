import json
import tempfile
import unittest
from datetime import datetime, timedelta, timezone
from pathlib import Path

from scripts.refresh import extract, normalize, save, validate


def fixture():
    variant = dict(effort='low', stated=True, code=dict(cost=.1, score=40, basis='measured'))
    model = dict(short='M', usd=[1, 2], variants=[variant, variant.copy()])
    plan = dict(name='Plan', slug='plan', price=10, evidence='published', models=[model])
    return dict(plans=[plan], meta=dict(plansChecked='2026-12-22'))


class RefreshTests(unittest.TestCase):
    def test_skip_only_discontinued_mistral_student_plan(self):
        catalog = fixture()
        plan = catalog['plans'][0]
        catalog['plans'] = [dict(plan, slug=slug) for slug in (
            'mistral-vibe-student', 'mistral-vibe-pro', 'other-student')]
        self.assertEqual([row['slug'] for row in normalize(catalog)['rows']],
                         ['mistral-vibe-pro', 'other-student'])

    def test_extract_and_deduplicate(self):
        catalog = fixture()
        catalog['plans'][0]['models'].append(dict(short='N', usd=[3, 4],
            variants='$0:props:catalog:plans:0:models:0:variants'))
        stream = json.dumps({'catalog': catalog}, separators=(',', ':'))
        html = ''.join(f'<script>self.__next_f.push({json.dumps([1, chunk])})</script>'
                       for chunk in [stream[:100], stream[100:]])
        self.assertEqual(len(normalize(extract(html))['rows']), 2)

    def test_basis_and_fallback(self):
        catalog = fixture()
        vs = catalog['plans'][0]['models'][0]['variants']
        vs.append(dict(effort='high', stated=True, code=dict(cost=2, score=45, basis='estimated')))
        self.assertEqual(normalize(catalog)['rows'][0]['effort'], 'low')
        vs[0]['code']['basis'] = 'estimated'
        self.assertEqual(normalize(catalog)['rows'][0]['effort'], 'high')

    def test_bad_values_and_conflicts(self):
        for cost in [-1, 0, float('nan'), .3]:
            catalog = fixture()
            catalog['plans'][0]['models'][0]['variants'][1]['code'] = dict(cost=cost, score=40, basis='measured')
            with self.assertRaises(ValueError):
                normalize(catalog)

    def test_guards_preserve_previous_snapshot(self):
        with tempfile.TemporaryDirectory() as temp:
            output = Path(temp)/'plans.json'
            today = datetime.now(timezone.utc).date()
            previous = {'asOf': today.isoformat(), 'rows': [{'slug': str(i)} for i in range(500)]}
            save(previous, output)
            with self.assertRaises(ValueError):
                save(normalize(fixture()), output)
            for days in [-8, 2]:
                with self.assertRaisesRegex(ValueError, 'Source date'):
                    validate(dict(previous, asOf=(today + timedelta(days=days)).isoformat()), None)
            with self.assertRaisesRegex(ValueError, 'older than'):
                validate(dict(previous, asOf=(today - timedelta(days=1)).isoformat()), previous)
            with self.assertRaises(ValueError):
                validate(dict(previous, rows=previous['rows'][:405]), previous)
            self.assertEqual(json.loads(output.read_text()), previous)
