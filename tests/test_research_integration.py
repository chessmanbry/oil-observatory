"""Offline regressions for PR #1 and research-to-public integration.

Every record/answer/review here is a disposable fixture, never production research.
"""
import csv
import contextlib
import io
import json
import shutil
import tempfile
import threading
import unittest
import urllib.error
import urllib.parse
import urllib.request
from http.server import ThreadingHTTPServer
from pathlib import Path
from unittest.mock import patch
import yaml
import research

from serve import make_handler
from src import annotation, cofacts, drafts, research_report, youtube_discovery
from src.public_content import catalogue, content_hash
from src.research_common import load_settings, write_json

ROOT = Path(__file__).resolve().parents[1]


class IntegrationTests(unittest.TestCase):
    def setUp(self):
        self.tmp = tempfile.TemporaryDirectory()
        self.root = Path(self.tmp.name)
        for folder in ('config', 'data/editorial', 'web'):
            shutil.copytree(ROOT / folder, self.root / folder)
        self.settings = load_settings(self.root)
        self.sheet = self.root / 'sheet.csv'

    def tearDown(self):
        self.tmp.cleanup()

    def seed(self, records=None):
        records = records or [dict(record_id='cofacts:one', source_id='one', channel='Cofacts',
                                   day='2025-05-01', text='橄欖油可以煎炒嗎', keywords=['橄欖油'])]
        write_json(self.settings['out'] / 'processed/cofacts_candidates.json', {'manifest': {}, 'records': records})
        return records

    def sheet_rows(self, rows):
        with self.sheet.open('w', encoding='utf-8-sig', newline='') as handle:
            writer = csv.DictWriter(handle, fieldnames=annotation.SHEET_FIELDS)
            writer.writeheader()
            writer.writerows(rows)

    def final_row(self, **changes):
        row = dict(record_id='cofacts:one', final_relevant='是', final_topic='olive-heat', final_role='疑問')
        row.update(changes)
        return row

    def test_relevance_kappa_includes_negative_judgments(self):
        pairs = [(True, True), (False, False), (True, False), (False, True)]
        self.assertEqual(annotation.cohen_kappa(pairs), 0.0)
        self.assertIsNone(annotation.cohen_kappa([(False, False)] * 2))
        self.assertEqual(annotation.cohen_kappa([(True, True), (False, False), ('', False), (None, True)]), 1.0)

    def test_import_refuses_uncollected_or_mock_record(self):
        self.seed()
        self.sheet_rows([self.final_row(record_id='youtube:made-up')])
        with self.assertRaisesRegex(ValueError, '候選資料'):
            annotation.import_sheet(self.settings, self.sheet)
        records = self.seed()
        records[0]['is_mock'] = True
        self.seed(records)
        self.sheet_rows([self.final_row()])
        with self.assertRaisesRegex(ValueError, '真實候選'):
            annotation.import_sheet(self.settings, self.sheet)

    def test_import_uses_source_metadata_and_rejects_tampering(self):
        self.seed()
        for field, value in (('channel', 'YouTube'), ('day', '2026-01-01')):
            self.sheet_rows([self.final_row(**{field: value})])
            with self.assertRaisesRegex(ValueError, '不一致'):
                annotation.import_sheet(self.settings, self.sheet)
        self.sheet_rows([self.final_row()])
        observations, _, _ = annotation.import_sheet(self.settings, self.sheet)
        self.assertEqual(observations[0]['channel'], 'Cofacts')
        self.assertEqual(observations[0]['day'], '2025-05-01')

    def test_import_rejects_duplicate_and_conflicting_rows(self):
        self.seed()
        for role in ('疑問', '散播'):
            self.sheet_rows([self.final_row(), self.final_row(final_role=role)])
            with self.assertRaisesRegex(ValueError, '重複'):
                annotation.import_sheet(self.settings, self.sheet)

    def test_import_rejects_unknown_relevance_and_invalid_schema(self):
        self.seed()
        self.sheet_rows([self.final_row(final_relevant='yse')])
        with self.assertRaisesRegex(ValueError, '相關性'):
            annotation.import_sheet(self.settings, self.sheet)
        self.sheet.write_text('record_id\ncofacts:one\n', encoding='utf-8')
        with self.assertRaisesRegex(ValueError, '必要欄位'):
            annotation.import_sheet(self.settings, self.sheet)

    def test_sampling_has_exact_requested_size(self):
        records = self.seed()
        records.append(dict(records[0], record_id='youtube:two', channel='YouTube'))
        self.seed(records)
        self.assertEqual(annotation.export_sheet(self.settings, self.sheet, sample=1), 1)
        with self.sheet.open(encoding='utf-8-sig') as handle:
            self.assertEqual(len(list(csv.DictReader(handle))), 1)
        for size in (0, -1):
            with self.assertRaisesRegex(ValueError, '正整數'):
                annotation.export_sheet(self.settings, self.sheet, sample=size)

    def test_cli_keywords_positions_and_configured_annotation_output(self):
        records = self.seed()
        config_path = self.root / 'config/research.yaml'
        spec = yaml.safe_load(config_path.read_text(encoding='utf-8'))
        spec['output_dir'] = 'local-research'
        config_path.write_text(yaml.safe_dump(spec, allow_unicode=True), encoding='utf-8')
        configured = load_settings(self.root)
        write_json(configured['out'] / 'processed/cofacts_candidates.json', {'manifest': {}, 'records': records})
        keywords = self.root / 'keywords.yaml'
        keywords.write_text('oil_types: [橄欖油]\nterms: [發煙點]\n', encoding='utf-8')
        with patch.object(research, 'ROOT', self.root), contextlib.redirect_stdout(io.StringIO()):
            for argv in (['--keywords', str(keywords), 'annotate-export'],
                         ['annotate-export', '--keywords', str(keywords)]):
                research.main(argv)
                self.assertTrue((configured['out'] / 'annotation/sheet.csv').exists())
            self.assertFalse((self.root / 'data/annotation/sheet.csv').exists())

    def test_large_cofacts_dump_does_not_fail_during_preflight(self):
        dump = self.root / self.settings['research']['cofacts']['dump_dir']
        dump.mkdir(parents=True)
        with (dump / 'articles.csv').open('w', encoding='utf-8', newline='') as handle:
            writer = csv.DictWriter(handle, fieldnames=['id', 'createdAt', 'text'])
            writer.writeheader()
            writer.writerow(dict(id='long', createdAt='2025-05-01T00:00:00Z', text='橄欖油' + 'x' * 140000))
        previous = csv.field_size_limit(131072)
        try:
            _, records = cofacts.run(self.settings, mode='dump')
            self.assertEqual(len(records), 1)
        finally:
            csv.field_size_limit(previous)

    def video_list(self):
        write_json(self.settings['out'] / 'processed/youtube_top100.json', {
            'manifest': {}, 'videos': [{'video_id': 'video-ok'}, {'video_id': 'video-error'}]})

    def comment_opener(self, reason=None, status=403):
        def opener(request, timeout=None):
            query = urllib.parse.parse_qs(urllib.parse.urlsplit(request.full_url).query)
            if query.get('videoId') == ['video-error']:
                errors = [{'reason': reason}] if reason else []
                body = {'error': {'message': 'SECRET-KEY must not leak', 'errors': errors}}
                raise urllib.error.HTTPError(request.full_url, status, 'error', {},
                                             io.BytesIO(json.dumps(body).encode()))
            return io.StringIO('{"items": []}')
        return opener

    def test_comments_disabled_is_skipped_but_quota_or_auth_is_fatal(self):
        self.video_list()
        manifest, _ = youtube_discovery.collect_comments(
            self.settings, opener=self.comment_opener('commentsDisabled'), environ={'YOUTUBE_API_KEY': 'SECRET-KEY'})
        self.assertEqual(set(manifest['skipped_videos']), {'video-error'})
        path = self.settings['out'] / 'processed/youtube_comment_candidates.json'
        previous = path.read_bytes()
        for reason in ('quotaExceeded', 'dailyLimitExceeded', 'forbidden', None):
            with self.assertRaises(ValueError) as context:
                youtube_discovery.collect_comments(self.settings, opener=self.comment_opener(reason),
                                                   environ={'YOUTUBE_API_KEY': 'SECRET-KEY'})
            self.assertNotIn('SECRET-KEY', str(context.exception))
            self.assertEqual(path.read_bytes(), previous)

    def test_processing_failure_is_skipped_without_ignoring_other_400s(self):
        self.video_list()
        manifest, _ = youtube_discovery.collect_comments(
            self.settings, opener=self.comment_opener('processingFailure', 400), environ={'YOUTUBE_API_KEY': 'test'})
        self.assertEqual(len(manifest['skipped_videos']), 1)
        with self.assertRaises(ValueError):
            youtube_discovery.collect_comments(self.settings, opener=self.comment_opener('badRequest', 400),
                                               environ={'YOUTUBE_API_KEY': 'test'})

    def test_offline_pipeline_to_report_and_http_respects_review_gate(self):
        with patch('urllib.request.urlopen', side_effect=AssertionError('offline test')):
            dump = self.root / self.settings['research']['cofacts']['dump_dir']
            dump.mkdir(parents=True)
            with (dump / 'articles.csv').open('w', encoding='utf-8', newline='') as handle:
                writer = csv.DictWriter(handle, fieldnames=['id', 'createdAt', 'text'])
                writer.writeheader()
                writer.writerow(dict(id='one', createdAt='2025-05-01T00:00:00Z', text='橄欖油可以煎炒嗎？ @PRIVATE_ACCOUNT'))
            _, records = cofacts.run(self.settings, 'dump')
            self.assertNotIn('PRIVATE_ACCOUNT', records[0]['text'])
            annotation.export_sheet(self.settings, self.sheet)
            self.sheet_rows([self.final_row(annotator_a_relevant='是', annotator_b_relevant='是',
                                            annotator_a_role='疑問', annotator_b_role='疑問',
                                            annotator_a_topic='olive-heat', annotator_b_topic='olive-heat')])
            observations, metrics, audit = annotation.import_sheet(self.settings, self.sheet)
            annotation.save_import(self.settings, observations, metrics, audit, install=True)
            write_json(self.settings['out'] / 'drafts/topic_drafts.json', {'drafts': [dict(
                topic_id='olive-heat', kind='疑問', answer='FIXTURE_ONLY_ANSWER', gap='',
                sources=[dict(title='fixture', url='https://www.fda.gov.tw/', type='official')])]})
            drafts.apply(self.settings, 'olive-heat', confirm=True, editor='Fixture editor')
            public = catalogue(self.root)
            result = research_report.build(self.settings)
            self.assertEqual(result['samples'], public['meta']['sample_count'])
            self.assertEqual(result['samples'], 1)
            self.assertEqual(public['meta']['reviewed_count'], 0)
            self.assertNotIn('FIXTURE_ONLY_ANSWER', Path(result['report']).read_text(encoding='utf-8'))

        server = ThreadingHTTPServer(('127.0.0.1', 0), make_handler(self.root))
        thread = threading.Thread(target=server.serve_forever, daemon=True)
        thread.start()
        base = f'http://127.0.0.1:{server.server_port}'
        try:
            with urllib.request.urlopen(base + '/api/public') as response:
                payload = response.read().decode()
                self.assertNotIn('FIXTURE_ONLY_ANSWER', payload)
                self.assertNotIn('PRIVATE_ACCOUNT', payload)
                self.assertEqual(json.loads(payload)['meta']['sample_count'], 1)
            for path in ('/api/snapshot', '/data/processed/cofacts_candidates.json', '/data/annotation/sheet.csv'):
                with self.assertRaises(urllib.error.HTTPError) as context:
                    urllib.request.urlopen(base + path)
                self.assertEqual(context.exception.code, 404)
            topic_path = self.root / 'data/editorial/topics.json'
            topics = json.loads(topic_path.read_text(encoding='utf-8'))
            topic = next(t for t in topics if t['id'] == 'olive-heat')
            for role in ('teacher', 'company'):
                topic['approvals'][role] = dict(approved=True, reviewer='FIXTURE ONLY',
                                               reviewed_at='2026-11-23', content_hash=content_hash(topic))
            write_json(topic_path, topics)
            request = urllib.request.Request(base + '/api/ask', data=json.dumps({'question': topic['question']}).encode(),
                                             headers={'Content-Type': 'application/json'})
            with urllib.request.urlopen(request) as response:
                self.assertEqual(json.load(response)['answer'], 'FIXTURE_ONLY_ANSWER')
            topic['answer'] = 'CHANGED_FIXTURE'
            write_json(topic_path, topics)
            with urllib.request.urlopen(request) as response:
                self.assertEqual(json.load(response)['status'], 'not_collected')
        finally:
            server.shutdown()
            server.server_close()
            thread.join()


if __name__ == '__main__':
    unittest.main()
